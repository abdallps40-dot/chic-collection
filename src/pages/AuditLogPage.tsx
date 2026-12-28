import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Lock, ShieldCheck } from 'lucide-react';
import { db } from '@/db/schema';
import { useApp } from '@/contexts/AppContext';
import { hasPermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import { Badge } from '@/components/ui/StatCard';

export const AuditLogPage: React.FC = () => {
  const { employee, lang, t } = useApp();
  const canView = hasPermission(employee?.role, 'audit:view');

  const logs = useLiveQuery(() => db.auditLogs.orderBy('createdAt').reverse().limit(250).toArray(), []) || [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) || [];

  const [empFilter, setEmpFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');

  const filtered = useMemo(
    () =>
      logs.filter((l) => {
        if (empFilter !== 'ALL' && l.employeeId !== empFilter) return false;
        if (actionFilter !== 'ALL' && l.action !== actionFilter) return false;
        return true;
      }),
    [logs, empFilter, actionFilter]
  );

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
      <div>
        <h2 className="text-xl font-bold flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#C6A46C]" />
          {t.audit.title}
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">{t.audit.subtitle}</p>
      </div>

      <div className="card-luxury p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <select className="input-luxury py-2 text-xs" value={empFilter} onChange={(e) => setEmpFilter(e.target.value)}>
          <option value="ALL">{t.audit.filterEmployee}</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>
        <select className="input-luxury py-2 text-xs" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
          <option value="ALL">{t.audit.filterAction}</option>
          {Object.keys(t.audit.actions).map((a) => (
            <option key={a} value={a}>{t.audit.actions[a as keyof typeof t.audit.actions]}</option>
          ))}
        </select>
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="card-luxury py-12 text-center text-sm text-[var(--text-muted)]">{t.common.noData}</div>
        ) : (
          filtered.map((log) => (
            <div key={log.id} className="card-luxury p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge tone="gold">{t.audit.actions[log.action] || log.action}</Badge>
                  <span className="font-bold">{log.employeeName}</span>
                  <span className="text-[var(--text-muted)]">({t.roles[log.employeeRole]})</span>
                </div>
                <p className="text-[var(--text-secondary)]">{log.details}</p>
              </div>
              <div className="text-end text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                <div>{formatDateTime(log.createdAt, lang)}</div>
                <div className="opacity-70">{log.relatedId.slice(0, 8)}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
