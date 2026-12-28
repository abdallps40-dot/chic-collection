import React, { useState } from 'react';
import {
  BarChart3,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Shirt,
  Sun,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { canAccessPage } from '@/lib/permissions';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { SyncIndicator } from '@/components/ui/SyncIndicator';
import type { PageId } from '@/types';

interface NavItem {
  id: PageId;
  labelKey: keyof ReturnType<typeof useApp>['t']['nav'];
  icon: React.FC<{ className?: string }>;
  primaryMobile?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'dashboard', icon: LayoutDashboard, primaryMobile: true },
  { id: 'pos', labelKey: 'pos', icon: ShoppingBag, primaryMobile: true },
  { id: 'products', labelKey: 'products', icon: Shirt, primaryMobile: true },
  { id: 'deliveries', labelKey: 'deliveries', icon: Package, primaryMobile: true },
  { id: 'sales', labelKey: 'sales', icon: Receipt },
  { id: 'customers', labelKey: 'customers', icon: Users },
  { id: 'suppliers', labelKey: 'suppliers', icon: Truck },
  { id: 'expenses', labelKey: 'expenses', icon: Wallet },
  { id: 'reports', labelKey: 'reports', icon: BarChart3 },
  { id: 'audit', labelKey: 'audit', icon: ShieldCheck },
  { id: 'settings', labelKey: 'settings', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    employee,
    activePage,
    setActivePage,
    t,
    lang,
    setLanguage,
    theme,
    setTheme,
    logout,
    settings,
  } = useApp();

  const [drawerOpen, setDrawerOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => canAccessPage(employee?.role, item.id));
  const primaryMobile = visibleItems.filter((item) => item.primaryMobile);

  const handleNav = (id: PageId) => {
    setActivePage(id);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)] flex">
      {/* Desktop Luxury Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 lg:fixed lg:inset-y-0 lg:start-0 bg-[#171717] text-[#F6F4F0] border-e border-[#C6A46C]/20 z-30">
        <div className="px-5 py-6 border-b border-white/10">
          <BrandLogo size="md" variant="light" showSubtitle subtitle={settings?.storeSubtitle || t.brand.tagline} />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#C6A46C] text-[#171717] shadow-sm'
                    : 'text-[#EDE7DE]/78 hover:text-[#F6F4F0] hover:bg-white/7'
                }`}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" />
                <span className="truncate">{t.nav[item.labelKey]}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Active Employee & Logout */}
        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/6 p-2.5">
            <div className="w-9 h-9 rounded-full bg-[#C6A46C]/25 text-[#C6A46C] flex items-center justify-center font-bold text-sm shrink-0">
              {employee?.name?.slice(0, 1) || 'DL'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold truncate">{employee?.name}</div>
              <div className="text-[11px] text-[#C6A46C]">
                {employee ? t.roles[employee.role] : ''}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setLanguage(lang === 'ar' ? 'fr' : 'ar')}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/6 hover:bg-white/12 text-xs font-semibold transition cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'FR' : 'عربي'}
            </button>
            <button
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/6 hover:bg-white/12 text-xs font-semibold transition cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === 'light' ? t.settings.dark : t.settings.light}
            </button>
            <button
              onClick={logout}
              className="p-2 rounded-xl bg-[#D94B4B]/18 text-[#F28B8B] hover:bg-[#D94B4B] hover:text-white transition cursor-pointer"
              title={t.nav.logout}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:ps-72">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-20 bg-[var(--bg-surface)]/92 backdrop-blur-md border-b border-[var(--border-color)] pt-safe">
          <div className="flex items-center justify-between gap-2 px-3 sm:px-6 h-15">
            <div className="flex items-center gap-2 min-w-0 shrink">
              <div className="lg:hidden min-w-0">
                <BrandLogo size="sm" />
              </div>
              <div className="hidden lg:block min-w-0">
                <h1 className="text-base font-bold truncate">
                  {t.nav[NAV_ITEMS.find((i) => i.id === activePage)?.labelKey || 'dashboard']}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden sm:block">
                <SyncIndicator />
              </div>
              <div className="sm:hidden">
                <SyncIndicator compact />
              </div>
              <button
                onClick={() => setLanguage(lang === 'ar' ? 'fr' : 'ar')}
                className="lg:hidden px-2 py-1.5 rounded-xl border border-[var(--border-color)] text-[11px] font-bold hover:bg-[var(--bg-subtle)] cursor-pointer"
                aria-label="Language"
              >
                {lang === 'ar' ? 'FR' : 'AR'}
              </button>
              <button
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                className="lg:hidden p-1.5 rounded-xl border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                aria-label="Theme"
              >
                {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {settings?.isDemoMode && (
            <div className="bg-[#C6A46C]/20 border-t border-[#C6A46C]/35 px-4 py-1 text-center text-[11px] font-semibold text-[#6E5120] dark:text-[#E8D2A6]">
              {t.settings.demoActiveWarning}
            </div>
          )}
        </header>

        {/* Page Body */}
        <main className="flex-1 px-4 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur-lg border-t border-[var(--border-color)] pb-safe">
        <div className="grid grid-cols-5 h-16">
          {primaryMobile.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            const shortLabel =
              lang === 'fr'
                ? item.id === 'dashboard'
                  ? 'Accueil'
                  : item.id === 'pos'
                    ? 'Caisse'
                    : item.id === 'products'
                      ? 'Stock'
                      : item.id === 'deliveries'
                        ? 'Colis'
                        : 'Ventes'
                : item.id === 'deliveries'
                  ? 'التوصيل'
                  : t.nav[item.labelKey].split(' ')[0];
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                  active ? 'text-[#C6A46C]' : 'text-[var(--text-muted)]'
                }`}
              >
                <div className={`p-1 rounded-xl ${active ? 'bg-[#C6A46C]/14' : ''}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-semibold whitespace-nowrap">
                  {shortLabel}
                </span>
              </button>
            );
          })}
          <button
            onClick={() => setDrawerOpen(true)}
            className={`flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
              drawerOpen ? 'text-[#C6A46C]' : 'text-[var(--text-muted)]'
            }`}
          >
            <div className="p-1 rounded-xl">
              <Menu className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-semibold">{t.nav.more}</span>
          </button>
        </div>
      </nav>

      {/* Mobile Full Menu Sheet */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-[#171717]/60 backdrop-blur-[2px]" onClick={() => setDrawerOpen(false)} />
          <div className="relative ms-auto w-[84vw] max-w-xs h-full bg-[#171717] text-[#F6F4F0] flex flex-col animate-fade-in-up">
            <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
              <BrandLogo size="sm" variant="light" />
              <button onClick={() => setDrawerOpen(false)} className="p-1.5 rounded-xl bg-white/10 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-white/10 flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#C6A46C]/25 text-[#C6A46C] flex items-center justify-center font-bold">
                {employee?.name?.slice(0, 1) || 'DL'}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{employee?.name}</div>
                <div className="text-xs text-[#C6A46C]">{employee ? t.roles[employee.role] : ''}</div>
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNav(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition cursor-pointer ${
                      active ? 'bg-[#C6A46C] text-[#171717]' : 'text-[#EDE7DE]/82 hover:bg-white/8'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{t.nav[item.labelKey]}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-white/10 pb-safe">
              <button
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#D94B4B]/20 text-[#F49B9B] font-semibold text-sm hover:bg-[#D94B4B] hover:text-white transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {t.nav.logout}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
