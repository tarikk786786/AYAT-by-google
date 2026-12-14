import { useEffect, useRef, useState } from 'react';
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
    'bg-gold-champagne text-[#101415] hover:bg-[#D4B680] font-semibold shadow-[0_0_20px_rgba(197,164,109,0.4)] border border-[#D9BD8B]/40 transition-all duration-200 active:scale-[0.96]',
  secondary:
    'bg-[#1B2326]/80 text-ivory-warm hover:bg-[#222D31]/90 border border-gold-champagne/30 font-medium shadow-lg backdrop-blur-sm transition-all duration-200 active:scale-[0.96]',
  outline:
    'bg-transparent text-ivory-warm/90 border border-ivory-warm/14 hover:bg-emerald-deep/45 hover:border-gold-champagne/50 font-medium shadow-sm transition-all duration-200 active:scale-[0.96]',
  ghost:
    'bg-transparent text-[#9AA5B1] hover:bg-ivory-warm/[0.08] hover:text-ivory-warm font-medium transition-all duration-200 active:scale-[0.96]',
  danger:
    'bg-rose-500/15 text-rose-200 border border-rose-500/35 hover:bg-rose-500/25 hover:border-rose-500/50 font-medium transition-all duration-200 active:scale-[0.96]',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 min-h-9 px-3 text-xs rounded-xl',
  md: 'h-10 min-h-10 px-4 text-xs rounded-xl',
  lg: 'h-11 min-h-11 px-5 text-sm rounded-xl',
  icon: 'h-10 w-10 min-h-10 min-w-10 p-0 rounded-xl inline-flex items-center justify-center',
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
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-[background-color,border-color,color,transform,box-shadow] duration-200 ease-out cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-champagne/70 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0B1012]',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      {...props}
    />
  );
}

const PANEL_LAYOUT_KEY = 'ayat.panel-layout';

type PanelLayoutEntry = { dx?: number; dy?: number; w?: number; h?: number; collapsed?: boolean };

function readPanelLayout(): Record<string, PanelLayoutEntry> {
  try {
    const raw = localStorage.getItem(PANEL_LAYOUT_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PanelLayoutEntry>) : {};
  } catch {
    return {};
  }
}

function writePanelLayout(id: string, patch: PanelLayoutEntry) {
  try {
    const all = readPanelLayout();
    all[id] = { ...all[id], ...patch };
    localStorage.setItem(PANEL_LAYOUT_KEY, JSON.stringify(all));
  } catch {
    // storage unavailable (private mode) — panel still works, just not persisted
  }
}

export function Panel({
  className,
  id,
  children,
  ...props
}: HTMLAttributes<HTMLElement> & { id?: string }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const dragRef = useRef<{ mode: 'move' | 'resize'; sx: number; sy: number; w0: number; h0: number } | null>(null);

  useEffect(() => {
    if (!id) return;
    const saved = readPanelLayout()[id];
    const el = sectionRef.current;
    if (!saved || !el) return;
    if (saved.dx || saved.dy) el.style.transform = `translate(${saved.dx ?? 0}px, ${saved.dy ?? 0}px)`;
    if (saved.w) el.style.width = `${saved.w}px`;
    if (saved.h) el.style.height = `${saved.h}px`;
    if (saved.collapsed) setCollapsed(true);
  }, [id]);

  const onHeaderPointerDown = (e: React.PointerEvent) => {
    if (!id) return;
    if ((e.target as HTMLElement).closest('button, input, select, a, textarea')) return;
    const el = sectionRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = { mode: 'move', sx: e.clientX, sy: e.clientY, w0: rect.width, h0: rect.height };
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d || d.mode !== 'move') return;
      el.style.transform = `translate(${ev.clientX - d.sx}px, ${ev.clientY - d.sy}px)`;
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      writePanelLayout(id, { dx: ev.clientX - (dragRef.current?.sx ?? ev.clientX), dy: ev.clientY - (dragRef.current?.sy ?? ev.clientY) });
      dragRef.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onGripPointerDown = (e: React.PointerEvent) => {
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    const el = sectionRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = { mode: 'resize', sx: e.clientX, sy: e.clientY, w0: rect.width, h0: rect.height };
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d || d.mode !== 'resize') return;
      el.style.width = `${Math.max(260, d.w0 + ev.clientX - d.sx)}px`;
      el.style.height = `${Math.max(140, d.h0 + ev.clientY - d.sy)}px`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const d = dragRef.current;
      if (d) writePanelLayout(id, { w: Math.max(260, d.w0 + (el.getBoundingClientRect().width - d.w0)), h: Math.max(140, d.h0 + (el.getBoundingClientRect().height - d.h0)) });
      dragRef.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      const next = !c;
      if (id) writePanelLayout(id, { collapsed: next });
      return next;
    });
  };

  return (
    <section
      ref={(el) => {
        sectionRef.current = el;
      }}
      id={id}
      className={cn(
        'relative min-w-0 rounded-2xl bg-surface/[90] border border-ivory-warm/[0.10] text-ivory-warm shadow-[0_12px_48px_rgba(0,0,0,0.55)] backdrop-blur-md',
        id && '[&>*:first-child]:cursor-grab [&>*:first-child]:active:cursor-grabbing',
        className,
      )}
      {...props}
    >
      {id && (
        <>
          <div
            className="absolute inset-x-0 top-0 z-10 h-9"
            style={{ cursor: 'grab' }}
            onPointerDown={onHeaderPointerDown}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={toggleCollapsed}
            className="absolute right-2 top-2 z-20 rounded-md px-2 py-0.5 text-[10px] font-medium text-mist hover:text-ivory-warm hover:bg-ivory-warm/[0.10]"
            aria-expanded={!collapsed}
          >
            {collapsed ? 'Expand' : 'Collapse'}
          </button>
          <div
            className="absolute bottom-1 right-1 z-20 h-4 w-4 cursor-nwse-resize opacity-40 hover:opacity-100"
            style={{ touchAction: 'none' }}
            onPointerDown={onGripPointerDown}
            title="Drag to resize"
            role="separator"
            aria-label="Resize panel"
          >
            <svg width="14" height="14" viewBox="0 0 14 14">
              <path d="M13 5 L5 13 M13 9 L9 13" stroke="currentColor" strokeWidth="1.4" fill="none" />
            </svg>
          </div>
        </>
      )}
      {!collapsed && children}
      {collapsed && (
        <div className="px-4 py-3 text-xs text-mist">
          Panel collapsed.{' '}
          <button type="button" onClick={toggleCollapsed} className="text-gold-champagne underline underline-offset-2">
            Expand
          </button>
        </div>
      )}
    </section>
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
        'px-4 py-3.5 border-b border-ivory-warm/[0.10] bg-[#101618]/70 flex flex-wrap items-center justify-between gap-2 backdrop-blur-md',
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
        'w-full rounded-xl bg-obsidian/[80] border border-ivory-warm/[0.12] px-3 py-2.5 text-sm text-ivory-warm placeholder:text-[#7E8B97] transition-all duration-200 focus:outline-none focus:border-gold-champagne focus-visible:ring-1 focus-visible:ring-gold-champagne/50 shadow-[inset_0_1px_3px_rgba(0,0,0,0.6)]',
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
        'w-full rounded-xl bg-obsidian/[80] border border-ivory-warm/[0.12] px-3 py-2.5 text-sm text-ivory-warm placeholder:text-[#7E8B97] transition-all duration-200 focus:outline-none focus:border-gold-champagne focus-visible:ring-1 focus-visible:ring-gold-champagne/50 shadow-[inset_0_1px_3px_rgba(0,0,0,0.6)]',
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
        'w-full rounded-xl bg-obsidian/[80] border border-ivory-warm/[0.12] px-2.5 py-2.5 text-sm text-ivory-warm transition-all duration-200 focus:outline-none focus:border-gold-champagne focus-visible:ring-1 focus-visible:ring-gold-champagne/50 shadow-[inset_0_1px_3px_rgba(0,0,0,0.6)]',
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
        'inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-obsidian/[60] border border-ivory-warm/[0.10] shadow-[inset_0_1px_3px_rgba(0,0,0,0.6)] backdrop-blur-sm',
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
              'inline-flex items-center gap-1.5 px-3 py-1.5 min-h-9 text-xs rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.96]',
              active
                ? 'bg-emerald-deep/70 text-ivory-warm border border-gold-champagne/50 font-medium shadow-[0_0_15px_rgba(16,59,54,0.4)]'
                : 'text-[#9AA5B1] hover:text-ivory-warm hover:bg-ivory-warm/[0.06]',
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
      ? 'text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.4)]'
      : tone === 'warning'
        ? 'text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.4)]'
        : tone === 'danger'
          ? 'text-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.4)]'
          : tone === 'info'
            ? 'text-gold-champagne shadow-[0_0_12px_rgba(197,164,109,0.4)]'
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
        'rounded-2xl bg-surface/[90] border border-ivory-warm/[0.10] px-6 py-12 text-center flex flex-col items-center justify-center gap-4 shadow-[0_12px_48px_rgba(0,0,0,0.55)] backdrop-blur-md',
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
    <button type="button" onClick={onClick} className="ayat-metric-item cursor-pointer group">
      <div className="flex items-center justify-between gap-3 text-[12px] text-[#9AA5B1] group-hover:text-ivory-warm transition-colors duration-200">
        <span>{label}</span>
        {icon}
      </div>
      <div className="mt-2 font-display text-[1.85rem] leading-none font-medium tabular-nums text-ivory-warm group-hover:text-gold-champagne transition-colors duration-200">
        {value}
      </div>
      <div className="mt-2 text-[11px] leading-4 text-[#7E8B97]">{hint}</div>
    </button>
  );
}

/**
 * Animated metric dial — premium visual feedback for live telemetry.
 */
interface DialProps {
  value: number;
  label: string;
  size?: number;
}

function Dial({ value, label, size = 96 }: DialProps) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="relative flex flex-col items-center">
      <svg
        width={size}
        height={size}
        className="transform -rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={(size - 12) / 2}
          fill="none"
          stroke="#0E1315"
          strokeWidth="10"
          className="opacity-50"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={(size - 12) / 2}
          fill="none"
          stroke="url(#ayat-dial-gradient)"
          strokeWidth="10"
          strokeLinecap="round"
          className="transition-all duration-500 ease-out"
          style={{ strokeDasharray: `314 314`, strokeDashoffset: `${314 - (314 * pct) / 100}` }}
        />
      </svg>
      <defs>
        <linearGradient id="ayat-dial-gradient" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#C5A46D" />
          <stop offset="1" stopColor="#103B36" />
        </linearGradient>
      </defs>
      <div className="mt-3">
        <div className="font-display text-xl font-bold tabular-nums text-ivory-warm">{pct}%</div>
        <div className="text-[10px] text-[#9AA5B1] uppercase tracking-wider">{label}</div>
      </div>
    </div>
  );
}

/**
 * Premium animated status pill showing live backend state with a glow.
 */
interface StatusPillProps {
  label: string;
  tone: 'healthy' | 'warning' | 'danger' | 'info' | 'muted';
  value?: string;
}

export function StatusPill({ label, tone, value }: StatusPillProps) {
  const toneClass =
    tone === 'healthy'
      ? 'bg-emerald-deep/40 text-emerald-300 border border-emerald-400/25 shadow-[0_0_15px_rgba(52,211,153,0.3)]'
      : tone === 'warning'
        ? 'bg-amber-500/15 text-amber-300 border border-amber-400/25 shadow-[0_0_15px_rgba(251,191,36,0.3)]'
        : tone === 'danger'
          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/25 shadow-[0_0_15px_rgba(244,63,94,0.3)]'
          : tone === 'info'
            ? 'bg-emerald-deep/40 text-gold-champagne border border-gold-champagne/25 shadow-[0_0_15px_rgba(197,164,109,0.3)]'
            : 'bg-surface/60 text-[#9AA5B1] border border-ivory-warm/10';

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-[11px] font-medium font-mono border ${toneClass}`}>
      <span className="h-1.5 w-1.5 rounded-full animate-pulse opacity-80" />
      {label}
      {value && (
        <span className="ml-1 text-ivory-warm/80">{value}</span>
      )}
    </span>
  );
}

export { Dial };
