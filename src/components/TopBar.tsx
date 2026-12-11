import { AlertOctagon, Languages, Menu, Search, ShieldAlert, Wifi, WifiOff } from 'lucide-react';
import type { ConnectionMode, ConnectionStatus, ScreenId } from '../types/ayat.ts';
import { NAV_ITEMS } from './Sidebar.tsx';

interface TopBarProps {
  activeScreen: ScreenId;
  connectionMode: ConnectionMode;
  connectionStatus: ConnectionStatus;
  realtimeTransport: 'ws_connected' | 'sse_fallback' | 'reconnecting';
  uiDirection: 'ltr' | 'rtl' | 'auto';
  onCycleUiDirection: () => void;
  sampleDataEnabled: boolean;
  onToggleSampleData: () => void;
  onOpenConnectionModal: () => void;
  onOpenCommandPalette: () => void;
  onOpenMobileNav: () => void;
  onTriggerEmergencyLock: () => void;
  onNavigate: (screen: ScreenId) => void;
  pendingApprovalCount: number;
  lastSyncAt: string | null;
}

export function TopBar({
  activeScreen,
  connectionMode,
  connectionStatus,
  realtimeTransport,
  uiDirection,
  onCycleUiDirection,
  sampleDataEnabled,
  onToggleSampleData,
  onOpenConnectionModal,
  onOpenCommandPalette,
  onOpenMobileNav,
  onTriggerEmergencyLock,
  onNavigate,
  pendingApprovalCount,
  lastSyncAt,
}: TopBarProps) {
  const current = NAV_ITEMS.find((n) => n.id === activeScreen);
  const isConnected = connectionStatus === 'connected';
  const modeLabel =
    connectionMode === 'local'
      ? 'MODE A · LOCAL'
      : connectionMode === 'paired_remote'
        ? 'MODE B · PAIRED'
        : 'MODE C · PREVIEW';
  const transportLabel =
    realtimeTransport === 'ws_connected'
      ? 'WS LIVE'
      : realtimeTransport === 'reconnecting'
        ? 'WS RECONNECTING'
        : 'SSE LIVE';

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-[#0E1117]/95 backdrop-blur-md border-b border-white/[0.08]">
      <div className="h-14 px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="lg:hidden p-1.5 rounded-md text-slate-300 hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
              {current?.label ?? 'AYAT Studio'}
            </h1>
            <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-500 font-mono">
              <span>{modeLabel}</span>
              <span>·</span>
              <span
                className={
                  realtimeTransport === 'ws_connected' ? 'text-emerald-400/90' : 'text-cyan-400/90'
                }
              >
                {transportLabel}
              </span>
              <span>·</span>
              <span>
                Last sync:{' '}
                {lastSyncAt
                  ? new Date(lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                  : 'never'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* UI Direction Quick Toggle (LTR / RTL / Auto) */}
          <button
            type="button"
            onClick={onCycleUiDirection}
            title="Cycle UI Layout Direction (LTR / RTL / Auto)"
            aria-label={`UI Direction: ${uiDirection.toUpperCase()}`}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-mono text-slate-300 bg-white/[0.04] ring-1 ring-white/[0.08] hover:bg-white/[0.08] cursor-pointer whitespace-nowrap"
          >
            <Languages className="h-3.5 w-3.5 text-cyan-400" />
            <span className="uppercase">{uiDirection}</span>
          </button>

          {/* Connection Status Button (desktop/tablet) */}
          <button
            type="button"
            onClick={onOpenConnectionModal}
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap ${
              isConnected
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                : 'bg-rose-500/12 text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/20'
            }`}
          >
            {isConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{isConnected ? 'CONNECTED' : 'DISCONNECTED'}</span>
          </button>

          {/* Explicit Sample Preview Toggle (desktop/tablet) */}
          <button
            type="button"
            onClick={onToggleSampleData}
            aria-pressed={sampleDataEnabled}
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap ${
              sampleDataEnabled
                ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/35'
                : 'bg-white/[0.04] text-slate-400 ring-1 ring-white/[0.08] hover:text-slate-200'
            }`}
          >
            <span>{sampleDataEnabled ? 'SAMPLE: ON' : 'SAMPLE: OFF'}</span>
          </button>

          {/* Pending Approvals Quick Jump */}
          {pendingApprovalCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('permissions-security')}
              className="hidden md:inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium bg-amber-500/12 text-amber-200 ring-1 ring-amber-500/30 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
              <span className="tabular-nums">{pendingApprovalCount} Approvals</span>
            </button>
          )}

          {/* Command Palette Trigger */}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Open command palette"
            className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-300 bg-white/[0.04] ring-1 ring-white/[0.08] hover:bg-white/[0.08] cursor-pointer whitespace-nowrap"
          >
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <span className="hidden md:inline">Search</span>
            <kbd className="hidden md:inline text-[10px] font-mono text-slate-500">Ctrl K</kbd>
          </button>

          {/* Emergency Stop / Lock */}
          <button
            type="button"
            onClick={onTriggerEmergencyLock}
            title="Emergency Lock & Stop Active Operations"
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium bg-rose-500/15 text-rose-200 ring-1 ring-rose-500/30 hover:bg-rose-500/25 cursor-pointer whitespace-nowrap"
          >
            <AlertOctagon className="h-3.5 w-3.5 text-rose-400" />
            <span className="hidden sm:inline">Lock</span>
          </button>
        </div>
      </div>

      {/* Dedicated compact status strip on narrow mobile screens (<640px) */}
      <div className="sm:hidden px-3 pb-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenConnectionModal}
          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-mono font-medium cursor-pointer ${
            isConnected
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
              : 'bg-rose-500/12 text-rose-300 ring-1 ring-rose-500/30'
          }`}
        >
          {isConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          <span>{isConnected ? 'CONNECTED' : 'DISCONNECTED'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleSampleData}
          aria-pressed={sampleDataEnabled}
          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-mono font-medium cursor-pointer ${
            sampleDataEnabled
              ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/35'
              : 'bg-white/[0.04] text-slate-400 ring-1 ring-white/[0.08]'
          }`}
        >
          <span>{sampleDataEnabled ? 'SAMPLE: ON' : 'SAMPLE: OFF'}</span>
        </button>
      </div>
    </header>
  );
}
