/**
 * Shared building blocks so every screen looks the same: page header, card, KPI tile, segmented tabs,
 * empty state, skeleton, badge. Colours come from the tokens in index.css.
 */
import React from 'react';

type IconType = React.ComponentType<{ className?: string }>;

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

/* -------------------------------- page header -------------------------------- */

export const PageHeader: React.FC<{
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: IconType;
  actions?: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, icon: Icon, actions, className }) => (
  <div className={cx('flex flex-col sm:flex-row sm:items-end justify-between gap-3', className)}>
    <div className="flex items-center gap-3 min-w-0">
      {Icon && (
        <span className="hidden sm:flex w-11 h-11 rounded-2xl bg-brand-50 text-brand items-center justify-center shrink-0 ring-1 ring-brand-100">
          <Icon className="w-5 h-5" />
        </span>
      )}
      <div className="min-w-0">
        <h2 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight leading-tight">{title}</h2>
        {subtitle && <p className="text-sm text-muted mt-0.5">{subtitle}</p>}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

/* ----------------------------------- card ----------------------------------- */

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement> & { pad?: boolean }> = ({ pad = true, className, ...rest }) => (
  <div className={cx('ds-card', pad && 'ds-card-pad', className)} {...rest} />
);

export const CardTitle: React.FC<{ icon?: IconType; title: React.ReactNode; hint?: React.ReactNode; action?: React.ReactNode }> = ({ icon: Icon, title, hint, action }) => (
  <div className="flex items-start justify-between gap-3 mb-4">
    <div className="min-w-0">
      <h3 className="text-[15px] font-bold text-ink flex items-center gap-2">
        {Icon && <Icon className="w-4 h-4 text-brand shrink-0" />}
        {title}
      </h3>
      {hint && <p className="text-xs text-muted mt-0.5">{hint}</p>}
    </div>
    {action}
  </div>
);

/* --------------------------------- KPI tile --------------------------------- */

const TONES = {
  brand: 'bg-brand-50 text-brand',
  rose: 'bg-rose-50 text-rose-600',
  amber: 'bg-amber-50 text-amber-600',
  sky: 'bg-sky-50 text-sky-600',
  indigo: 'bg-indigo-50 text-indigo-600',
} as const;

export const StatCard: React.FC<{
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: IconType;
  tone?: keyof typeof TONES;
  valueClass?: string;
  onClick?: () => void;
  className?: string;
}> = ({ label, value, hint, icon: Icon, tone = 'brand', valueClass, onClick, className }) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={cx(
        'ds-card p-4 sm:p-5 text-left flex flex-col gap-3 min-w-0',
        onClick && 'hover:shadow-[var(--shadow-raised)] hover:border-line-strong transition-shadow',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-muted leading-snug line-clamp-2">{label}</span>
        {Icon && (
          <span className={cx('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', TONES[tone])}>
            <Icon className="w-[18px] h-[18px]" />
          </span>
        )}
      </div>
      <div className={cx('font-display text-2xl sm:text-[28px] font-extrabold tracking-tight tabular-nums leading-none text-ink', valueClass)}>{value}</div>
      {hint && <div className="text-xs text-muted leading-snug line-clamp-2">{hint}</div>}
    </Tag>
  );
};

/* ------------------------------ segmented tabs ------------------------------ */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = 'md',
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: React.ReactNode; icon?: IconType; badge?: number }>;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div role="tablist" className={cx('inline-flex p-1 rounded-xl bg-surface-2 border border-line gap-0.5 max-w-full overflow-x-auto no-scrollbar', className)}>
      {options.map((o) => {
        const active = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'flex items-center gap-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm',
              active ? 'bg-white text-brand-900 shadow-[var(--shadow-card)] ring-1 ring-line' : 'text-muted hover:text-ink',
            )}
          >
            {Icon && <Icon className="w-4 h-4" />}
            {o.label}
            {o.badge ? <span className="ml-0.5 text-[10px] font-black bg-rose-500 text-white rounded-full px-1.5 leading-4">{o.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------- empty state -------------------------------- */

export const EmptyState: React.FC<{ icon?: IconType; title: React.ReactNode; text?: React.ReactNode; action?: React.ReactNode; className?: string }> = ({
  icon: Icon,
  title,
  text,
  action,
  className,
}) => (
  <div className={cx('text-center py-10 px-4', className)}>
    {Icon && (
      <div className="w-14 h-14 rounded-2xl bg-brand-50 text-brand mx-auto flex items-center justify-center mb-3 ring-1 ring-brand-100">
        <Icon className="w-7 h-7" />
      </div>
    )}
    <p className="font-bold text-ink">{title}</p>
    {text && <p className="text-sm text-muted mt-1 max-w-sm mx-auto">{text}</p>}
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

/* --------------------------------- skeleton --------------------------------- */

export const Skeleton: React.FC<{ className?: string }> = ({ className }) => <div className={cx('ds-skeleton rounded-xl', className)} aria-hidden="true" />;

export const PageSkeleton: React.FC = () => (
  <div className="space-y-5" aria-busy="true" aria-label="Loading">
    <Skeleton className="h-9 w-56" />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-28" />
      ))}
    </div>
    <Skeleton className="h-72" />
  </div>
);

/* ----------------------------------- badge ----------------------------------- */

const BADGE = {
  green: 'bg-brand-50 text-brand-800 ring-brand-100',
  red: 'bg-rose-50 text-rose-700 ring-rose-100',
  amber: 'bg-amber-50 text-amber-800 ring-amber-100',
  blue: 'bg-sky-50 text-sky-800 ring-sky-100',
  gray: 'bg-gray-100 text-gray-700 ring-gray-200',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-100',
} as const;

export const Badge: React.FC<{ tone?: keyof typeof BADGE; children: React.ReactNode; className?: string }> = ({ tone = 'gray', children, className }) => (
  <span className={cx('ds-chip ring-1 ring-inset', BADGE[tone], className)}>{children}</span>
);

/* ---------------------------------- alert ---------------------------------- */

export const Notice: React.FC<{ tone?: 'info' | 'warn' | 'error' | 'success'; icon?: IconType; children: React.ReactNode; className?: string }> = ({
  tone = 'info',
  icon: Icon,
  children,
  className,
}) => {
  const t = {
    info: 'bg-sky-50 border-sky-200 text-sky-900',
    warn: 'bg-amber-50 border-amber-200 text-amber-900',
    error: 'bg-rose-50 border-rose-200 text-rose-800',
    success: 'bg-brand-50 border-brand-100 text-brand-900',
  }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm', t, className)}>
      {Icon && <Icon className="w-4 h-4 mt-0.5 shrink-0" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
};
