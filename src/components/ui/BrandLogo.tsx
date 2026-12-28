import React from 'react';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'dark' | 'light' | 'auto';
  showSubtitle?: boolean;
  subtitle?: string;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  variant = 'auto',
  showSubtitle = false,
  subtitle,
  className,
}) => {
  const iconSize = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-14 h-14' : 'w-9 h-9';
  const titleSize =
    size === 'sm'
      ? 'text-[12px] tracking-[0.1em]'
      : size === 'lg'
        ? 'text-2xl tracking-[0.18em]'
        : 'text-[14px] tracking-[0.13em]';

  const textColor =
    variant === 'light'
      ? 'text-[#F6F4F0]'
      : variant === 'dark'
        ? 'text-[#171717]'
        : 'text-[var(--text-primary)]';

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none min-w-0', className)}>
      <div
        className={cn(
          iconSize,
          'rounded-xl bg-[#171717] border border-[#C6A46C]/45 flex items-center justify-center shrink-0 shadow-sm'
        )}
      >
        <svg viewBox="0 0 64 64" className="w-[74%] h-[74%]" fill="none" aria-hidden="true">
          <path
            d="M17 18V46M17 18H25.5C34.2 18 39 23.4 39 32C39 40.6 34.2 46 25.5 46H17"
            stroke="#C6A46C"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M36 18V46H49"
            stroke="#EDE7DE"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="leading-none">
        <div className={cn('font-luxury font-bold whitespace-nowrap', titleSize, textColor)}>
          D&apos;alli <span className="text-[#C6A46C] italic">luxe</span>
        </div>
        {showSubtitle && (
          <div className={cn('text-[11px] mt-1 font-medium tracking-normal opacity-70', textColor)}>
            {subtitle || 'إدارة متجر الأزياء النسائية'}
          </div>
        )}
      </div>
    </div>
  );
};
