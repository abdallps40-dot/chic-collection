import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Mail,
  ShieldCheck,
  Sparkles,
  Store,
  UserCheck,
} from 'lucide-react';
import { db } from '@/db/schema';
import { initializeOwnerAccount } from '@/db/operations';
import { loadDemoEnvironment } from '@/lib/demoSeed';
import { useApp } from '@/contexts/AppContext';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Badge } from '@/components/ui/StatCard';

export const AuthPage: React.FC = () => {
  const {
    t,
    lang,
    setLanguage,
    needsSetup,
    recheckSetup,
    loginLocal,
    loginWithGoogle,
    loginWithEmail,
    sendPasswordReset,
    cloudConfigured,
    notify,
  } = useApp();

  const employees = useLiveQuery(() => db.employees.toArray(), []) || [];

  // Existing Firebase Account Sign-In (Email/Password)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Local First-Run Store Setup (shown by default only when cloud isn't configured, or toggled manually)
  const [showLocalSetup, setShowLocalSetup] = useState(!cloudConfigured);
  const [storeName, setStoreName] = useState("D'alli luxe");
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const mapAuthError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    const lower = raw.toLowerCase();
    if (lower.includes('invalid-credential') || lower.includes('wrong-password') || lower.includes('user-not-found')) {
      return lang === 'ar'
        ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        : 'E-mail ou mot de passe incorrect.';
    }
    if (lower.includes('invalid-email')) {
      return lang === 'ar' ? 'صيغة البريد الإلكتروني غير صحيحة.' : 'Format d’e-mail invalide.';
    }
    if (lower.includes('operation-not-allowed')) {
      return lang === 'ar'
        ? 'يرجى تفعيل Email/Password في Firebase Console → Authentication → Sign-in method.'
        : 'Veuillez activer E-mail/Mot de passe dans Firebase Console → Authentication.';
    }
    if (lower.includes('too-many-requests')) {
      return lang === 'ar'
        ? 'محاولات كثيرة جداً، انتظر قليلاً ثم أعد المحاولة.'
        : 'Trop de tentatives. Patientez un instant puis réessayez.';
    }
    if (lower.includes('network-request-failed')) {
      return lang === 'ar'
        ? 'تحقق من اتصالك بالإنترنت ثم أعد المحاولة.'
        : 'Vérifiez votre connexion Internet puis réessayez.';
    }
    if (lower.includes('unauthorized-domain')) {
      return lang === 'ar'
        ? 'أضف هذا النطاق في Firebase Console → Authentication → Authorized domains'
        : 'Ajoutez ce domaine dans Firebase Console → Authentication → Authorized domains';
    }
    return raw;
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      notify(t.common.required, 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await loginWithEmail(loginEmail.trim(), loginPassword);
    } catch (err) {
      notify(mapAuthError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!loginEmail.trim()) {
      notify(
        lang === 'ar' ? 'أدخل بريدك الإلكتروني أولاً.' : 'Entrez d’abord votre adresse e-mail.',
        'warning'
      );
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordReset(loginEmail.trim());
    } catch (err) {
      notify(mapAuthError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      notify(mapAuthError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerName.trim()) {
      notify(t.common.required, 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const { employee } = await initializeOwnerAccount({
        storeName: storeName.trim() || "D'alli luxe",
        ownerName: ownerName.trim(),
        email: email.trim() || 'owner@store.dz',
        phone: phone.trim(),
      });
      await recheckSetup();
      await loginLocal(employee);
      notify(t.common.success, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : t.common.error, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadDemo = async () => {
    setSubmitting(true);
    try {
      await loadDemoEnvironment();
      await recheckSetup();
      const owner = await db.employees.where('role').equals('OWNER').first();
      if (owner) await loginLocal(owner);
      notify(
        lang === 'ar'
          ? 'تم تحميل بيانات تجريبية منفصلة بنجاح'
          : 'Données de démonstration chargées avec succès',
        'info'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : t.common.error, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  const CloudSignInSection = (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#C6A46C]/12 border border-[#C6A46C]/35 px-3.5 py-2.5 text-[11px] font-medium text-[var(--text-primary)] leading-relaxed">
        {t.auth.signInExistingNote}
      </div>

      {/* Email & Password Sign-In (works natively inside Android APK & Web without google-services.json) */}
      <form onSubmit={handleEmailSignIn} className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
            {t.common.email}
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              id="login-email-input"
              dir="ltr"
              type="email"
              autoComplete="email"
              className="input-luxury ps-9 text-start"
              placeholder={t.auth.emailPlaceholder}
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              {t.auth.passwordLabel}
            </label>
            <button
              type="button"
              onClick={handleForgotPassword}
              disabled={submitting}
              className="text-[11px] font-semibold text-[#C6A46C] hover:underline cursor-pointer"
            >
              {t.auth.forgotPassword}
            </button>
          </div>
          <div className="relative">
            <KeyRound className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              id="login-password-input"
              dir="ltr"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              className="input-luxury ps-9 pe-10 text-start"
              placeholder={t.auth.passwordPlaceholder}
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
              className="absolute top-1/2 -translate-y-1/2 end-2.5 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          id="email-signin-btn"
          type="submit"
          disabled={submitting}
          className="btn-gold w-full py-3.5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <span>{t.auth.signInEmailBtn}</span>
          <ArrowIcon className="w-4 h-4" />
        </button>
      </form>

      <div className="relative py-0.5">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-[var(--border-color)]" />
        </div>
        <div className="relative flex justify-center">
          <span className="bg-[var(--bg-surface)] px-3 text-[11px] text-[var(--text-muted)]">
            {lang === 'ar' ? 'أو' : 'ou'}
          </span>
        </div>
      </div>

      <button
        id="google-signin-btn"
        type="button"
        disabled={submitting}
        onClick={handleGoogleSignIn}
        className="btn-primary w-full py-3 text-sm inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
      >
        <UserCheck className="w-4 h-4" />
        <span>{t.auth.signInGoogle}</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F4F0] dark:bg-[#121212] flex flex-col lg:flex-row">
      {/* Editorial Brand Showcase Panel */}
      <div className="relative bg-[#171717] text-[#F6F4F0] lg:w-[46%] px-6 py-10 sm:px-10 lg:py-16 flex flex-col justify-between overflow-hidden">
        <div
          className="absolute -top-24 -end-24 w-72 h-72 rounded-full bg-[#C6A46C]/15 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-24 -start-24 w-72 h-72 rounded-full bg-[#C6A46C]/10 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative flex items-center justify-between">
          <BrandLogo size="md" variant="light" />
          <button
            onClick={() => setLanguage(lang === 'ar' ? 'fr' : 'ar')}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-[#EDE7DE] hover:bg-white/10 transition cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'Français' : 'العربية'}
          </button>
        </div>

        <div className="relative my-8 lg:my-0 max-w-md space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#C6A46C]/35 bg-[#C6A46C]/10 px-3 py-1 text-[11px] font-semibold text-[#E5C994]">
            <ShieldCheck className="w-3.5 h-3.5" />
            {t.brand.internalNotice}
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold leading-snug tracking-tight">
            {t.auth.welcome}
          </h1>
          <p className="text-sm sm:text-base text-[#EDE7DE]/75 leading-relaxed">
            {t.auth.subtitle}
          </p>
          <div className="pt-2 grid grid-cols-3 gap-2.5 text-[11px] text-[#EDE7DE]/80">
            <div className="rounded-xl bg-white/6 border border-white/10 p-3">
              <div className="font-bold text-[#C6A46C] mb-0.5">OFFLINE</div>
              <div>{lang === 'ar' ? 'يعمل دون إنترنت' : 'Hors ligne'}</div>
            </div>
            <div className="rounded-xl bg-white/6 border border-white/10 p-3">
              <div className="font-bold text-[#C6A46C] mb-0.5">RBAC</div>
              <div>{lang === 'ar' ? 'صلاحيات الموظفين' : 'Rôles & accès'}</div>
            </div>
            <div className="rounded-xl bg-white/6 border border-white/10 p-3">
              <div className="font-bold text-[#C6A46C] mb-0.5">DZD</div>
              <div>{lang === 'ar' ? 'دقة مالية كاملة' : 'Suivi précis'}</div>
            </div>
          </div>
        </div>

        <div className="relative hidden lg:flex items-center justify-between text-xs text-[#EDE7DE]/50 border-t border-white/10 pt-5">
          <span>© 2026 D&apos;alli luxe</span>
          <span>{lang === 'ar' ? 'نظام خاص بالإدارة والموظفين فقط' : 'Accès interne réservé'}</span>
        </div>
      </div>

      {/* Interactive Setup / Sign-in Panel */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md space-y-6 animate-fade-in-up">
          {needsSetup ? (
            <div className="card-luxury p-6 sm:p-7 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#C6A46C]/18 text-[#8A6A32] flex items-center justify-center">
                  <Store className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold">
                    {cloudConfigured ? t.auth.signInEmailTitle : t.auth.setupTitle}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {cloudConfigured ? t.auth.subtitle : t.auth.setupSubtitle}
                  </p>
                </div>
              </div>

              {cloudConfigured && CloudSignInSection}

              {cloudConfigured && (
                <button
                  type="button"
                  onClick={() => setShowLocalSetup((prev) => !prev)}
                  className="w-full text-center text-xs font-semibold text-[var(--text-secondary)] hover:text-[#C6A46C] pt-1 cursor-pointer"
                >
                  {t.auth.createLocalInstead}
                </button>
              )}

              {showLocalSetup && (
                <div className="space-y-4 pt-2 border-t border-[var(--border-color)]">
                  <form onSubmit={handleSetup} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                        {t.auth.storeNameLabel}
                      </label>
                      <input
                        className="input-luxury"
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                        {t.auth.ownerNameLabel} *
                      </label>
                      <input
                        id="setup-owner-name"
                        className="input-luxury"
                        placeholder={lang === 'ar' ? 'مثال: أمينة بن علي' : 'Ex: Amina Benali'}
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                          {t.auth.ownerEmailLabel}
                        </label>
                        <input
                          dir="ltr"
                          type="email"
                          className="input-luxury text-start"
                          placeholder="owner@boutique.dz"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                          {t.auth.ownerPhoneLabel}
                        </label>
                        <input
                          dir="ltr"
                          className="input-luxury ltr-nums text-start"
                          placeholder="0550 XX XX XX"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                        />
                      </div>
                    </div>

                    <button
                      id="setup-create-btn"
                      type="submit"
                      disabled={submitting}
                      className="btn-primary w-full py-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>{t.auth.createStoreBtn}</span>
                      <ArrowIcon className="w-4 h-4" />
                    </button>
                  </form>

                  <button
                    id="load-demo-btn"
                    type="button"
                    disabled={submitting}
                    onClick={handleLoadDemo}
                    className="btn-ghost w-full py-2.5 text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-[#C6A46C]" />
                    <span>{t.auth.loadDemoOption}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="card-luxury p-6 sm:p-7 space-y-5">
              <div>
                <h2 className="text-lg font-bold">{t.auth.signIn}</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  {cloudConfigured ? t.auth.signInEmailTitle : t.auth.selectEmployee}
                </p>
              </div>

              {cloudConfigured ? (
                CloudSignInSection
              ) : (
                <div className="rounded-xl bg-[#EDE7DE]/70 dark:bg-[#252422] border border-[#C6A46C]/35 p-3 text-xs text-[var(--text-secondary)] leading-relaxed">
                  {t.auth.localModeHint}
                </div>
              )}

              {employees.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-[var(--border-color)]">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                    {t.auth.selectEmployee}
                  </p>
                  {employees.map((emp) => (
                    <button
                      key={emp.id}
                      id={`login-emp-${emp.role.toLowerCase()}`}
                      onClick={() => loginLocal(emp)}
                      disabled={!emp.active}
                      className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-start transition cursor-pointer ${
                        emp.active
                          ? 'border-[var(--border-color)] hover:border-[#C6A46C] hover:bg-[var(--bg-subtle)]/50'
                          : 'border-[var(--border-color)] opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-[#171717] text-[#C6A46C] flex items-center justify-center font-bold text-sm shrink-0">
                          {emp.name.slice(0, 1)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">{emp.name}</div>
                          <div className="text-xs text-[var(--text-muted)] truncate">{emp.email}</div>
                        </div>
                      </div>
                      <Badge tone={emp.role === 'OWNER' ? 'gold' : emp.role === 'MANAGER' ? 'success' : 'neutral'}>
                        {emp.active ? t.roles[emp.role] : t.common.inactive}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
