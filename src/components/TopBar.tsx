import {
  AlertOctagon,
  Languages,
  Lock,
  Menu,
  PanelRightOpen,
  Search,
  ShieldAlert,
  Unlock,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ConnectionMode, ConnectionStatus, OwnerAuthStatusPayload, ScreenId } from '../types/ayat.ts';
import { NAV_ITEMS } from './Sidebar.tsx';

interface TopBarProps {
  activeScreen: ScreenId;
  connectionMode: ConnectionMode;
  connectionStatus: ConnectionStatus;
  realtimeTransport: 'ws_connected' | 'sse_fallback' | 'reconnecting';
  uiDirection: 'ltr' | 'rtl' | 'auto';
  onCycleUiDirection: () => void;
  authStatus: OwnerAuthStatusPayload | null;
  onOpenAuthModal: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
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
  authStatus,
  onOpenAuthModal,
  copilotOpen,
  onToggleCopilot,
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
      ? 'Local host'
      : connectionMode === 'paired_remote'
        ? 'Paired remote'
        : 'Gateway preview';
  const transportLabel =
    realtimeTransport === 'ws_connected'
      ? 'Live websocket'
      : realtimeTransport === 'reconnecting'
        ? 'Reconnecting'
        : 'Event stream';

  const authProtected = Boolean(authStatus?.protectionActive);
  const authUnlocked = !authProtected || Boolean(authStatus?.authenticated);

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-[#101618]/92 backdrop-blur-md border-b border-ivory-warm/[0.08]">
      <div className="h-14 px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 rounded-md text-ivory-warm/80 hover:bg-ivory-warm/[0.06] cursor-pointer shrink-0"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <h1 className="text-[1.15rem] sm:text-[1.3rem] font-editorial font-semibold text-ivory-warm truncate leading-tight">
              {current?.label ?? 'AYAT Console'}
            </h1>
            <div className="hidden sm:flex items-center gap-2 text-[11px] text-[#7E8B97]">
              <span>{modeLabel}</span>
              <span className="text-gold-champagne">/</span>
              <span
                className={
                  realtimeTransport === 'ws_connected' ? 'text-emerald-300' : 'text-gold-champagne'
                }
              >
                {transportLabel}
              </span>
              <span className="text-gold-champagne">/</span>
              <span className="tabular-nums font-mono">
                {lastSyncAt
                  ? `Synced ${new Date(lastSyncAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : 'Sync pending'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onCycleUiDirection}
            title="Cycle layout direction"
            aria-label={`Layout direction: ${uiDirection}`}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] text-ivory-warm/85 bg-[#1B2326] border border-ivory-warm/[0.09] hover:border-gold-champagne/40 cursor-pointer whitespace-nowrap"
          >
            <Languages className="h-3.5 w-3.5 text-gold-champagne" />
            <span className="uppercase font-mono">{uiDirection}</span>
          </button>

          <button
            type="button"
            onClick={onOpenConnectionModal}
            className={`hidden sm:inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap border ${
              isConnected
                ? 'bg-emerald-deep/60 text-emerald-300 border-emerald-400/35'
                : 'bg-[#1B2326] text-ivory-warm/85 border-ivory-warm/[0.09] hover:border-gold-champagne/40'
            }`}
          >
            {isConnected ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-gold-champagne" />
            )}
            <span>{isConnected ? 'Host live' : 'Connect host'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAuthModal}
            title="Owner security session"
            aria-label="Owner security session"
            className={`hidden md:inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap border ${
              authProtected && !authUnlocked
                ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                : 'bg-[#1B2326] text-ivory-warm/85 border-ivory-warm/[0.09] hover:border-gold-champagne/40'
            }`}
          >
            {authUnlocked ? (
              <Unlock className="h-3.5 w-3.5 text-emerald-300" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-amber-300" />
            )}
            <span>{authProtected ? (authUnlocked ? 'Owner' : 'Locked') : 'Vault'}</span>
          </button>

          {pendingApprovalCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('permissions-security')}
              className="hidden md:inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-amber-500/12 text-amber-200 border border-amber-400/35 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
              <span className="tabular-nums">{pendingApprovalCount} waiting</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Open command palette"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-ivory-warm/85 bg-[#1B2326] border border-ivory-warm/[0.09] hover:border-gold-champagne/40 cursor-pointer whitespace-nowrap"
          >
            <Search className="h-3.5 w-3.5 text-[#9AA5B1]" />
            <span className="hidden lg:inline">Search</span>
            <kbd className="hidden lg:inline text-[10px] font-mono text-[#7E8B97]">Ctrl K</kbd>
          </button>

          <button
            type="button"
            onClick={onToggleCopilot}
            aria-pressed={copilotOpen}
            aria-label="Toggle AYAT Copilot Inspector"
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap border ${
              copilotOpen
                ? 'bg-emerald-deep text-ivory-warm border-gold-champagne/60'
                : 'bg-[#1B2326] text-ivory-warm border-ivory-warm/[0.09] hover:border-gold-champagne/40'
            }`}
          >
            <PanelRightOpen className="h-3.5 w-3.5 text-gold-champagne" />
            <span className="hidden sm:inline">Copilot</span>
          </button>

          <button
            type="button"
            onClick={onTriggerEmergencyLock}
            title="Emergency lock and stop active operations"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-rose-500/15 text-rose-200 border border-rose-500/35 hover:bg-rose-500/25 cursor-pointer whitespace-nowrap"
          >
            <AlertOctagon className="h-3.5 w-3.5 text-rose-400" />
            <span className="hidden sm:inline">Stop</span>
          </button>
        </div>
      </div>

      <div className="sm:hidden px-3 pb-2 flex items-center justify-between gap-2 text-[11px]">
        <button
          type="button"
          onClick={onOpenConnectionModal}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 bg-[#1B2326] text-ivory-warm/85 border border-ivory-warm/[0.09] cursor-pointer"
        >
          {isConnected ? (
            <Wifi className="h-3 w-3 text-emerald-300" />
          ) : (
            <WifiOff className="h-3 w-3 text-gold-champagne" />
          )}
          <span>{isConnected ? 'Host live' : 'Gateway'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenAuthModal}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 bg-[#1B2326] text-ivory-warm/85 border border-ivory-warm/[0.09] cursor-pointer"
        >
          {authUnlocked ? (
            <Unlock className="h-3 w-3 text-emerald-300" />
          ) : (
            <Lock className="h-3 w-3 text-amber-300" />
          )}
          <span>{authProtected ? (authUnlocked ? 'Owner' : 'Locked') : 'Vault'}</span>
        </button>
      </div>
    </header>
  );
}
