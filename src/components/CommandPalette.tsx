import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PHASES_92 } from '../data/phases92.ts';
import { unifiedBackendSearch } from '../lib/ayatClient.ts';
import type { ScreenId, UnifiedSearchHit } from '../types/ayat.ts';
import { NAV_ITEMS } from './Sidebar.tsx';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (screen: ScreenId, phaseHighlight?: number) => void;
}

export function CommandPalette({ open, onClose, onNavigate }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [backendHits, setBackendHits] = useState<UnifiedSearchHit[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setBackendHits([]);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setBackendHits([]);
      return;
    }
    let active = true;
    const handle = setTimeout(() => {
      unifiedBackendSearch(q, 10)
        .then((res) => {
          if (active && res.ok && Array.isArray(res.results)) {
            setBackendHits(res.results);
          }
        })
        .catch(() => {
          if (active) setBackendHits([]);
        });
    }, 140);
    return () => {
      active = false;
      clearTimeout(handle);
    };
  }, [open, query]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const screens = NAV_ITEMS.filter(
      (item) =>
        !q || item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q),
    ).slice(0, 8);

    const phases = q
      ? PHASES_92.filter(
          (p) =>
            String(p.phase) === q ||
            `phase ${p.phase}`.includes(q) ||
            p.title.toLowerCase().includes(q) ||
            p.status.toLowerCase().includes(q),
        ).slice(0, 6)
      : PHASES_92.slice(0, 4);

    return { screens, phases };
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AYAT Studio Command Palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl bg-[#141A1D] border border-white/[0.12] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/[0.08]">
          <Search className="h-4 w-4 text-[#C5A46D] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Unified search across memories, docs, tasks, tools, screens, and phases (1-92)..."
            className="w-full bg-transparent text-sm text-[#F7F2E7] placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 text-slate-400 hover:text-[#F7F2E7] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-3">
          {backendHits.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-emerald-400">
                Unified Backend Search (SQLite + Docs + 92 Phases)
              </div>
              {backendHits.map((hit) => (
                <button
                  key={`${hit.domain}-${hit.id}`}
                  type="button"
                  onClick={() => {
                    onNavigate(hit.screen, hit.phase);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left text-sm text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[#F7F2E7]">{hit.title}</div>
                    <div className="truncate text-[11px] text-slate-500">{hit.subtitle}</div>
                  </div>
                  <span className="text-[10px] font-mono uppercase text-[#C5A46D] shrink-0">
                    {hit.domain}
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.screens.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Studio Screens
              </div>
              {results.screens.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-[#C5A46D]" />
                      <span>{item.label}</span>
                    </span>
                    <span className="text-xs text-slate-500">{item.group}</span>
                  </button>
                );
              })}
            </div>
          )}

          {results.phases.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                92-Phase Master Specification
              </div>
              {results.phases.map((p) => (
                <button
                  key={p.phase}
                  type="button"
                  onClick={() => {
                    onNavigate('phase-tracker', p.phase);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left text-sm text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="truncate">
                    <span className="font-mono text-[#C5A46D] mr-2">P{String(p.phase).padStart(2, '0')}</span>
                    {p.title}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">{p.status}</span>
                </button>
              ))}
            </div>
          )}

          {results.screens.length === 0 && results.phases.length === 0 && backendHits.length === 0 && (
            <div className="py-8 text-center text-sm text-slate-500">
              No matching screen, record, or phase found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
