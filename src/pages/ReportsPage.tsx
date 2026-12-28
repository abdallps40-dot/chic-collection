import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Banknote,
  Coins,
  Download,
  Lock,
  TrendingDown,
  TrendingUp,
  Users,
  Truck,
} from 'lucide-react';
import { db } from '@/db/schema';
import { computeFinancialSummary } from '@/db/operations';
import { useApp } from '@/contexts/AppContext';
import { hasPermission } from '@/lib/permissions';
import { addMoney, formatDZD } from '@/lib/money';
import { exportSalesExcel } from '@/lib/export';
import { daysAgoISO, startOfMonthISO, startOfWeekISO, todayISO } from '@/lib/utils';
import { StatCard } from '@/components/ui/StatCard';

const PIE_COLORS = ['#C6A46C', '#171717', '#27865B', '#D94B4B', '#7D7D7D', '#6F4E37', '#1E2A44', '#D9822B'];

export const ReportsPage: React.FC = () => {
  const { employee, lang, t } = useApp();
  const canView = hasPermission(employee?.role, 'reports:view_financial');

  const [preset, setPreset] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('month');
  const [customStart, setCustomStart] = useState(startOfMonthISO());
  const [customEnd, setCustomEnd] = useState(todayISO());

  const { startDate, endDate } = useMemo(() => {
    const today = todayISO();
    if (preset === 'today') return { startDate: today, endDate: today };
    if (preset === 'yesterday') {
      const y = daysAgoISO(1);
      return { startDate: y, endDate: y };
    }
    if (preset === 'week') return { startDate: startOfWeekISO(), endDate: today };
    if (preset === 'month') return { startDate: startOfMonthISO(), endDate: today };
    return { startDate: customStart, endDate: customEnd };
  }, [preset, customStart, customEnd]);

  const summary = useLiveQuery(
    () => computeFinancialSummary(startDate, endDate),
    [startDate, endDate]
  );
  const allSales = useLiveQuery(() => db.sales.toArray(), []) || [];
  const allExpenses = useLiveQuery(() => db.expenses.toArray(), []) || [];

  const expenseByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of allExpenses) {
      if (e.date < startDate || e.date > endDate) continue;
      map.set(e.category, addMoney(map.get(e.category) || 0, e.amount));
    }
    return [...map.entries()]
      .filter(([, value]) => value > 0)
      .map(([cat, value]) => ({
        name: t.expenses.categories[cat as keyof typeof t.expenses.categories] || cat,
        value,
      }));
  }, [allExpenses, startDate, endDate, t]);

  const compareData = useMemo(() => {
    if (!summary) return [];
    return [
      { name: t.reports.totalRevenue, value: summary.totalRevenue, fill: '#171717' },
      { name: t.reports.cogs, value: summary.costOfGoodsSold, fill: '#7D7D7D' },
      { name: t.reports.grossProfit, value: summary.grossProfit, fill: '#C6A46C' },
      { name: t.reports.operatingExpenses, value: summary.operatingExpenses, fill: '#D94B4B' },
      { name: t.reports.netOperatingResult, value: summary.netOperatingResult, fill: '#27865B' },
    ];
  }, [summary, t]);

  if (!canView) {
    return (
      <div className="card-luxury py-16 text-center space-y-3">
        <Lock className="w-10 h-10 mx-auto text-[#D94B4B]" />
        <p className="text-sm font-bold">{t.common.unauthorized}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{t.reports.title}</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">{t.reports.subtitle}</p>
        </div>
        <button
          onClick={() => exportSalesExcel(allSales, allExpenses, summary)}
          className="btn-gold px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {t.common.exportExcel}
        </button>
      </div>

      {/* Period Selector */}
      <div className="card-luxury p-3.5 flex flex-wrap items-center gap-2">
        {(['today', 'yesterday', 'week', 'month', 'custom'] as const).map((p) => (
          <button
            key={p}
            onClick={() => setPreset(p)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              preset === p ? 'bg-[#171717] text-[#F6F4F0]' : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            {p === 'today'
              ? t.common.today
              : p === 'yesterday'
                ? t.common.yesterday
                : p === 'week'
                  ? t.common.thisWeek
                  : p === 'month'
                    ? t.common.thisMonth
                    : t.common.customRange}
          </button>
        ))}
        {preset === 'custom' && (
          <div className="flex items-center gap-2 ms-auto">
            <input type="date" className="input-luxury py-1.5 text-xs" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
            <input type="date" className="input-luxury py-1.5 text-xs" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
          </div>
        )}
      </div>

      <div className="rounded-xl bg-[#C6A46C]/12 border border-[#C6A46C]/35 px-4 py-2.5 text-xs font-semibold text-[#6E5120] dark:text-[#E8D2A6]">
        {t.reports.formulaNote}
      </div>

      {/* Financial Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          variant="obsidian"
          label={t.reports.totalRevenue}
          value={formatDZD(summary?.totalRevenue || 0, lang)}
          sublabel={`${summary?.unitsSold || 0} ${t.reports.unitsSold}`}
          icon={<Banknote className="w-4.5 h-4.5" />}
        />
        <StatCard
          label={t.reports.cogs}
          value={formatDZD(summary?.costOfGoodsSold || 0, lang)}
          icon={<TrendingDown className="w-4.5 h-4.5" />}
        />
        <StatCard
          variant="gold"
          label={t.reports.grossProfit}
          value={formatDZD(summary?.grossProfit || 0, lang)}
          sublabel={`${t.reports.grossMargin}: ${summary?.grossMarginPct || 0}%`}
          icon={<TrendingUp className="w-4.5 h-4.5" />}
        />
        <StatCard
          variant="danger"
          label={t.reports.operatingExpenses}
          value={formatDZD(summary?.operatingExpenses || 0, lang)}
          icon={<TrendingDown className="w-4.5 h-4.5" />}
        />
        <StatCard
          variant={(summary?.netOperatingResult || 0) >= 0 ? 'success' : 'danger'}
          label={t.reports.netOperatingResult}
          value={formatDZD(summary?.netOperatingResult || 0, lang)}
          icon={<Coins className="w-4.5 h-4.5" />}
        />
        <StatCard
          label={t.reports.cashReceived}
          value={formatDZD(summary?.cashReceived || 0, lang)}
          icon={<Banknote className="w-4.5 h-4.5" />}
        />
        <StatCard
          label={t.reports.customerReceivables}
          value={formatDZD(summary?.customerReceivables || 0, lang)}
          icon={<Users className="w-4.5 h-4.5" />}
        />
        <StatCard
          label={t.reports.supplierPayables}
          value={formatDZD(summary?.supplierPayables || 0, lang)}
          icon={<Truck className="w-4.5 h-4.5" />}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card-luxury p-4 sm:p-5">
          <h3 className="text-sm font-bold mb-4">{t.reports.revenueVsProfit}</h3>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compareData} margin={{ top: 8, right: 12, left: -10, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,132,122,0.18)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#8B847A' }} interval={0} angle={-12} textAnchor="end" />
                <YAxis tick={{ fontSize: 10, fill: '#8B847A' }} />
                <Tooltip formatter={(v: number) => formatDZD(v, lang)} />
                <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                  {compareData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-luxury p-4 sm:p-5">
          <h3 className="text-sm font-bold mb-4">{t.reports.expenseBreakdown}</h3>
          {expenseByCat.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-[var(--text-muted)]">
              {t.common.noData}
            </div>
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={expenseByCat} dataKey="value" nameKey="name" innerRadius={52} outerRadius={86} paddingAngle={3}>
                    {expenseByCat.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => formatDZD(v, lang)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
