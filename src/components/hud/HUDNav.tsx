import { useState } from 'react';
import { Menu, Search, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { NAV_ITEMS } from '../Sidebar.tsx';
import type { ScreenId } from '../../types/ayat.ts';

interface HUDNavProps {
  activeScreen: ScreenId;
  onSelect: (id: ScreenId) => void;
  pendingApprovalCount: number;
  onEmergencyStop?: () => void;
  side: 'left' | 'right';
}

const GROUPS = [...new Set(NAV_ITEMS.map(({ group }) => group))];
const narrowWindow = () => window.matchMedia('(max-width: 899px)').matches;

export function HUDNav({ activeScreen, onSelect, pendingApprovalCount, onEmergencyStop, side }: HUDNavProps) {
  const [collapsed, setCollapsed] = useState(narrowWindow);
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const select = (id: ScreenId) => {
    onSelect(id);
    setQuery('');
    if (narrowWindow()) setCollapsed(true);
  };
  const visibleItems = NAV_ITEMS.filter(({ label, shortLabel, group, id }) =>
    `${label} ${shortLabel} ${group} ${id}`.toLowerCase().includes(search),
  );
  const currentLabel = NAV_ITEMS.find(({ id }) => id === activeScreen)?.label;

  return (
    <aside
      data-ayat-hud-nav={collapsed ? 'collapsed' : 'expanded'}
      className={`fixed inset-y-0 z-40 flex max-w-[calc(100vw-2rem)] flex-col border-ivory-warm/[0.08] bg-[#0a0d0f]/95 shadow-xl ${side === 'left' ? 'left-0 border-r' : 'right-0 border-l'} ${collapsed ? 'w-16' : 'w-80'}`}
    >
      <div className={`flex h-14 shrink-0 items-center gap-2 border-b border-ivory-warm/[0.08] px-3 ${collapsed ? 'justify-center' : 'justify-between'}`}>
        {!collapsed && (
          <div className="min-w-0">
            <div className="text-[15px] font-editorial font-bold text-ivory-warm">AYAT</div>
            <div className="truncate text-[11px] text-gold-champagne/80">{currentLabel}</div>
          </div>
        )}
        <button type="button" aria-expanded={!collapsed} aria-controls="ayat-window-navigation"
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          onClick={() => setCollapsed((current) => !current)}
          className="rounded-lg p-2 text-slate-300 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-gold-champagne"
        >
          {collapsed ? <Menu className="h-5 w-5" /> : <X className="h-5 w-5" />}
        </button>
      </div>
      {!collapsed && (
        <>
          <label className="mx-3 mt-3 flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2">
            <Search className="h-4 w-4 shrink-0 text-gold-champagne" aria-hidden="true" />
            <input type="search" aria-label="Find a screen" placeholder="Find a screen"
              className="w-full min-w-0 bg-transparent text-sm outline-none"
              value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <nav id="ayat-window-navigation" aria-label="AYAT screens" className="flex-1 overflow-y-auto p-3">
            {visibleItems.length === 0 && <p className="p-2 text-sm text-slate-400">No matching screens.</p>}
            {GROUPS.map((group) => {
              const items = visibleItems.filter((item) => item.group === group);
              if (!items.length) return null;
              return (
                <section key={group} className="mb-3">
                  <h2 className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{group}</h2>
                  {items.map(({ id, label, icon: Icon }) => (
                    <button key={id} type="button" aria-current={id === activeScreen ? 'page' : undefined}
                      onClick={() => select(id)}
                      className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-gold-champagne ${id === activeScreen ? 'bg-emerald-900/60 text-ivory-warm' : 'text-slate-300'}`}>
                      <Icon className="h-4 w-4 shrink-0 text-gold-champagne" aria-hidden="true" />
                      {label}
                    </button>
                  ))}
                </section>
              );
            })}
          </nav>
        </>
      )}
      <div className="mt-auto space-y-2 border-t border-white/10 p-2">
        {!collapsed && pendingApprovalCount > 0 && (
          <button type="button" onClick={() => select('permissions-security')}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500/15 px-2 py-2 text-xs font-semibold text-amber-200">
            <ShieldCheck className="h-4 w-4" /> Approvals ({pendingApprovalCount})
          </button>
        )}
        {onEmergencyStop && (
          <button type="button" aria-label="Emergency Stop" title="Emergency Stop" onClick={onEmergencyStop}
            className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/15 px-1 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25">
            <ShieldAlert className="h-4 w-4 shrink-0" />{!collapsed && 'Emergency Stop'}
          </button>
        )}
      </div>
    </aside>
  );
}
