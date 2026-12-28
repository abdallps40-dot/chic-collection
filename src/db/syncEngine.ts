import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  where,
} from 'firebase/firestore';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import { db, getTable, type DomainTableName } from './schema';
import { auth, firestore, isFirebaseConfigured, storage, stripUndefined } from '@/lib/firebase';
import { generateId, getDeviceId } from '@/lib/ids';
import type { SyncBadgeState, SyncConflict, SyncMeta, SyncQueueItem, UserRole } from '@/types';

const APPEND_ONLY_COLLECTIONS = new Set<string>([
  'sales',
  'saleItems',
  'payments',
  'stockMovements',
  'returns',
  'auditLogs',
  'purchaseItems',
]);

const VERSIONED_MUTABLE_COLLECTIONS = new Set<string>([
  'products',
  'productVariants',
  'customers',
  'suppliers',
  'deliveryOrders',
  'settings',
  'employees',
  'categories',
]);

export interface SyncSnapshot {
  badge: SyncBadgeState;
  isOnline: boolean;
  isSyncing: boolean;
  cloudEnabled: boolean;
  pendingCount: number;
  errorCount: number;
  conflictCount: number;
  lastSyncAt: string | null;
  stockSnapshotAt: string | null;
  lastError: string | null;
}

type SyncListener = (snapshot: SyncSnapshot) => void;

class OfflineSyncEngine {
  private listeners = new Set<SyncListener>();
  private syncing = false;
  private simulatedOffline = false;
  private intervalHandle: ReturnType<typeof setInterval> | null = null;
  private initialized = false;

  public start(): void {
    if (this.initialized) return;
    this.initialized = true;

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        void this.emit();
        void this.syncPending();
      });
      window.addEventListener('offline', () => {
        void this.emit();
      });

      // Request persistent IndexedDB storage so Android/Chrome doesn't evict local store data
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        void navigator.storage.persist().catch(() => {});
      }

      this.intervalHandle = setInterval(() => {
        if (!this.isOnline() || !isFirebaseConfigured || !auth?.currentUser) return;
        const activeTag =
          typeof document !== 'undefined' ? document.activeElement?.tagName : undefined;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
          return; // Defer periodic background pull/sync while user is actively typing
        }
        void this.syncPending();
      }, 30_000);
    }

    void this.ensureMeta();
    void this.sanitizeQueuedItems().then(() => {
      if (this.isOnline() && isFirebaseConfigured && auth?.currentUser) {
        void this.syncPending();
      }
      void this.emit();
    });
  }

  public stop(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
    this.initialized = false;
  }

  public setSimulatedOffline(offline: boolean, autoSync = true): void {
    this.simulatedOffline = offline;
    void this.emit();
    if (!offline && autoSync && isFirebaseConfigured && auth?.currentUser) {
      void this.syncPending();
    }
  }

  public isSimulatedOffline(): boolean {
    return this.simulatedOffline;
  }

  public isOnline(): boolean {
    if (this.simulatedOffline) return false;
    if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') {
      return true;
    }
    return navigator.onLine;
  }

  public subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    void this.getSnapshot().then(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async ensureMeta(): Promise<SyncMeta> {
    const existing = await db.syncMeta.get('global');
    if (existing) return existing;
    const meta: SyncMeta = {
      id: 'global',
      lastSyncAt: null,
      lastSuccessfulPullAt: null,
      lastError: null,
      deviceId: getDeviceId(),
      conflictCount: 0,
      stockSnapshotAt: new Date().toISOString(),
    };
    await db.syncMeta.put(meta);
    return meta;
  }

  public async getSnapshot(): Promise<SyncSnapshot> {
    const meta = await this.ensureMeta();
    const pendingCount = await db.syncQueue.where('status').anyOf(['PENDING', 'SYNCING']).count();
    const errorCount = await db.syncQueue.where('status').equals('FAILED').count();
    const conflictCount = await db.syncConflicts.filter((c) => !c.resolved).count();
    const online = this.isOnline();

    let badge: SyncBadgeState = 'GREEN';
    if (errorCount > 0 || conflictCount > 0) {
      badge = 'RED';
    } else if (pendingCount > 0 || !online) {
      badge = 'ORANGE';
    }

    return {
      badge,
      isOnline: online,
      isSyncing: this.syncing,
      cloudEnabled: isFirebaseConfigured,
      pendingCount,
      errorCount,
      conflictCount,
      lastSyncAt: meta.lastSyncAt,
      stockSnapshotAt: meta.stockSnapshotAt,
      lastError: meta.lastError,
    };
  }

  public async emit(): Promise<void> {
    const snap = await this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  /**
   * Enqueues an idempotent operation for cloud sync.
   * Uses a unique client-generated ID so retries never duplicate records.
   */
  public async enqueue(
    collection: DomainTableName,
    docId: string,
    operation: 'CREATE' | 'UPDATE' | 'DELETE',
    payload: Record<string, unknown>,
    employeeId: string,
    baseVersion?: number
  ): Promise<SyncQueueItem> {
    const cleanPayload = stripUndefined(payload);
    const item: SyncQueueItem = {
      id: generateId(),
      collection,
      docId,
      operation,
      payload: cleanPayload,
      createdAt: new Date().toISOString(),
      deviceId: getDeviceId(),
      employeeId,
      attempts: 0,
      status: 'PENDING',
      baseVersion,
    };
    await db.syncQueue.put(item);
    await this.emit();
    return item;
  }

  private hasUndefined(value: unknown): boolean {
    if (value === undefined) return true;
    if (Array.isArray(value)) {
      return value.some((item) => this.hasUndefined(item));
    }
    if (value !== null && typeof value === 'object') {
      const proto = Object.getPrototypeOf(value);
      if (proto === Object.prototype || proto === null) {
        return Object.values(value as Record<string, unknown>).some((entry) =>
          this.hasUndefined(entry)
        );
      }
    }
    return false;
  }

  /**
   * Sanitizes all existing PENDING/FAILED queue items in IndexedDB so items
   * queued by older app versions (with explicit undefined fields) heal cleanly.
   */
  public async sanitizeQueuedItems(): Promise<number> {
    const items = await db.syncQueue.where('status').anyOf(['PENDING', 'FAILED']).toArray();
    let updated = 0;
    for (const item of items) {
      const hadUndefined = this.hasUndefined(item.payload);
      const isUndefinedError = Boolean(item.lastError?.includes('Unsupported field value: undefined'));
      if (hadUndefined || isUndefinedError) {
        const cleaned = stripUndefined(item.payload);
        const nextItem: SyncQueueItem = {
          ...item,
          payload: cleaned,
          ...(isUndefinedError ? { status: 'PENDING' as const } : {}),
        };
        if (isUndefinedError) {
          delete nextItem.lastError;
        }
        await db.syncQueue.put(nextItem);
        updated += 1;
      }
    }
    return updated;
  }

  /**
   * Uploads a base64 dataUrl image to Firebase Storage when online & configured,
   * otherwise preserves the compressed local dataUrl for offline usage.
   */
  public async uploadImageIfOnline(
    folder: 'products' | 'receipts' | 'branding',
    fileId: string,
    dataUrl: string
  ): Promise<string> {
    if (!isFirebaseConfigured || !storage || !this.isOnline() || !dataUrl.startsWith('data:')) {
      return dataUrl;
    }
    try {
      const storageRef = ref(storage, `${folder}/${fileId}.jpg`);
      await uploadString(storageRef, dataUrl, 'data_url');
      return await getDownloadURL(storageRef);
    } catch {
      return dataUrl;
    }
  }

  /**
   * Processes queued offline operations idempotently.
   * Supports an optional mock remote transport for automated testing of offline->online sync!
   */
  public async syncPending(
    customTransport?: (item: SyncQueueItem) => Promise<{
      ok: boolean;
      conflict?: Omit<SyncConflict, 'id' | 'detectedAt' | 'resolved'>;
      error?: string;
    }>
  ): Promise<{ synced: number; failed: number; conflicts: number }> {
    if (this.syncing) return { synced: 0, failed: 0, conflicts: 0 };
    if (!this.isOnline()) {
      await this.emit();
      return { synced: 0, failed: 0, conflicts: 0 };
    }

    // If no cloud transport is configured yet, keep queue safely pending when in pure local mode
    if (!customTransport && (!isFirebaseConfigured || !firestore)) {
      await this.emit();
      return { synced: 0, failed: 0, conflicts: 0 };
    }

    this.syncing = true;
    await this.emit();

    let synced = 0;
    let failed = 0;
    let conflicts = 0;

    try {
      const pendingItems = await db.syncQueue
        .where('status')
        .anyOf(['PENDING', 'FAILED'])
        .sortBy('createdAt');

      for (const rawItem of pendingItems) {
        if (!this.isOnline()) break;

        // Always sanitize queued payloads before retry so stuck legacy FAILED items recover automatically
        const cleanPayload = stripUndefined(rawItem.payload);
        const item: SyncQueueItem = { ...rawItem, payload: cleanPayload };

        await db.syncQueue.update(item.id, {
          payload: cleanPayload,
          status: 'SYNCING',
          attempts: item.attempts + 1,
          lastAttemptAt: new Date().toISOString(),
        });

        try {
          if (customTransport) {
            const res = await customTransport(item);
            if (!res.ok) {
              if (res.conflict) {
                conflicts += 1;
                await db.syncConflicts.put({
                  ...res.conflict,
                  id: generateId(),
                  detectedAt: new Date().toISOString(),
                  resolved: false,
                });
              }
              throw new Error(res.error || 'Sync failed');
            }
          } else {
            await this.pushToFirestore(item);
          }

          // Mark queue item synced & update local entity syncStatus
          await db.syncQueue.update(item.id, { status: 'SYNCED', lastError: undefined });
          const table = getTable(item.collection as DomainTableName);
          const localDoc = await table.get(item.docId);
          if (localDoc) {
            await table.update(item.docId, { syncStatus: 'synced' });
          }
          synced += 1;
        } catch (err) {
          failed += 1;
          const message = err instanceof Error ? err.message : 'Unknown sync error';
          await db.syncQueue.update(item.id, {
            status: 'FAILED',
            lastError: message,
          });
          const table = getTable(item.collection as DomainTableName);
          const localDoc = await table.get(item.docId);
          if (localDoc) {
            await table.update(item.docId, { syncStatus: 'error' });
          }
        }
      }

      const now = new Date().toISOString();
      const meta = await this.ensureMeta();
      await db.syncMeta.put({
        ...meta,
        lastSyncAt: failed === 0 ? now : meta.lastSyncAt,
        stockSnapshotAt: failed === 0 ? now : meta.stockSnapshotAt,
        lastError: failed > 0 ? `${failed} operation(s) failed to sync` : null,
        conflictCount: await db.syncConflicts.filter((c) => !c.resolved).count(),
      });

      if (!customTransport && auth?.currentUser) {
        const emp = await db.employees.get(auth.currentUser.uid);
        if (emp?.active) {
          await this.pullFromCloud(emp.role, auth.currentUser.uid);
        }
      }
    } finally {
      this.syncing = false;
      await this.emit();
    }

    return { synced, failed, conflicts };
  }

  private async pushToFirestore(item: SyncQueueItem): Promise<void> {
    if (!firestore) throw new Error('Cloud database not configured');
    const docRef = doc(firestore, item.collection, item.docId);

    // Real hard delete sync to Cloud Firestore
    if (item.operation === 'DELETE') {
      await deleteDoc(docRef);
      return;
    }

    const cleanPayload = stripUndefined(item.payload);

    // Append-only collections use idempotent set-if-absent (never duplicate sales/movements!)
    if (APPEND_ONLY_COLLECTIONS.has(item.collection) && item.operation === 'CREATE') {
      const existing = await getDoc(docRef);
      if (existing.exists()) {
        // Already synced previously — treat as idempotent success
        return;
      }
      await setDoc(
        docRef,
        stripUndefined({
          ...cleanPayload,
          syncStatus: 'synced',
          _syncOpId: item.id,
        })
      );
      return;
    }

    // Special safe multi-device inventory merge for productVariants:
    // Apply quantity deltas safely inside a Firestore transaction instead of blind overwrites
    if (item.collection === 'productVariants' && item.operation === 'UPDATE') {
      await runTransaction(firestore, async (tx) => {
        const snap = await tx.get(docRef);
        const localPayload = cleanPayload as Record<string, any>;
        if (!snap.exists()) {
          tx.set(docRef, stripUndefined({ ...localPayload, syncStatus: 'synced' }));
          return;
        }
        const remote = snap.data() as Record<string, any>;
        const remoteVersion = Number(remote.version ?? 0);
        const baseVersion = Number(item.baseVersion ?? 0);

        if (remoteVersion > baseVersion) {
          // Record conflict so owner/manager is notified instead of silently overwriting
          await db.syncConflicts.put({
            id: generateId(),
            collection: item.collection,
            docId: item.docId,
            field: 'quantity',
            localValue: localPayload.quantity,
            remoteValue: remote.quantity,
            detectedAt: new Date().toISOString(),
            resolved: false,
            description: `تعارض في مخزون المتغير ${localPayload.sku || item.docId} (المحلي: ${localPayload.quantity}، السحابي: ${remote.quantity})`,
          });
          throw new Error('CONFLICT_NEWER_REMOTE_VERSION');
        }

        tx.set(
          docRef,
          stripUndefined({
            ...localPayload,
            version: remoteVersion + 1,
            syncStatus: 'synced',
          })
        );
      });
      return;
    }

    // Versioned mutable collections: check optimistic concurrency version
    if (VERSIONED_MUTABLE_COLLECTIONS.has(item.collection) && item.operation === 'UPDATE') {
      const existing = await getDoc(docRef);
      if (existing.exists()) {
        const remote = existing.data() as Record<string, any>;
        const remoteVersion = Number(remote.version ?? 0);
        const baseVersion = Number(item.baseVersion ?? 0);
        if (remoteVersion > baseVersion) {
          await db.syncConflicts.put({
            id: generateId(),
            collection: item.collection,
            docId: item.docId,
            field: 'version',
            localValue: cleanPayload,
            remoteValue: remote,
            detectedAt: new Date().toISOString(),
            resolved: false,
            description: `تم تعديل ${item.collection}/${item.docId} من جهاز آخر بنسخة أحدث`,
          });
          throw new Error('CONFLICT_NEWER_REMOTE_VERSION');
        }
      }
    }

    await setDoc(
      docRef,
      stripUndefined({
        ...cleanPayload,
        syncStatus: 'synced',
      }),
      { merge: true }
    );
  }

  public async resolveConflict(
    conflictId: string,
    resolution: 'KEEP_LOCAL' | 'KEEP_REMOTE'
  ): Promise<void> {
    const conflict = await db.syncConflicts.get(conflictId);
    if (!conflict) return;

    const table = getTable(conflict.collection as DomainTableName);
    if (resolution === 'KEEP_REMOTE' && conflict.remoteValue && typeof conflict.remoteValue === 'object') {
      await table.put({
        ...(conflict.remoteValue as Record<string, unknown>),
        syncStatus: 'synced',
      });
      // Mark corresponding failed queue items synced
      const failedItems = await db.syncQueue
        .where('docId')
        .equals(conflict.docId)
        .filter((q) => q.collection === conflict.collection && q.status === 'FAILED')
        .toArray();
      for (const q of failedItems) {
        await db.syncQueue.update(q.id, { status: 'SYNCED', lastError: undefined });
      }
    } else if (resolution === 'KEEP_REMOTE' && conflict.field === 'quantity') {
      await table.update(conflict.docId, { quantity: conflict.remoteValue, syncStatus: 'synced' });
    }

    await db.syncConflicts.update(conflictId, {
      resolved: true,
      resolution,
    });
    await this.emit();
  }

  public async getPendingItems(): Promise<SyncQueueItem[]> {
    return db.syncQueue.where('status').anyOf(['PENDING', 'SYNCING', 'FAILED']).reverse().sortBy('createdAt');
  }

  public async getUnresolvedConflicts(): Promise<SyncConflict[]> {
    return db.syncConflicts.filter((c) => !c.resolved).toArray();
  }

  /**
   * Pulls latest permitted records from Cloud Firestore into local Dexie IndexedDB
   * without overwriting any local record that still has unsynced pending edits.
   */
  public async pullFromCloud(role: UserRole, uid: string): Promise<number> {
    if (!isFirebaseConfigured || !firestore || !this.isOnline()) return 0;

    const sharedCollections: DomainTableName[] = [
      'employees',
      'categories',
      'products',
      'productVariants',
      'customers',
      'deliveryOrders',
      'stockMovements',
      'settings',
    ];
    if (role === 'MANAGER' || role === 'OWNER') {
      sharedCollections.push('suppliers', 'purchases', 'purchaseItems', 'returns');
    }
    if (role === 'OWNER') {
      sharedCollections.push('users', 'expenses', 'auditLogs');
    }

    const userScopedCollections: Array<{ name: DomainTableName; field: string }> =
      role === 'MANAGER' || role === 'OWNER'
        ? []
        : [
            { name: 'sales', field: 'employeeId' },
            { name: 'saleItems', field: 'userId' },
            { name: 'payments', field: 'employeeId' },
          ];

    const fullSalesCollections: DomainTableName[] =
      role === 'MANAGER' || role === 'OWNER' ? ['sales', 'saleItems', 'payments'] : [];

    let pulled = 0;

    const mergeDoc = async (colName: DomainTableName, id: string, data: Record<string, any>) => {
      const table = getTable(colName);
      const local = await table.get(id);
      if (local && (local.syncStatus === 'pending' || local.syncStatus === 'error')) {
        return; // Preserve unsynced local mutations
      }
      const remoteVersion = Number(data.version ?? 1);
      const localVersion = Number(local?.version ?? 0);
      if (local && localVersion > remoteVersion) {
        return;
      }
      const ts = new Date().toISOString();
      await table.put({
        id,
        createdAt: ts,
        updatedAt: ts,
        userId: data.userId || data.employeeId || uid,
        deviceId: data.deviceId || 'cloud',
        version: remoteVersion,
        ...data,
        syncStatus: 'synced',
      });
      pulled += 1;
    };

    try {
      for (const colName of [...sharedCollections, ...fullSalesCollections]) {
        const snap = await getDocs(collection(firestore, colName));
        const remoteIds = new Set<string>();
        const trackDeletes =
          colName === 'suppliers' ||
          colName === 'categories' ||
          colName === 'deliveryOrders' ||
          colName === 'customers';
        const activeColQueue = trackDeletes
          ? (await db.syncQueue.where('collection').equals(colName).toArray()).filter(
              (q) => q.status !== 'SYNCED'
            )
          : [];
        const activeDeleteIds = new Set(
          activeColQueue.filter((q) => q.operation === 'DELETE').map((q) => q.docId)
        );
        for (const docSnap of snap.docs) {
          remoteIds.add(docSnap.id);
          if (trackDeletes && activeDeleteIds.has(docSnap.id)) {
            continue; // Do not resurrect record while local DELETE awaits sync
          }
          await mergeDoc(colName, docSnap.id, docSnap.data());
        }
        // Propagate remote hard deletions for suppliers & categories cleanly without touching pending local records
        if (trackDeletes) {
          const table = getTable(colName);
          const localRecords = await table.toArray();
          const activeQueueDocIds = new Set(activeColQueue.map((q) => q.docId));
          for (const localRec of localRecords) {
            if (
              localRec.syncStatus === 'synced' &&
              !remoteIds.has(localRec.id) &&
              !activeQueueDocIds.has(localRec.id)
            ) {
              await table.delete(localRec.id);
            }
          }
        }
      }
      for (const scoped of userScopedCollections) {
        const q = query(collection(firestore, scoped.name), where(scoped.field, '==', uid));
        const snap = await getDocs(q);
        for (const docSnap of snap.docs) {
          await mergeDoc(scoped.name, docSnap.id, docSnap.data());
        }
      }
      const meta = await this.ensureMeta();
      const now = new Date().toISOString();
      await db.syncMeta.put({
        ...meta,
        lastSuccessfulPullAt: now,
        stockSnapshotAt: now,
      });
      await this.emit();
    } catch (err) {
      console.warn('Cloud pull warning:', err);
    }

    return pulled;
  }

  public async retryQueueItem(id: string): Promise<void> {
    const item = await db.syncQueue.get(id);
    if (!item) return;
    const nextItem: SyncQueueItem = {
      ...item,
      payload: stripUndefined(item.payload),
      status: 'PENDING',
    };
    delete nextItem.lastError;
    await db.syncQueue.put(nextItem);
    await this.emit();
    await this.syncPending();
  }

  public async removeQueueItem(id: string): Promise<void> {
    const item = await db.syncQueue.get(id);
    await db.syncQueue.delete(id);
    if (item) {
      const table = getTable(item.collection as DomainTableName);
      const localDoc = await table.get(item.docId);
      if (localDoc && localDoc.syncStatus === 'error') {
        await table.update(item.docId, { syncStatus: 'synced' });
      }
    }
    await this.emit();
  }

  public async clearFailedQueue(): Promise<void> {
    const failed = await db.syncQueue.where('status').equals('FAILED').toArray();
    for (const item of failed) {
      await db.syncQueue.delete(item.id);
      const table = getTable(item.collection as DomainTableName);
      const localDoc = await table.get(item.docId);
      if (localDoc && localDoc.syncStatus === 'error') {
        await table.update(item.docId, { syncStatus: 'synced' });
      }
    }
    const meta = await this.ensureMeta();
    await db.syncMeta.put({ ...meta, lastError: null });
    await this.emit();
  }

  public async clearSyncedQueue(): Promise<void> {
    const synced = await db.syncQueue.where('status').equals('SYNCED').primaryKeys();
    await db.syncQueue.bulkDelete(synced);
    await this.emit();
  }
}

export const syncEngine = new OfflineSyncEngine();
