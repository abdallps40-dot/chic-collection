import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/db/schema';
import { getOrCreateSettings, logAudit, updateSettings as dbUpdateSettings, type Actor } from '@/db/operations';
import { syncEngine, type SyncSnapshot } from '@/db/syncEngine';
import { auth, firestore, googleProvider, isFirebaseConfigured } from '@/lib/firebase';
import { getDeviceId } from '@/lib/ids';
import { getDir, translations } from '@/i18n';
import type { Translations } from '@/i18n/ar';
import type { Employee, Language, PageId, StoreSettings, ThemeMode } from '@/types';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  text: string;
}

interface AppContextValue {
  employee: Employee | null;
  actor: Actor | null;
  settings: StoreSettings | null;
  lang: Language;
  theme: ThemeMode;
  t: Translations;
  dir: 'rtl' | 'ltr';
  sync: SyncSnapshot;
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  setLanguage: (lang: Language) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  refreshSettings: () => Promise<void>;
  loginLocal: (emp: Employee) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  notify: (text: string, type?: ToastMessage['type']) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  bootReady: boolean;
  needsSetup: boolean;
  recheckSetup: () => Promise<void>;
  cloudConfigured: boolean;
  simulatedOffline: boolean;
  toggleSimulatedOffline: () => void;
}

const SESSION_KEY = 'chic_collection_active_employee_id';

const AppContext = createContext<AppContextValue | null>(null);

const initialSync: SyncSnapshot = {
  badge: 'GREEN',
  isOnline: true,
  isSyncing: false,
  cloudEnabled: isFirebaseConfigured,
  pendingCount: 0,
  errorCount: 0,
  conflictCount: 0,
  lastSyncAt: null,
  stockSnapshotAt: null,
  lastError: null,
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [lang, setLangState] = useState<Language>('ar');
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [sync, setSync] = useState<SyncSnapshot>(initialSync);
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [bootReady, setBootReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [simulatedOffline, setSimulatedOffline] = useState(false);

  const notify = useCallback((text: string, type: ToastMessage['type'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const applyDomPreferences = useCallback((nextLang: Language, nextTheme: ThemeMode) => {
    document.documentElement.lang = nextLang;
    document.documentElement.dir = getDir(nextLang);
    if (nextTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    const s = await getOrCreateSettings();
    setSettings(s);
    setLangState(s.language);
    setThemeState(s.theme);
    applyDomPreferences(s.language, s.theme);
  }, [applyDomPreferences]);

  const recheckSetup = useCallback(async () => {
    const count = await db.employees.count();
    setNeedsSetup(count === 0);
    await refreshSettings();
  }, [refreshSettings]);

  // Boot & restore session
  useEffect(() => {
    syncEngine.start();
    const unsubSync = syncEngine.subscribe((next) => {
      setSync((prev) => {
        if (
          prev.badge === next.badge &&
          prev.isOnline === next.isOnline &&
          prev.isSyncing === next.isSyncing &&
          prev.cloudEnabled === next.cloudEnabled &&
          prev.pendingCount === next.pendingCount &&
          prev.errorCount === next.errorCount &&
          prev.conflictCount === next.conflictCount &&
          prev.lastSyncAt === next.lastSyncAt &&
          prev.stockSnapshotAt === next.stockSnapshotAt &&
          prev.lastError === next.lastError
        ) {
          return prev;
        }
        return next;
      });
    });

    let unsubAuth: (() => void) | undefined;

    (async () => {
      try {
        await refreshSettings();
        const empCount = await db.employees.count();
        setNeedsSetup(empCount === 0);

        const savedEmpId = localStorage.getItem(SESSION_KEY);
        if (savedEmpId) {
          const found = await db.employees.get(savedEmpId);
          if (found && found.active) {
            setEmployee(found);
          } else {
            localStorage.removeItem(SESSION_KEY);
          }
        }

        if (isFirebaseConfigured && auth) {
          unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
            if (fbUser) {
              const email = (fbUser.email || '').toLowerCase();
              let matched = await db.employees
                .filter((e) => e.authUid === fbUser.uid || e.email === email)
                .first();
              if (!matched && firestore) {
                try {
                  const snap = await getDoc(doc(firestore, 'employees', fbUser.uid));
                  if (snap.exists()) {
                    const data = snap.data() as Partial<Employee>;
                    const ts = new Date().toISOString();
                    matched = {
                      id: fbUser.uid,
                      authUid: fbUser.uid,
                      createdAt: data.createdAt || ts,
                      updatedAt: data.updatedAt || ts,
                      userId: data.userId || fbUser.uid,
                      deviceId: data.deviceId || getDeviceId(),
                      version: Number(data.version ?? 1),
                      syncStatus: 'synced',
                      name: data.name || fbUser.displayName || email.split('@')[0] || 'Employee',
                      email: (data.email || email).toLowerCase(),
                      phone: data.phone || '',
                      role: data.role || 'CASHIER',
                      active: data.active === true,
                      maxDiscountPct: Number(
                        data.maxDiscountPct ?? (data.role === 'OWNER' ? 100 : data.role === 'MANAGER' ? 30 : 10)
                      ),
                    };
                    await db.employees.put(matched);
                  }
                } catch (err) {
                  console.warn('Auto-restore employee lookup warning:', err);
                }
              }
              if (matched && matched.active) {
                setEmployee(matched);
                setNeedsSetup(false);
                localStorage.setItem(SESSION_KEY, matched.id);
              }
            }
          });
        }
      } finally {
        setTimeout(() => setBootReady(true), 450);
      }
    })();

    return () => {
      unsubSync();
      unsubAuth?.();
    };
  }, [refreshSettings]);

  const actor = useMemo<Actor | null>(() => {
    if (!employee) return null;
    return {
      id: employee.id,
      name: employee.name,
      role: employee.role,
      maxDiscountPct: employee.maxDiscountPct,
    };
  }, [employee]);

  const setLanguage = useCallback(
    async (nextLang: Language) => {
      setLangState(nextLang);
      applyDomPreferences(nextLang, theme);
      if (actor) {
        const updated = await dbUpdateSettings(actor, { language: nextLang });
        setSettings(updated);
      }
    },
    [actor, applyDomPreferences, theme]
  );

  const setTheme = useCallback(
    async (nextTheme: ThemeMode) => {
      setThemeState(nextTheme);
      applyDomPreferences(lang, nextTheme);
      if (actor) {
        const updated = await dbUpdateSettings(actor, { theme: nextTheme });
        setSettings(updated);
      }
    },
    [actor, applyDomPreferences, lang]
  );

  const loginLocal = useCallback(
    async (emp: Employee) => {
      if (!emp.active) {
        notify(translations[lang].auth.accountDisabled, 'error');
        return;
      }
      setEmployee(emp);
      setActivePage('dashboard');
      localStorage.setItem(SESSION_KEY, emp.id);
      await logAudit(
        { id: emp.id, name: emp.name, role: emp.role },
        'LOGIN',
        'employee',
        emp.id,
        `تسجيل دخول الموظف: ${emp.name}`
      );
      await refreshSettings();
    },
    [lang, notify, refreshSettings]
  );

  const completeFirebaseLogin = useCallback(
    async (fbUser: FirebaseUser) => {
      const email = (fbUser.email || '').toLowerCase();

      // 1. Always check Cloud Firestore employees/{uid} first so new devices recognize cloud-configured employees
      let matched: Employee | undefined;
      if (firestore) {
        try {
          const snap = await getDoc(doc(firestore, 'employees', fbUser.uid));
          if (snap.exists()) {
            const data = snap.data() as Partial<Employee>;
            const ts = new Date().toISOString();
            matched = {
              id: fbUser.uid,
              authUid: fbUser.uid,
              createdAt: data.createdAt || ts,
              updatedAt: data.updatedAt || ts,
              userId: data.userId || fbUser.uid,
              deviceId: data.deviceId || getDeviceId(),
              version: Number(data.version ?? 1),
              syncStatus: 'synced',
              name: data.name || fbUser.displayName || email.split('@')[0] || 'Employee',
              email: (data.email || email).toLowerCase(),
              phone: data.phone || '',
              role: data.role || 'CASHIER',
              active: data.active === true,
              maxDiscountPct: Number(
                data.maxDiscountPct ?? (data.role === 'OWNER' ? 100 : data.role === 'MANAGER' ? 30 : 10)
              ),
            };
            await db.employees.put(matched);
          }
        } catch (err) {
          console.warn('Firestore employee lookup error:', err);
        }
      }

      // 2. Fallback to local IndexedDB employee record when offline
      if (!matched) {
        matched = await db.employees
          .filter((e) => e.authUid === fbUser.uid || e.email === email)
          .first();
      }

      if (matched) {
        if (!matched.active) {
          if (auth) await signOut(auth);
          notify(translations[lang].auth.accountDisabled, 'error');
          return;
        }
        await db.settings.update('store', { ownerInitialized: true }).catch(() => {});
        await recheckSetup();
        await loginLocal(matched);
        void syncEngine.pullFromCloud(matched.role, fbUser.uid).then(() => syncEngine.syncPending());
      } else {
        notify(
          lang === 'ar'
            ? `لم يتم العثور على وثيقة الموظف employees/${fbUser.uid} في Firestore.`
            : `Document employé employees/${fbUser.uid} introuvable dans Firestore.`,
          'warning'
        );
        if (auth) await signOut(auth).catch(() => {});
      }
    },
    [lang, loginLocal, notify, recheckSetup]
  );

  const loginWithGoogle = useCallback(async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      notify(translations[lang].auth.localModeHint, 'warning');
      return;
    }

    let fbUser: FirebaseUser;
    if (Capacitor.isNativePlatform()) {
      try {
        // Native Android/iOS flow via Google Play Services / Credential Manager (no 403 disallowed_useragent)
        const nativeRes = await FirebaseAuthentication.signInWithGoogle({
          useCredentialManager: true,
        });
        const idToken = nativeRes.credential?.idToken;
        if (!idToken) {
          throw new Error(
            lang === 'ar'
              ? 'تعذّر الحصول على رمز Google. تأكد من إضافة google-services.json وSHA-1 أو استخدم الدخول بالبريد وكلمة المرور أدناه.'
              : 'Impossible de récupérer le jeton Google. Vérifiez google-services.json et SHA-1 ou connectez-vous par e-mail ci-dessous.'
          );
        }
        const credential = GoogleAuthProvider.credential(idToken);
        const webRes = await signInWithCredential(auth, credential);
        fbUser = webRes.user;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('not implemented') || msg.toLowerCase().includes('firebaseapp')) {
          throw new Error(
            lang === 'ar'
              ? 'الدخول الأصلي بـ Google ينتظر إضافة ملف google-services.json في البناء القادم. يمكنك الدخول الآن بالبريد وكلمة المرور.'
              : 'Google Sign-In natif nécessite google-services.json dans le prochain build. Connectez-vous par e-mail.'
          );
        }
        throw err;
      }
    } else {
      const result = await signInWithPopup(auth, googleProvider);
      fbUser = result.user;
    }

    await completeFirebaseLogin(fbUser);
  }, [completeFirebaseLogin, lang, notify]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      if (!isFirebaseConfigured || !auth) {
        notify(translations[lang].auth.localModeHint, 'warning');
        return;
      }
      const res = await signInWithEmailAndPassword(auth, email.trim(), password);
      await completeFirebaseLogin(res.user);
    },
    [completeFirebaseLogin, lang, notify]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      if (!isFirebaseConfigured || !auth) {
        notify(translations[lang].auth.localModeHint, 'warning');
        return;
      }
      await sendPasswordResetEmail(auth, email.trim());
      notify(translations[lang].auth.resetEmailSent, 'success');
    },
    [lang, notify]
  );

  const logout = useCallback(async () => {
    if (employee) {
      await logAudit(
        { id: employee.id, name: employee.name, role: employee.role },
        'LOGOUT',
        'employee',
        employee.id,
        `تسجيل خروج: ${employee.name}`
      );
    }
    if (Capacitor.isNativePlatform()) {
      await FirebaseAuthentication.signOut().catch(() => {});
    }
    if (isFirebaseConfigured && auth && auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    localStorage.removeItem(SESSION_KEY);
    setEmployee(null);
    setActivePage('dashboard');
  }, [employee]);

  const toggleSimulatedOffline = useCallback(() => {
    const next = !simulatedOffline;
    setSimulatedOffline(next);
    syncEngine.setSimulatedOffline(next);
    notify(
      next
        ? lang === 'ar'
          ? 'تم تفعيل محاكاة انقطاع الإنترنت'
          : 'Simulation hors ligne activée'
        : lang === 'ar'
          ? 'تم استعادة الاتصال — جارٍ المزامنة التلقائية'
          : 'Connexion rétablie — synchronisation automatique',
      next ? 'warning' : 'success'
    );
  }, [lang, notify, simulatedOffline]);

  const value: AppContextValue = useMemo(
    () => ({
      employee,
      actor,
      settings,
      lang,
      theme,
      t: translations[lang],
      dir: getDir(lang),
      sync,
      activePage,
      setActivePage,
      setLanguage,
      setTheme,
      refreshSettings,
      loginLocal,
      loginWithGoogle,
      loginWithEmail,
      sendPasswordReset,
      logout,
      notify,
      toasts,
      dismissToast,
      bootReady,
      needsSetup,
      recheckSetup,
      cloudConfigured: isFirebaseConfigured,
      simulatedOffline,
      toggleSimulatedOffline,
    }),
    [
      employee,
      actor,
      settings,
      lang,
      theme,
      sync,
      activePage,
      setLanguage,
      setTheme,
      refreshSettings,
      loginLocal,
      loginWithGoogle,
      loginWithEmail,
      sendPasswordReset,
      logout,
      notify,
      toasts,
      dismissToast,
      bootReady,
      needsSetup,
      recheckSetup,
      simulatedOffline,
      toggleSimulatedOffline,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
