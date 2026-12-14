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

const PANEL_LAYOUT_KEY = 'ayat_panel_layout_v1';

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

  // Restore saved layout for this panel id (shared storage key with drag state).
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
        'relative min-w-0 rounded-2xl bg-surface border border-ivory-warm/[0.08] text-ivory-warm',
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
            className="absolute right-2 top-2 z-20 rounded-md px-2 py-0.5 text-[10px] font-medium text-mist hover:text-ivory-warm hover:bg-ivory-warm/[0.06]"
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
