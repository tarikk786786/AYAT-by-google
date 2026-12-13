import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { cn } from '../../lib/utils.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-gold-champagne text-[#101415] hover:bg-[#D4B680] font-semibold shadow-none border border-[#D9BD8B]/40',
  secondary:
    'bg-[#1B2326] text-ivory-warm hover:bg-[#222D31] border border-gold-champagne/25 font-medium',
  outline:
    'bg-transparent text-ivory-warm/90 border border-ivory-warm/14 hover:bg-emerald-deep/45 hover:border-gold-champagne/45 font-medium',
  ghost:
    'bg-transparent text-[#9AA5B1] hover:bg-ivory-warm/[0.06] hover:text-ivory-warm font-medium',
  danger:
    'bg-rose-500/15 text-rose-200 border border-rose-500/35 hover:bg-rose-500/25 font-medium',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 min-h-9 px-3 text-xs rounded-lg',
  md: 'h-10 min-h-10 px-4 text-xs rounded-lg',
  lg: 'h-11 min-h-11 px-5 text-sm rounded-lg',
  icon: 'h-10 w-10 min-h-10 min-w-10 p-0 rounded-lg inline-flex items-center justify-center',
};

export function Button({
  className,
  variant = 'secondary',
  size = 'md',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-[background-color,border-color,color,transform] duration-150 ease-out cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-champagne/70 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0B1012]',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      {...props}
    />
  );
}

export function Panel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <section
      className={cn(
        'min-w-0 rounded-2xl bg-surface border border-ivory-warm/[0.08] text-ivory-warm',
        className,
      )}
      {...props}
    />
  );
}

export function PanelHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'px-4 py-3.5 border-b border-ivory-warm/[0.07] bg-[#101618]/80 flex flex-wrap items-center justify-between gap-2',
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-ivory-warm truncate">{title}</h2>
        {subtitle && <p className="text-xs text-[#9AA5B1] mt-0.5 leading-5">{subtitle}</p>}
      </div>
      {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full rounded-lg bg-obsidian border border-ivory-warm/[0.11] px-3 py-2 text-sm text-ivory-warm placeholder:text-[#7E8B97] transition-colors focus:outline-none focus:border-gold-champagne focus-visible:ring-1 focus-visible:ring-gold-champagne/45',
        className,
      )}
      {...props}
    />
  );
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full rounded-lg bg-obsidian border border-ivory-warm/[0.11] px-3 py-2 text-sm text-ivory-warm placeholder:text-[#7E8B97] transition-colors focus:outline-none focus:border-gold-champagne focus-visible:ring-1 focus-visible:ring-gold-champagne/45',
        className,
      )}
      {...props}
    />
  );
}

export function SelectInput({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full rounded-lg bg-obsidian border border-ivory-warm/[0.11] px-2.5 py-2 text-sm text-ivory-warm transition-colors focus:outline-none focus:border-gold-champagne focus-visible:ring-1 focus-visible:ring-gold-champagne/45',
        className,
      )}
      {...props}
    />
  );
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: { id: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-obsidian border border-ivory-warm/[0.08]',
        className,
      )}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onChange(opt.id)}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 min-h-9 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.97]',
              active
                ? 'bg-emerald-deep/65 text-ivory-warm border border-gold-champagne/45 font-medium'
                : 'text-[#9AA5B1] hover:text-ivory-warm',
            )}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function StatusToneText({
  tone,
  children,
  className,
}: {
  tone: 'healthy' | 'warning' | 'danger' | 'info' | 'muted';
  children: ReactNode;
  className?: string;
}) {
  const toneClass =
    tone === 'healthy'
      ? 'text-emerald-300'
      : tone === 'warning'
        ? 'text-amber-300'
        : tone === 'danger'
          ? 'text-rose-300'
          : tone === 'info'
            ? 'text-gold-champagne'
            : 'text-[#9AA5B1]';

  return (
    <span className={cn('font-mono text-[11px] tracking-wide', toneClass, className)}>
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-xl bg-surface border border-ivory-warm/[0.08] px-6 py-10 text-center flex flex-col items-center justify-center gap-2.5',
        className,
      )}
    >
      {icon && <div className="text-gold-champagne/70">{icon}</div>}
      <div className="text-sm font-medium text-ivory-warm">{title}</div>
      <p className="text-xs text-[#9AA5B1] max-w-md leading-relaxed">{description}</p>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function MetricStrip({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={cn('ayat-metric-strip', className)}>{children}</section>;
}

export function MetricItem({
  label,
  value,
  hint,
  icon,
  onClick,
}: {
  label: string;
  value: ReactNode;
  hint: string;
  icon?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="ayat-metric-item cursor-pointer">
      <div className="flex items-center justify-between gap-3 text-[12px] text-[#9AA5B1]">
        <span>{label}</span>
        {icon}
      </div>
      <div className="mt-2 font-display text-[1.85rem] leading-none font-medium tabular-nums text-ivory-warm">
        {value}
      </div>
      <div className="mt-2 text-[11px] leading-4 text-[#7E8B97]">{hint}</div>
    </button>
  );
}
