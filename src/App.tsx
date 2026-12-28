import React from 'react';
import { AppProvider, useApp } from '@/contexts/AppContext';
import { canAccessPage } from '@/lib/permissions';
import { SplashScreen } from '@/components/ui/SplashScreen';
import { ToastContainer } from '@/components/ui/Toast';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { PosPage } from '@/pages/PosPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { DeliveryOrdersPage } from '@/pages/DeliveryOrdersPage';
import { SalesHistoryPage } from '@/pages/SalesHistoryPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { SuppliersPage } from '@/pages/SuppliersPage';
import { ExpensesPage } from '@/pages/ExpensesPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { AuditLogPage } from '@/pages/AuditLogPage';
import { SettingsPage } from '@/pages/SettingsPage';

const AppRouter: React.FC = () => {
  const { bootReady, employee, activePage, needsSetup, t } = useApp();

  if (!bootReady) return <SplashScreen />;
  if (needsSetup || !employee) return <AuthPage />;

  const renderPage = () => {
    if (!canAccessPage(employee.role, activePage)) {
      return (
        <div className="card-luxury py-16 text-center font-bold text-sm text-[#D94B4B]">
          {t.common.unauthorized}
        </div>
      );
    }

    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'pos':
        return <PosPage />;
      case 'products':
        return <ProductsPage />;
      case 'deliveries':
        return <DeliveryOrdersPage />;
      case 'sales':
        return <SalesHistoryPage />;
      case 'customers':
        return <CustomersPage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'expenses':
        return <ExpensesPage />;
      case 'reports':
        return <ReportsPage />;
      case 'audit':
        return <AuditLogPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return <AppShell>{renderPage()}</AppShell>;
};

export const App: React.FC = () => (
  <AppProvider>
    <AppRouter />
    <ToastContainer />
  </AppProvider>
);

export default App;
