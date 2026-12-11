import {
  Activity,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Database,
  FileText,
  Globe,
  HardDriveDownload,
  KeyRound,
  LayoutDashboard,
  Layers,
  ListChecks,
  MessageSquare,
  Mic,
  Monitor,
  Palette,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tv,
  Wrench,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { ScreenId } from '../types/ayat.ts';

export interface NavItem {
  id: ScreenId;
  label: string;
  shortLabel: string;
  group: string;
  icon: ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  // Core (4)
  { id: 'command-center', label: 'Command Center', shortLabel: 'Command', group: 'Core', icon: LayoutDashboard },
  { id: 'conversation', label: 'Conversation', shortLabel: 'Chat', group: 'Core', icon: MessageSquare },
  { id: 'voice-lab', label: 'Voice Laboratory', shortLabel: 'Voice Lab', group: 'Core', icon: Mic },
  { id: 'phase-tracker', label: '92-Phase Tracker', shortLabel: '92 Phases', group: 'Core', icon: ListChecks },

  // Models & Capabilities (3)
  { id: 'provider-hub', label: 'Provider Hub', shortLabel: 'Providers', group: 'Models & APIs', icon: Cpu },
  { id: 'credentials', label: 'API & Credentials', shortLabel: 'Credentials', group: 'Models & APIs', icon: KeyRound },
  { id: 'tools-mcp', label: 'Tools, Skills & MCP', shortLabel: 'Tools & MCP', group: 'Models & APIs', icon: Wrench },

  // Execution & Workspace (7)
  { id: 'task-center', label: 'Task Center', shortLabel: 'Tasks', group: 'Workspace', icon: Activity },
  { id: 'research-center', label: 'Research Center', shortLabel: 'Research', group: 'Workspace', icon: Search },
  { id: 'desktop-control', label: 'Desktop Control', shortLabel: 'Desktop', group: 'Workspace', icon: Monitor },
  { id: 'browser-automation', label: 'Browser Automation', shortLabel: 'Browser', group: 'Workspace', icon: Compass },
  { id: 'notifications-scheduler', label: 'Schedules & Alerts', shortLabel: 'Schedules', group: 'Workspace', icon: Bell },
  { id: 'multi-display', label: 'Multi-Display', shortLabel: 'Displays', group: 'Workspace', icon: Layers },
  { id: 'media-display', label: 'Media & Cinema', shortLabel: 'Media', group: 'Workspace', icon: Tv },

  // Companion & Hardware (3)
  { id: 'companion-avatar', label: 'Companion & Avatar', shortLabel: 'Companion', group: 'Experience', icon: Sparkles },
  { id: 'appearance', label: 'Appearance Studio', shortLabel: 'Appearance', group: 'Experience', icon: Palette },
  { id: 'hardware-system', label: 'Hardware & System', shortLabel: 'Hardware', group: 'Experience', icon: Radio },

  // Connectors & Trust (5)
  { id: 'integrations', label: 'Integration Center', shortLabel: 'Integrations', group: 'Trust & Data', icon: Globe },
  { id: 'phone-devices', label: 'Phone & Devices', shortLabel: 'Devices', group: 'Trust & Data', icon: Smartphone },
  { id: 'memory-center', label: 'Memory Center', shortLabel: 'Memory', group: 'Trust & Data', icon: Database },
  { id: 'permissions-security', label: 'Permissions & Security', shortLabel: 'Security', group: 'Trust & Data', icon: ShieldCheck },
  { id: 'audit-logs', label: 'Audit & Event Logs', shortLabel: 'Audit Logs', group: 'Trust & Data', icon: FileText },

  // Operations & Dev (4)
  { id: 'backup-recovery', label: 'Backup & Recovery', shortLabel: 'Backups', group: 'Operations', icon: HardDriveDownload },
  { id: 'updates-reliability', label: 'Updates & Reliability', shortLabel: 'Updates', group: 'Operations', icon: RefreshCw },
  { id: 'daily-intelligence', label: 'Daily Intelligence', shortLabel: 'Daily Intel', group: 'Operations', icon: Sparkles },
  { id: 'developer-workforce', label: 'Developer Workforce', shortLabel: 'Workforce', group: 'Operations', icon: Bot },
];

const NAV_GROUPS = ['Core', 'Models & APIs', 'Workspace', 'Experience', 'Trust & Data', 'Operations'];

interface SidebarProps {
  activeScreen: ScreenId;
  onSelect: (id: ScreenId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  pendingApprovalCount: number;
}

export function Sidebar({
  activeScreen,
  onSelect,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  pendingApprovalCount,
}: SidebarProps) {
  const renderNavList = (isCollapsed: boolean) => (
    <nav aria-label="AYAT Studio Navigation" className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
      {NAV_GROUPS.map((group) => {
        const items = NAV_ITEMS.filter((i) => i.group === group);
        return (
          <div key={group}>
            {!isCollapsed && (
              <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                {group}
              </div>
            )}
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item.id);
                      onCloseMobile();
                    }}
                    title={isCollapsed ? item.label : undefined}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/12 text-cyan-200 ring-1 ring-inset ring-cyan-400/25'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-500'}`} />
                    {!isCollapsed && (
                      <span className="truncate flex-1 text-start">{item.label}</span>
                    )}
                    {!isCollapsed &&
                      item.id === 'permissions-security' &&
                      pendingApprovalCount > 0 && (
                        <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/20 text-amber-300 tabular-nums">
                          {pendingApprovalCount}
                        </span>
                      )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 h-screen sticky top-0 bg-[#0E1117] border-e border-white/[0.08] transition-[width] duration-200 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="h-14 flex items-center justify-between px-3 border-b border-white/[0.08]">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 flex items-center justify-center text-[#090B10] font-bold text-xs shrink-0">
                AY
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-100 leading-tight truncate">
                  AYAT Studio
                </div>
                <div className="text-[11px] text-slate-500 leading-tight truncate">
                  Control Console
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] cursor-pointer mx-auto lg:mx-0"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavList(collapsed)}

        {!collapsed && (
          <div className="p-3 border-t border-white/[0.08] text-[11px] text-slate-500 flex items-center justify-between">
            <span>Single-Authority UI</span>
            <kbd className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              Ctrl K
            </kbd>
          </div>
        )}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-68 max-w-[82vw] flex flex-col bg-[#0E1117] border-e border-white/[0.1] h-full">
            <div className="h-14 flex items-center justify-between px-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 flex items-center justify-center text-[#090B10] font-bold text-xs">
                  AY
                </div>
                <span className="text-sm font-semibold text-slate-100">AYAT Studio</span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderNavList(false)}
          </aside>
        </div>
      )}
    </>
  );
}
