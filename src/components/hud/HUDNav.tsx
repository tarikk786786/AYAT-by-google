import { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  Bot,
  Cpu,
  Database,
  GitBranch,
  LayoutDashboard,
  Mic,
  MessageSquare,
  Monitor,
  Palette,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { ScreenId } from '../../types/ayat.ts';

interface HUDNavProps {
  activeScreen: ScreenId;
  onSelect: (id: ScreenId) => void;
  pendingApprovalCount: number;
  onEmergencyStop?: () => void;
}

const NAV_ITEMS: { id: ScreenId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'command-center', label: 'Command Center', icon: LayoutDashboard },
  { id: 'conversation', label: 'Conversation', icon: MessageSquare },
  { id: 'voice-lab', label: 'Voice Center', icon: Mic },
  { id: 'agents-observability', label: 'AI Agents (7)', icon: Bot },
  { id: 'desktop-control', label: 'Live Workspace', icon: Monitor },
  { id: 'hardware-system', label: 'System Monitor', icon: Radio },
  { id: 'memory-center', label: 'Memory Center', icon: Database },
  { id: 'provider-hub', label: 'AI Brain & Models', icon: Cpu },
  { id: 'tools-mcp', label: 'Tools & MCP', icon: Wrench },
  { id: 'automation-workflows', label: 'Automation Center', icon: GitBranch },
  { id: 'research-center', label: 'Research Center', icon: Search },
  { id: 'permissions-security', label: 'Security & Perms', icon: ShieldCheck },
  { id: 'notifications-scheduler', label: 'Notifications', icon: Bell },
  { id: 'appearance', label: 'Settings & UI', icon: Palette },
  { id: 'companion-avatar', label: 'Companion State', icon: Sparkles },
  { id: 'phase-tracker', label: 'Capability Map', icon: Activity },
];

export function HUDNav({ activeScreen, onSelect, pendingApprovalCount, onEmergencyStop }: HUDNavProps) {
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 899px)').matches);

  return (
    <aside
      data-ayat-hud-nav={collapsed ? 'collapsed' : 'expanded'}
      className={`fixed inset-y-0 right-0 z-40 flex flex-col ${collapsed ? 'w-16' : 'w-80'} transition-all duration-300 bg-[#0a0d0f]/90 border-l border-ivory-warm/[0.06] backdrop-blur-xl`}
    >
      <div className="flex items-center justify-between h-14 px-3 border-b border-ivory-warm/[0.06]">
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-emerald-deep border border-gold-champagne/40 flex items-center justify-center text-ivory-warm font-editorial font-bold text-[16px] shadow-[0_0_15px_rgba(16,59,54,0.3)]">
              A
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-editorial font-bold text-ivory-warm leading-none truncate">AYAT</div>
              <div className="mt-0.5 text-[10px] text-gold-champagne/80 tracking-wider truncate">Made by Tarik</div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          className="p-2 rounded-xl text-[#9aa5b1] hover:text-ivory-warm hover:bg-ivory-warm/[0.08] transition-colors"
        >
          {collapsed ? <ArrowLeft className="h-4 w-4" /> : <X className="h-4 w-4" />}
        </button>
      </div>

      {collapsed ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="h-10 w-10 rounded-full bg-emerald-deep/20 border border-gold-champagne/30 flex items-center justify-center text-gold-champagne hover:bg-emerald-deep/35 transition-colors"
            aria-label="Expand navigation"
          >
            <LayoutDashboard className="h-5 w-5" />
          </button>
          {onEmergencyStop && (
            <button
              type="button"
              onClick={onEmergencyStop}
              className="h-10 w-10 rounded-full bg-rose-500/20 border border-rose-500/50 flex items-center justify-center text-rose-300 hover:bg-rose-500/35 transition-colors"
              aria-label="Emergency Stop"
              title="Emergency Stop (interrupt speech & cancel operations)"
            >
              <ShieldAlert className="h-5 w-5" />
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-2 py-4">
            <div className="space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item.id);
                      if (window.matchMedia('(max-width: 899px)').matches) setCollapsed(true);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full min-h-10 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200 cursor-pointer ${
                      active
                        ? 'bg-emerald-deep/55 text-ivory-warm border border-gold-champagne/40 shadow-[0_0_15px_rgba(197,164,109,0.25)]'
                        : 'text-[#9aa5b1] hover:bg-ivory-warm/[0.05] hover:text-ivory-warm hover:border-ivory-warm/10 border-transparent'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 transition-colors duration-200 ${active ? 'text-gold-champagne' : 'text-[#7e8b97]'}`} />
                    <span className="truncate flex-1 text-start">{item.label}</span>
                  </button>
                );
              })}
            </div>
            {pendingApprovalCount > 0 && (
              <button
                type="button"
                onClick={() => onSelect('permissions-security')}
                className="mt-4 w-full min-h-10 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200 cursor-pointer bg-amber-500/20 text-amber-200 border border-amber-400/20 hover:bg-amber-500/30"
              >
                <ShieldCheck className="h-4 w-4 text-amber-300" />
                <span className="truncate flex-1 text-start">Approvals ({pendingApprovalCount})</span>
              </button>
            )}
          </div>
          <div className="p-3 border-t border-ivory-warm/[0.06] space-y-2">
            {onEmergencyStop && (
              <button
                type="button"
                onClick={onEmergencyStop}
                className="w-full min-h-9 flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold bg-rose-500/20 text-rose-200 border border-rose-500/40 hover:bg-rose-500/35 transition-colors cursor-pointer"
              >
                <ShieldAlert className="h-4 w-4 text-rose-300" />
                <span>Emergency Stop</span>
              </button>
            )}
            <div className="text-[10px] text-[#9aa5b1] font-mono uppercase tracking-wider text-center">
              AYAT · Made by Tarik
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
