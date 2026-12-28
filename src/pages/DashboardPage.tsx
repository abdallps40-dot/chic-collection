import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Coins,
  Package,
  Plus,
  Receipt,
  Shirt,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db } from '@/db/schema';
import { computeFinancialSummary } from '@/db/operations';
import { useApp } from '@/contexts/AppContext';
import { hasPermission } from '@/lib/permissions';
import { addMoney, formatCompactDZD, formatDZD } from '@/lib/money';
import { dateOnly, daysAgoISO, formatDateTime, todayISO } from '@/lib/utils';
import { Badge, StatCard } from '@/components/ui/StatCard';

export const DashboardPage: React.FC = () => {
  const { employee, lang, t, setActivePage } = useApp();
  const [chartRange, setChartRange] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const today = todayISO();
  const canViewFinancials = hasPermission(employee?.role, 'dashboard:view_full_financials');
  const canViewReports = hasPermission(employee?.role, 'reports:view_financial');
  const canManageProducts = hasPermission(employee?.role, 'products:manage');
  const canManageExpenses = hasPermission(employee?.role, 'expenses:manage');

  const summary = useLiveQuery(() => computeFinancialSummary(today, today), [today]);
  const allSales = useLiveQuery(() => db.sales.orderBy('createdAt').reverse().toArray(), []) || [];
  const allSaleItems = useLiveQuery(() => db.saleItems.toArray(), []) || [];
  const allExpenses = useLiveQuery(() => db.expenses.orderBy('date').reverse().toArray(), []) || [];
  const pendingDeliveriesCount =
    useLiveQuery(() => db.deliveryOrders.where('status').equals('SENT').count(), []) || 0;
  const lowStockVariants = useLiveQuery(
    () =>
      db.productVariants
        .filter((v) => v.active && !v.deleted && v.quantity <= v.lowStockThreshold)
        .toArray(),
    []
  ) || [];

  const chartData = useMemo(() => {
    const activeSales = allSales.filter((s) => !s.deleted);
    if (chartRange === 'daily') {
      return Array.from({ length: 7 }, (_, i) => {
        const d = daysAgoISO(6 - i);
        const daySales = activeSales.filter((s) => dateOnly(s.createdAt) === d);
        const rev = daySales.reduce((acc, s) => addMoney(acc, s.total - s.returnedAmount), 0);
        const profit = daySales.reduce((acc, s) => addMoney(acc, s.grossProfit), 0);
        return { label: d.slice(5), revenue: rev, profit };
      });
    }
    if (chartRange === 'weekly') {
      return Array.from({ length: 4 }, (_, w) => {
        const end = daysAgoISO((3 - w) * 7);
        const start = daysAgoISO((3 - w) * 7 + 6);
        const wSales = activeSales.filter((s) => {
          const d = dateOnly(s.createdAt);
          return d >= start && d <= end;
        });
        return {
          label: `${lang === 'ar' ? 'أسبوع' : 'S'}${w + 1}`,
          revenue: wSales.reduce((acc, s) => addMoney(acc, s.total - s.returnedAmount), 0),
          profit: wSales.reduce((acc, s) => addMoney(acc, s.grossProfit), 0),
        };
      });
    }
    // monthly (6 months)
    const now = new Date();
    return Array.from({ length: 6 }, (_, i) => {
      const dt = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const mSales = activeSales.filter((s) => s.createdAt.startsWith(ym));
      return {
        label: ym.slice(2),
        revenue: mSales.reduce((acc, s) => addMoney(acc, s.total - s.returnedAmount), 0),
        profit: mSales.reduce((acc, s) => addMoney(acc, s.grossProfit), 0),
      };
    });
  }, [allSales, chartRange, lang]);

  const bestSellers = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const item of allSaleItems) {
      const netQty = item.quantity - item.returnedQuantity;
      if (netQty <= 0) continue;
      const cur = map.get(item.productId) || { name: item.productName, qty: 0, revenue: 0 };
      cur.qty += netQty;
      cur.revenue = addMoney(cur.revenue, item.unitSellingPrice * netQty);
      map.set(item.productId, cur);
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);
  }, [allSaleItems]);

  const visibleRecentSales = useMemo(() => {
    const list = allSales.filter((s) => !s.deleted);
    if (hasPermission(employee?.role, 'sales:view_all')) return list.slice(0, 5);
    return list.filter((s) => s.employeeId === employee?.id).slice(0, 5);
  }, [allSales, employee]);

  return (
    <div className="space-y-5 sm:space-y-6 animate-fade-in-up">
      {/* Header Greeting */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            {t.dashboard.greeting} <span className="text-[var(--text-primary)] font-bold">{employee?.name}</span>
          </p>
          <h2 className="text-xl sm:text-2xl font-bold mt-0.5">{t.dashboard.title}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActivePage('deliveries')}
            className="btn-ghost px-4 py-2.5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Package className="w-4 h-4 text-[#C6A46C]" />
            <span>{t.deliveries.title}</span>
            {pendingDeliveriesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#C6A46C]/20 text-[#8A6A32] dark:text-[#E5C994] tabular-nums">
                {pendingDeliveriesCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setActivePage('pos')}
            className="btn-gold px-5 py-2.5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{t.dashboard.newSale}</span>
          </button>
        </div>
      </div>

      {/* Quick Actions Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <button
          onClick={() => setActivePage('pos')}
          className="card-luxury p-3 flex items-center gap-2.5 hover:border-[#C6A46C] text-start cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-[#171717] text-[#C6A46C] flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <span className="text-xs font-bold">{t.dashboard.newSale}</span>
        </button>

        <button
          onClick={() => setActivePage('deliveries')}
          className="card-luxury p-3 flex items-center gap-2.5 hover:border-[#C6A46C] text-start cursor-pointer border-[#C6A46C]/40"
        >
          <div className="w-9 h-9 rounded-xl bg-[#C6A46C]/20 text-[#8A6A32] flex items-center justify-center shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold block truncate">{t.deliveries.title}</span>
            {pendingDeliveriesCount > 0 && (
              <span className="text-[10px] text-[#8A6A32] dark:text-[#E5C994] font-semibold tabular-nums">
                {pendingDeliveriesCount} {t.deliveries.kpiSent}
              </span>
            )}
          </div>
        </button>

        {canManageProducts && (
          <button
            onClick={() => setActivePage('products')}
            className="card-luxury p-3 flex items-center gap-2.5 hover:border-[#C6A46C] text-start cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#C6A46C]/20 text-[#8A6A32] flex items-center justify-center shrink-0">
              <Plus className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold">{t.dashboard.addProduct}</span>
          </button>
        )}

        {canManageExpenses && (
          <button
            onClick={() => setActivePage('expenses')}
            className="card-luxury p-3 flex items-center gap-2.5 hover:border-[#C6A46C] text-start cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#D94B4B]/12 text-[#D94B4B] flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold">{t.dashboard.addExpense}</span>
          </button>
        )}

        <button
          onClick={() => setActivePage('products')}
          className="card-luxury p-3 flex items-center gap-2.5 hover:border-[#C6A46C] text-start cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
            <Shirt className="w-4 h-4" />
          </div>
          <span className="text-xs font-bold">{t.dashboard.viewInventory}</span>
        </button>

        {canViewReports && (
          <button
            onClick={() => setActivePage('reports')}
            className="card-luxury p-3 flex items-center gap-2.5 hover:border-[#C6A46C] text-start cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#27865B]/12 text-[#27865B] flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold">{t.dashboard.viewReports}</span>
          </button>
        )}
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          variant="obsidian"
          label={t.dashboard.todaySales}
          value={formatDZD(summary?.totalRevenue || 0, lang)}
          sublabel={`${summary?.salesCount || 0} ${t.dashboard.salesCount}`}
          icon={<ShoppingBag className="w-4.5 h-4.5" />}
          onClick={() => setActivePage('sales')}
        />

        {canViewFinancials ? (
          <>
            <StatCard
              variant="gold"
              label={t.dashboard.todayGrossProfit}
              value={formatDZD(summary?.grossProfit || 0, lang)}
              sublabel={`${t.reports.grossMargin}: ${summary?.grossMarginPct || 0}%`}
              icon={<TrendingUp className="w-4.5 h-4.5" />}
              onClick={() => setActivePage('reports')}
            />
            <StatCard
              variant="danger"
              label={t.dashboard.todayExpenses}
              value={formatDZD(summary?.operatingExpenses || 0, lang)}
              icon={<Wallet className="w-4.5 h-4.5" />}
              onClick={() => setActivePage('expenses')}
            />
            <StatCard
              variant={(summary?.netOperatingResult || 0) >= 0 ? 'success' : 'danger'}
              label={t.dashboard.todayNetResult}
              value={formatDZD(summary?.netOperatingResult || 0, lang)}
              icon={<Coins className="w-4.5 h-4.5" />}
              onClick={() => setActivePage('reports')}
            />
          </>
        ) : (
          <>
            <StatCard
              label={t.dashboard.salesCount}
              value={String(summary?.salesCount || 0)}
              icon={<Receipt className="w-4.5 h-4.5" />}
            />
            <StatCard
              label={t.dashboard.totalProducts}
              value={String(summary?.totalProducts || 0)}
              icon={<Package className="w-4.5 h-4.5" />}
              onClick={() => setActivePage('products')}
            />
            <StatCard
              variant={(summary?.lowStockCount || 0) > 0 ? 'danger' : 'success'}
              label={t.dashboard.lowStockAlerts}
              value={String(summary?.lowStockCount || 0)}
              icon={<AlertTriangle className="w-4.5 h-4.5" />}
              onClick={() => setActivePage('products')}
            />
          </>
        )}
      </div>

      {/* Secondary KPI Strip (Owner / Manager) */}
      {canViewFinancials && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            label={t.dashboard.totalProducts}
            value={String(summary?.totalProducts || 0)}
            sublabel={`${summary?.totalVariants || 0} ${t.products.variants}`}
            icon={<Package className="w-4 h-4" />}
            onClick={() => setActivePage('products')}
          />
          <StatCard
            variant={(summary?.lowStockCount || 0) > 0 ? 'danger' : 'success'}
            label={t.dashboard.lowStockAlerts}
            value={String(summary?.lowStockCount || 0)}
            icon={<AlertTriangle className="w-4 h-4" />}
            onClick={() => setActivePage('products')}
          />
          <StatCard
            label={t.dashboard.inventoryValuation}
            value={formatCompactDZD(summary?.inventoryValuationCost || 0, lang)}
            sublabel={`${t.products.sellingPrice}: ${formatCompactDZD(summary?.inventoryValuationRetail || 0, lang)}`}
            icon={<Shirt className="w-4 h-4" />}
            onClick={() => setActivePage('products')}
          />
          <StatCard
            label={t.dashboard.customerDebts}
            value={formatCompactDZD(summary?.customerReceivables || 0, lang)}
            sublabel={`${t.dashboard.supplierDebts}: ${formatCompactDZD(summary?.supplierPayables || 0, lang)}`}
            icon={<Users className="w-4 h-4" />}
            onClick={() => setActivePage('customers')}
          />
        </div>
      )}

      {/* Charts + Best Sellers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card-luxury p-4 sm:p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-bold">
              {chartRange === 'daily'
                ? t.dashboard.dailyChart
                : chartRange === 'weekly'
                  ? t.dashboard.weeklyChart
                  : t.dashboard.monthlyChart}
            </h3>
            <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
              {(['daily', 'weekly', 'monthly'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setChartRange(r)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    chartRange === r ? 'bg-[#171717] text-[#F6F4F0]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {r === 'daily'
                    ? lang === 'ar' ? 'يومي' : 'Jour'
                    : r === 'weekly'
                      ? lang === 'ar' ? 'أسبوعي' : 'Sem.'
                      : lang === 'ar' ? 'شهري' : 'Mois'}
                </button>
              ))}
            </div>
          </div>

          <div className="h-60 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="chicRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C6A46C" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#C6A46C" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="chicProf" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#27865B" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#27865B" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,132,122,0.18)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8B847A' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#8B847A' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#171717',
                    borderColor: 'rgba(198,164,108,0.4)',
                    borderRadius: 12,
                    color: '#F6F4F0',
                    fontSize: 12,
                  }}
                  formatter={(v: number) => formatDZD(v, lang)}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name={t.dashboard.todaySales}
                  stroke="#C6A46C"
                  strokeWidth={2.5}
                  fill="url(#chicRev)"
                />
                {canViewFinancials && (
                  <Area
                    type="monotone"
                    dataKey="profit"
                    name={t.reports.grossProfit}
                    stroke="#27865B"
                    strokeWidth={2}
                    fill="url(#chicProf)"
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Best Sellers */}
        <div className="card-luxury p-4 sm:p-5 flex flex-col">
          <h3 className="text-sm font-bold mb-3">{t.dashboard.bestSellers}</h3>
          {bestSellers.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)] py-8">
              {t.common.noData}
            </div>
          ) : (
            <div className="space-y-3">
              {bestSellers.map((item, idx) => (
                <div key={item.name} className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-[#C6A46C]/18 text-[#8A6A32] dark:text-[#E5C994] text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {item.qty} {t.common.pieces}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-bold tabular-nums whitespace-nowrap">
                    {formatDZD(item.revenue, lang)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Sales, Recent Expenses & Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent Sales */}
        <div className="card-luxury p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold">{t.dashboard.recentSales}</h3>
            <button
              onClick={() => setActivePage('sales')}
              className="text-xs font-semibold text-[#C6A46C] inline-flex items-center gap-0.5 cursor-pointer"
            >
              {t.common.viewAll}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {visibleRecentSales.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">{t.common.noData}</p>
          ) : (
            <div className="space-y-2.5">
              {visibleRecentSales.map((s) => (
                <div
                  key={s.id}
                  onClick={() => setActivePage('sales')}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-subtle)]/50 hover:bg-[var(--bg-subtle)] transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate tabular-nums">{s.invoiceNumber}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {s.customerName} • {formatDateTime(s.createdAt, lang)}
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-xs font-bold tabular-nums">{formatDZD(s.total, lang)}</div>
                    <Badge tone={s.remainingAmount > 0 ? 'warning' : 'success'}>
                      {s.remainingAmount > 0 ? t.sales.partial : t.sales.completed}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Expenses */}
        {canViewFinancials && (
          <div className="card-luxury p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold">{t.dashboard.recentExpenses}</h3>
              <button
                onClick={() => setActivePage('expenses')}
                className="text-xs font-semibold text-[#C6A46C] inline-flex items-center gap-0.5 cursor-pointer"
              >
                {t.common.viewAll}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {allExpenses.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">{t.common.noData}</p>
            ) : (
              <div className="space-y-2.5">
                {allExpenses.slice(0, 5).map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-subtle)]/50"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{e.description}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {t.expenses.categories[e.category]} • {e.date}
                      </div>
                    </div>
                    <span className={`text-xs font-bold tabular-nums whitespace-nowrap ${e.amount < 0 ? 'text-[#27865B]' : 'text-[#D94B4B]'}`}>
                      {formatDZD(e.amount, lang)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Low Stock Alerts */}
        <div className="card-luxury p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold">{t.dashboard.stockAlerts}</h3>
            <Badge tone={lowStockVariants.length > 0 ? 'danger' : 'success'}>
              {lowStockVariants.length}
            </Badge>
          </div>
          {lowStockVariants.length === 0 ? (
            <p className="text-xs text-[#27865B] py-6 text-center font-medium">
              {t.dashboard.allStockHealthy}
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {lowStockVariants.slice(0, 6).map((v) => (
                <div
                  key={v.id}
                  onClick={() => setActivePage('products')}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#D94B4B]/20 bg-[#D94B4B]/5 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: v.colorHex }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{v.productName}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {v.color} • {v.size}
                      </div>
                    </div>
                  </div>
                  <Badge tone={v.quantity <= 0 ? 'danger' : 'warning'}>
                    {v.quantity} {t.common.pieces}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
