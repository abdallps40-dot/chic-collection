import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  RefreshCw,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { syncEngine } from '@/db/syncEngine';
import { formatDateTime } from '@/lib/utils';
import type { SyncConflict, SyncQueueItem } from '@/types';
import { Modal } from './Modal';

export const SyncIndicator: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { sync, t, lang, notify, toggleSimulatedOffline, simulatedOffline } = useApp();
  const [open, setOpen] = useState(false);
  const [pendingItems, setPendingItems] = useState<SyncQueueItem[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      setPendingItems(await syncEngine.getPendingItems());
      setConflicts(await syncEngine.getUnresolvedConflicts());
    })();
  }, [open, sync.pendingCount, sync.conflictCount, sync.errorCount]);

  const handleManualSync = async () => {
    if (!sync.isOnline) {
      notify(t.sync.offline, 'warning');
      return;
    }
    if (!sync.cloudEnabled) {
      notify(t.sync.localMode, 'info');
      return;
    }
    const res = await syncEngine.syncPending();
    if (res.failed === 0 && res.conflicts === 0) {
      notify(
        lang === 'ar' ? `تمت مزامنة ${res.synced} عملية بنجاح` : `${res.synced} opération(s) synchronisée(s)`,
        'success'
      );
    } else {
      notify(
        lang === 'ar'
          ? `فشلت ${res.failed} عملية، وتعارضات: ${res.conflicts}`
          : `${res.failed} échec(s), ${res.conflicts} conflit(s)`,
        'error'
      );
    }
    setPendingItems(await syncEngine.getPendingItems());
    setConflicts(await syncEngine.getUnresolvedConflicts());
  };

  const badgeStyles = {
    GREEN: 'bg-[#27865B]/12 text-[#27865B] border-[#27865B]/30',
    ORANGE: 'bg-[#D9822B]/14 text-[#B56515] dark:text-[#F0A854] border-[#D9822B]/35',
    RED: 'bg-[#D94B4B]/12 text-[#D94B4B] border-[#D94B4B]/35',
  }[sync.badge];

  const dotStyles = {
    GREEN: 'bg-[#27865B]',
    ORANGE: 'bg-[#D9822B] animate-pulse-soft',
    RED: 'bg-[#D94B4B] animate-pulse-soft',
  }[sync.badge];

  const statusText = !sync.isOnline
    ? t.sync.offline
    : sync.isSyncing
      ? t.sync.syncing
      : sync.badge === 'RED'
        ? t.sync.RED
        : sync.pendingCount > 0
          ? `${t.sync.ORANGE} (${sync.pendingCount})`
          : sync.cloudEnabled
            ? t.sync.GREEN
            : t.sync.localMode;

  return (
    <>
      <button
        id="sync-status-btn"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all hover:opacity-90 cursor-pointer ${badgeStyles}`}
        title={statusText}
      >
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotStyles}`} />
        {compact ? (
          sync.pendingCount > 0 ? <span className="tabular-nums text-[10px]">{sync.pendingCount}</span> : null
        ) : (
          <span className="truncate max-w-[155px]">{statusText}</span>
        )}
        {sync.isSyncing && <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />}
      </button>

      <Modal isOpen={open} onClose={() => setOpen(false)} title={statusText} size="md">
        <div className="space-y-4">
          {/* Status Summary */}
          <div className="rounded-2xl bg-[var(--bg-subtle)] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {sync.isOnline ? (
                sync.cloudEnabled ? (
                  <Cloud className="w-6 h-6 text-[#27865B]" />
                ) : (
                  <Wifi className="w-6 h-6 text-[#C6A46C]" />
                )
              ) : (
                <CloudOff className="w-6 h-6 text-[#D9822B]" />
              )}
              <div>
                <div className="text-sm font-bold text-[var(--text-primary)]">{statusText}</div>
                <div className="text-xs text-[var(--text-secondary)]">
                  {t.sync.lastSync}: {sync.lastSyncAt ? formatDateTime(sync.lastSyncAt, lang) : t.sync.neverSynced}
                </div>
              </div>
            </div>
            <button onClick={handleManualSync} className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
              <RefreshCw className={`w-3.5 h-3.5 ${sync.isSyncing ? 'animate-spin' : ''}`} />
              {t.sync.syncNow}
            </button>
          </div>

          {/* Offline Stock Warning */}
          {(!sync.isOnline || sync.pendingCount > 0) && (
            <div className="rounded-xl border border-[#D9822B]/35 bg-[#D9822B]/10 p-3 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
              <AlertTriangle className="w-4 h-4 text-[#D9822B] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">{t.sync.stockStaleWarning}</p>
                <p className="opacity-80">{t.sync.multiDeviceNotice}</p>
              </div>
            </div>
          )}

          {/* Simulated Offline Toggle for QA/Testing */}
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-color)] p-3">
            <div className="flex items-center gap-2.5 text-xs">
              {simulatedOffline ? (
                <WifiOff className="w-4 h-4 text-[#D9822B]" />
              ) : (
                <Wifi className="w-4 h-4 text-[#27865B]" />
              )}
              <div>
                <div className="font-semibold text-[var(--text-primary)]">
                  {lang === 'ar' ? 'اختبار وضع عدم الاتصال' : 'Tester le mode hors ligne'}
                </div>
                <div className="text-[var(--text-muted)]">
                  {lang === 'ar'
                    ? 'محاكاة انقطاع الإنترنت للتأكد من حفظ المبيعات محلياً'
                    : 'Simule une coupure réseau pour tester la sauvegarde locale'}
                </div>
              </div>
            </div>
            <button
              onClick={toggleSimulatedOffline}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                simulatedOffline
                  ? 'bg-[#D9822B] text-white border-[#D9822B]'
                  : 'bg-transparent text-[var(--text-primary)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {simulatedOffline ? (lang === 'ar' ? 'إعادة الاتصال' : 'Reconnecter') : (lang === 'ar' ? 'قطع الاتصال' : 'Couper')}
            </button>
          </div>

          {/* Pending Operations */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <h4 className="text-xs font-bold text-[var(--text-secondary)]">
                {t.sync.pendingCount} ({pendingItems.length})
              </h4>
              {pendingItems.some((i) => i.status === 'FAILED') && (
                <button
                  type="button"
                  onClick={async () => {
                    await syncEngine.clearFailedQueue();
                    setPendingItems(await syncEngine.getPendingItems());
                  }}
                  className="text-[11px] font-semibold text-[#D94B4B] hover:underline cursor-pointer"
                >
                  {lang === 'ar' ? 'مسح العناصر الفاشلة' : 'Effacer les échecs'}
                </button>
              )}
            </div>
            {pendingItems.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-[#27865B] bg-[#27865B]/8 rounded-xl p-3">
                <CheckCircle2 className="w-4 h-4" />
                {t.sync.GREEN}
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {pendingItems.slice(0, 20).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 text-xs rounded-lg border border-[var(--border-color)] px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold">{item.collection}</span>
                      <span className="mx-1.5 opacity-50">•</span>
                      <span className="opacity-75">{item.operation}</span>
                      {item.lastError && (
                        <div className="text-[#D94B4B] text-[11px] mt-0.5 break-words">{item.lastError}</div>
                      )}
                      {item.status === 'FAILED' && (
                        <div className="flex items-center gap-2 mt-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await syncEngine.retryQueueItem(item.id);
                              setPendingItems(await syncEngine.getPendingItems());
                            }}
                            className="text-[11px] font-semibold text-[#C6A46C] hover:underline cursor-pointer"
                          >
                            {t.common.retry}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await syncEngine.removeQueueItem(item.id);
                              setPendingItems(await syncEngine.getPendingItems());
                            }}
                            className="text-[11px] font-semibold text-[#D94B4B] hover:underline cursor-pointer"
                          >
                            {t.common.delete}
                          </button>
                        </div>
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        item.status === 'FAILED'
                          ? 'bg-[#D94B4B]/15 text-[#D94B4B]'
                          : 'bg-[#D9822B]/15 text-[#B56515]'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Conflicts */}
          {conflicts.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-[#D94B4B] mb-2 flex items-center gap-1.5">
                <XCircle className="w-4 h-4" />
                {t.sync.conflicts} ({conflicts.length})
              </h4>
              <div className="space-y-2">
                {conflicts.map((c) => (
                  <div key={c.id} className="rounded-xl border border-[#D94B4B]/35 bg-[#D94B4B]/5 p-3 text-xs space-y-2">
                    <p className="font-medium text-[var(--text-primary)]">{c.description}</p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          await syncEngine.resolveConflict(c.id, 'KEEP_LOCAL');
                          setConflicts(await syncEngine.getUnresolvedConflicts());
                        }}
                        className="btn-primary px-2.5 py-1 text-[11px]"
                      >
                        {lang === 'ar' ? 'إبقاء المحلي' : 'Garder local'}
                      </button>
                      <button
                        onClick={async () => {
                          await syncEngine.resolveConflict(c.id, 'KEEP_REMOTE');
                          setConflicts(await syncEngine.getUnresolvedConflicts());
                        }}
                        className="btn-ghost px-2.5 py-1 text-[11px]"
                      >
                        {lang === 'ar' ? 'اعتماد السحابي' : 'Garder cloud'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
};
