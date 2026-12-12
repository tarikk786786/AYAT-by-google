import {
  Activity,
  Bell,
  Bot,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Database,
  Factory,
  FileText,
  FlaskConical,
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
  ScrollText,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tv,
  Undo2,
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
  { id: 'developer-workforce', label: 'Engineering Center', shortLabel: 'Engineering', group: 'Operations', icon: Bot },

  // Factory & Verification (7)
  { id: 'application-factory', label: 'Application Factory', shortLabel: 'App Factory', group: 'Factory', icon: Factory },
  { id: 'capability-foundry', label: 'Capability Foundry', shortLabel: 'Foundry', group: 'Factory', icon: Boxes },
  { id: 'app-library', label: 'App Library', shortLabel: 'Apps', group: 'Factory', icon: Layers },
  { id: 'build-workspace', label: 'Build Workspace', shortLabel: 'Builds', group: 'Factory', icon: FlaskConical },
  { id: 'mission-recorder', label: 'Mission Recorder', shortLabel: 'Missions', group: 'Factory', icon: ScrollText },
  { id: 'verification-centre', label: 'Verification Centre', shortLabel: 'Verify', group: 'Factory', icon: ShieldCheck },
  { id: 'recovery-centre', label: 'Recovery Centre', shortLabel: 'Recovery', group: 'Factory', icon: Undo2 },
];

const NAV_GROUPS = ['Core', 'Models & APIs', 'Workspace', 'Experience', 'Trust & Data', 'Operations', 'Factory'];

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
              <div className="px-2.5 pb-1.5 text-[10px] font-mono uppercase tracking-[0.14em] text-[#7E8B97]">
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
                        ? 'bg-[#103B36]/55 text-[#F7F2E7] ring-1 ring-inset ring-[#C5A46D]/40'
                        : 'text-[#9AA5B1] hover:bg-[#F7F2E7]/[0.04] hover:text-[#F7F2E7]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-[#C5A46D]' : 'text-[#7E8B97]'}`}
                    />
                    {!isCollapsed && (
                      <span className="truncate flex-1 text-start">{item.label}</span>
                    )}
                    {!isCollapsed &&
                      item.id === 'permissions-security' &&
                      pendingApprovalCount > 0 && (
                        <span className="font-mono text-[11px] text-[#C5A46D] tabular-nums">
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
        className={`hidden lg:flex flex-col shrink-0 h-screen sticky top-0 bg-[#101518] border-e border-[#F7F2E7]/[0.08] transition-[width] duration-200 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="h-14 flex items-center justify-between px-3 border-b border-[#F7F2E7]/[0.08]">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-7 w-7 rounded-lg bg-[#103B36] border border-[#C5A46D]/50 flex items-center justify-center text-[#F7F2E7] font-editorial font-bold text-sm shrink-0">
                A
              </div>
              <div className="min-w-0">
                <div className="text-base font-editorial font-semibold text-[#F7F2E7] leading-tight truncate tracking-wide">
                  AYAT
                </div>
                <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#C5A46D] leading-tight truncate">
                  Companion Console
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-md text-[#9AA5B1] hover:text-[#F7F2E7] hover:bg-[#F7F2E7]/[0.06] cursor-pointer mx-auto lg:mx-0"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavList(collapsed)}

        {!collapsed && (
          <div className="p-3 border-t border-[#F7F2E7]/[0.08] text-[11px] text-[#9AA5B1] flex items-center justify-between">
            <span className="truncate font-mono text-[10px]">Python Runtime</span>
            <kbd className="rounded bg-[#1B2326] border border-[#F7F2E7]/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-[#C5A46D]">
              Ctrl K
            </kbd>
          </div>
        )}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-68 max-w-[82vw] flex flex-col bg-[#101518] border-e border-[#C5A46D]/25 h-full">
            <div className="h-14 flex items-center justify-between px-4 border-b border-[#F7F2E7]/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="h-7 w-7 rounded-lg bg-[#103B36] border border-[#C5A46D]/50 flex items-center justify-center text-[#F7F2E7] font-editorial font-bold text-sm">
                  A
                </div>
                <span className="text-base font-editorial font-semibold text-[#F7F2E7] tracking-wide">
                  AYAT
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-md text-[#9AA5B1] hover:text-[#F7F2E7]"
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
