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
  realtimeTransport: 'ws_connected' | 'sse_connected' | 'reconnecting' | 'disconnected';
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
        : realtimeTransport === 'sse_connected' ? 'Event stream' : 'Disconnected';

  const authProtected = Boolean(authStatus?.protectionActive);
  const authUnlocked = !authProtected || Boolean(authStatus?.authenticated);

  return (
    <header className="sticky top-0 z-40 shrink-0 bg-[#0A0D0F]/90 backdrop-blur-md border-b border-ivory-warm/[0.06] shadow-[0_8px_32px_rgba(0,0,0,0.5)]">
      <div className="h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="lg:hidden p-2.5 rounded-xl text-ivory-warm/90 hover:bg-ivory-warm/[0.10] cursor-pointer shrink-0 transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <h1 className="text-[1.25rem] sm:text-[1.4rem] font-editorial font-bold text-ivory-warm truncate leading-tight">
              {current?.label ?? 'AYAT Console'}
            </h1>
            <div className="hidden sm:flex items-center gap-3 text-[11px] text-[#7E8B97]">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full" />
                <span>{modeLabel}</span>
              </span>
              <span className="text-gold-champagne">·</span>
              <span
                className={`flex items-center gap-1 ${
                  realtimeTransport === 'ws_connected' ? 'text-emerald-300' : 'text-gold-champagne'
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full" />
                {transportLabel}
              </span>
              <span className="text-gold-champagne">·</span>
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

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onCycleUiDirection}
            title="Cycle layout direction"
            aria-label={`Layout direction: ${uiDirection}`}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-[11px] text-ivory-warm/90 bg-[#141D20] border border-ivory-warm/[0.10] hover:border-gold-champagne/40 cursor-pointer whitespace-nowrap shadow-lg transition-all duration-200"
          >
            <Languages className="h-3.5 w-3.5 text-gold-champagne" />
            <span className="uppercase font-mono">{uiDirection}</span>
          </button>

          <button
            type="button"
            onClick={onOpenConnectionModal}
            className={`hidden sm:inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap border shadow-lg transition-all duration-200 ${
              isConnected
                ? 'bg-emerald-deep/20 text-emerald-300 border-emerald-400/20 hover:bg-emerald-deep/30'
                : 'bg-[#141D20] text-ivory-warm/85 border-ivory-warm/[0.10] hover:border-gold-champagne/40'
            }`}
          >
            <span className="relative h-3 w-3">
              <span className={`absolute inset-0 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500/40'}`} />
              <span className={`relative flex h-full w-full items-center justify-center ${isConnected ? 'text-emerald-300' : 'text-gold-champagne'}`}>
                {isConnected ? (
                  <Wifi className="h-3 w-3" />
                ) : (
                  <WifiOff className="h-3 w-3" />
                )}
              </span>
            </span>
            <span>{isConnected ? 'Host live' : 'Connect host'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAuthModal}
            title="Owner security session"
            aria-label="Owner security session"
            className={`hidden md:inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap border shadow-lg transition-all duration-200 ${
              authProtected && !authUnlocked
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/20'
                : 'bg-[#141D20] text-ivory-warm/85 border-ivory-warm/[0.10] hover:border-gold-champagne/40'
            }`}
          >
            <span className="relative h-3 w-3">
              <span className={`absolute inset-0 rounded-full ${authUnlocked ? 'bg-emerald-400' : 'bg-amber-500'}`} />
              <span className={`relative flex h-full w-full items-center justify-center ${authUnlocked ? 'text-emerald-300' : 'text-amber-300'}`}>
                {authUnlocked ? (
                  <Unlock className="h-3 w-3" />
                ) : (
                  <Lock className="h-3 w-3" />
                )}
              </span>
            </span>
            <span>{authProtected ? (authUnlocked ? 'Owner' : 'Locked') : 'Vault'}</span>
          </button>

          {pendingApprovalCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('permissions-security')}
              className="hidden md:inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium bg-amber-500/20 text-amber-200 border border-amber-400/20 hover:bg-amber-500/30 cursor-pointer whitespace-nowrap shadow-lg transition-all duration-200"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
              <span className="tabular-nums">{pendingApprovalCount} waiting</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Open command palette"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-xs text-ivory-warm/90 bg-[#141D20] border border-ivory-warm/[0.10] hover:border-gold-champagne/40 cursor-pointer whitespace-nowrap shadow-lg transition-all duration-200"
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
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap border shadow-lg transition-all duration-200 ${
              copilotOpen
                ? 'bg-emerald-deep text-ivory-warm border-gold-champagne/50 shadow-[0_0_15px_rgba(197,164,109,0.35)]'
                : 'bg-[#141D20] text-ivory-warm border-ivory-warm/[0.10] hover:border-gold-champagne/40'
            }`}
          >
            <PanelRightOpen className="h-3.5 w-3.5 text-gold-champagne" />
            <span className="hidden sm:inline">Copilot</span>
          </button>

          <button
            type="button"
            onClick={onTriggerEmergencyLock}
            title="Emergency lock and stop active operations"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium bg-rose-500/20 text-rose-200 border border-rose-500/25 hover:bg-rose-500/30 cursor-pointer whitespace-nowrap shadow-[0_0_15px_rgba(244,63,94,0.25)] transition-all duration-200"
          >
            <AlertOctagon className="h-3.5 w-3.5 text-rose-400" />
            <span className="hidden sm:inline">Stop</span>
          </button>
        </div>
      </div>

      <div className="sm:hidden px-4 pb-2 flex items-center justify-between gap-3 text-[11px]">
        <button
          type="button"
          onClick={onOpenConnectionModal}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl px-2.5 py-1.5 bg-[#141D20] text-ivory-warm/85 border border-ivory-warm/[0.09] cursor-pointer shadow-lg transition-colors"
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
          className="inline-flex min-h-10 items-center gap-2 rounded-xl px-2.5 py-1.5 bg-[#141D20] text-ivory-warm/85 border border-ivory-warm/[0.09] cursor-pointer shadow-lg transition-colors"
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
