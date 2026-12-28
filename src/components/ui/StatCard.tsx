import React from 'react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  label: string;
  value: string;
  sublabel?: string;
  icon: React.ReactNode;
  variant?: 'default' | 'obsidian' | 'gold' | 'success' | 'danger';
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sublabel,
  icon,
  variant = 'default',
  onClick,
}) => {
  const containerClass =
    variant === 'obsidian'
      ? 'card-obsidian p-4 sm:p-5'
      : variant === 'gold'
        ? 'rounded-[1.125rem] p-4 sm:p-5 bg-gradient-to-br from-[#C6A46C]/18 via-[#EDE7DE]/70 to-[#FFFFFF] dark:from-[#C6A46C]/22 dark:via-[#23201B] dark:to-[#1B1B1B] border border-[#C6A46C]/40 shadow-sm'
        : 'card-luxury p-4 sm:p-5';

  const iconBg =
    variant === 'obsidian'
      ? 'bg-[#C6A46C]/20 text-[#C6A46C]'
      : variant === 'success'
        ? 'bg-[#27865B]/12 text-[#27865B]'
        : variant === 'danger'
          ? 'bg-[#D94B4B]/12 text-[#D94B4B]'
          : variant === 'gold'
            ? 'bg-[#C6A46C]/25 text-[#8A6A32] dark:text-[#E5C994]'
            : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]';

  const labelClass =
    variant === 'obsidian' ? 'text-[#EDE7DE]/75' : 'text-[var(--text-secondary)]';
  const valueClass =
    variant === 'obsidian'
      ? 'text-[#F6F4F0]'
      : variant === 'success'
        ? 'text-[#27865B]'
        : variant === 'danger'
          ? 'text-[#D94B4B]'
          : 'text-[var(--text-primary)]';

  return (
    <div
      onClick={onClick}
      className={cn(
        containerClass,
        onClick && 'cursor-pointer card-luxury-interactive active:scale-[0.99]'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={cn('text-xs font-medium leading-tight', labelClass)}>{label}</p>
          <p className={cn('text-base sm:text-xl xl:text-2xl font-bold tabular-nums whitespace-nowrap mt-1.5 tracking-tight', valueClass)}>
            {value}
          </p>
        </div>
        <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', iconBg)}>
          {icon}
        </div>
      </div>
      {sublabel && (
        <p className={cn('text-[11px] mt-2 truncate', labelClass)}>{sublabel}</p>
      )}
    </div>
  );
};

interface BadgeProps {
  children: React.ReactNode;
  tone?: 'neutral' | 'gold' | 'success' | 'danger' | 'warning';
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({ children, tone = 'neutral', className }) => {
  const styles = {
    neutral: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-transparent',
    gold: 'bg-[#C6A46C]/18 text-[#8A6A32] dark:text-[#E5C994] border-[#C6A46C]/35',
    success: 'bg-[#27865B]/12 text-[#27865B] border-[#27865B]/25',
    danger: 'bg-[#D94B4B]/12 text-[#D94B4B] border-[#D94B4B]/25',
    warning: 'bg-[#D9822B]/14 text-[#B56515] dark:text-[#F0A854] border-[#D9822B]/25',
  }[tone];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        styles,
        className
      )}
    >
      {children}
    </span>
  );
};
