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
import { useMemo, useState, type ComponentType } from 'react';
import type { ScreenId } from '../types/ayat.ts';

export interface NavItem {
  id: ScreenId;
  label: string;
  shortLabel: string;
  group: string;
  icon: ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'command-center', label: 'Companion Home', shortLabel: 'Home', group: 'Companion', icon: LayoutDashboard },
  { id: 'conversation', label: 'Conversation', shortLabel: 'Chat', group: 'Companion', icon: MessageSquare },
  { id: 'voice-lab', label: 'Voice Laboratory', shortLabel: 'Voice Lab', group: 'Companion', icon: Mic },
  { id: 'companion-avatar', label: 'Companion & Avatar', shortLabel: 'Companion', group: 'Companion', icon: Sparkles },

  { id: 'provider-hub', label: 'Models & Providers', shortLabel: 'Models', group: 'Intelligence', icon: Cpu },
  { id: 'credentials', label: 'API & Credentials', shortLabel: 'Credentials', group: 'Intelligence', icon: KeyRound },
  { id: 'memory-center', label: 'Memory Center', shortLabel: 'Memory', group: 'Intelligence', icon: Database },
  { id: 'phase-tracker', label: 'Capability Map', shortLabel: 'Capabilities', group: 'Intelligence', icon: ListChecks },

  { id: 'tools-mcp', label: 'Tools, Skills & MCP', shortLabel: 'Tools & MCP', group: 'Capabilities', icon: Wrench },
  { id: 'integrations', label: 'Integration Center', shortLabel: 'Integrations', group: 'Capabilities', icon: Globe },
  { id: 'research-center', label: 'Research Center', shortLabel: 'Research', group: 'Capabilities', icon: Search },
  { id: 'developer-workforce', label: 'Engineering Center', shortLabel: 'Engineering', group: 'Capabilities', icon: Bot },

  { id: 'task-center', label: 'Task Center', shortLabel: 'Tasks', group: 'Work', icon: Activity },
  { id: 'notifications-scheduler', label: 'Schedules & Alerts', shortLabel: 'Schedules', group: 'Work', icon: Bell },
  { id: 'desktop-control', label: 'Desktop Control', shortLabel: 'Desktop', group: 'Work', icon: Monitor },
  { id: 'browser-automation', label: 'Browser Automation', shortLabel: 'Browser', group: 'Work', icon: Compass },
  { id: 'multi-display', label: 'Multi-Display', shortLabel: 'Displays', group: 'Work', icon: Layers },
  { id: 'media-display', label: 'Media & Cinema', shortLabel: 'Media', group: 'Work', icon: Tv },

  { id: 'permissions-security', label: 'Permissions & Security', shortLabel: 'Security', group: 'Trust', icon: ShieldCheck },
  { id: 'audit-logs', label: 'Audit & Event Logs', shortLabel: 'Audit Logs', group: 'Trust', icon: FileText },
  { id: 'phone-devices', label: 'Phone & Devices', shortLabel: 'Devices', group: 'Trust', icon: Smartphone },
  { id: 'appearance', label: 'Appearance Studio', shortLabel: 'Appearance', group: 'Trust', icon: Palette },
  { id: 'hardware-system', label: 'Hardware & System', shortLabel: 'Hardware', group: 'Trust', icon: Radio },

  { id: 'backup-recovery', label: 'Backup & Recovery', shortLabel: 'Backups', group: 'Operations', icon: HardDriveDownload },
  { id: 'updates-reliability', label: 'Updates & Reliability', shortLabel: 'Updates', group: 'Operations', icon: RefreshCw },
  { id: 'daily-intelligence', label: 'Daily Intelligence', shortLabel: 'Daily Intel', group: 'Operations', icon: Sparkles },

  { id: 'application-factory', label: 'Application Factory', shortLabel: 'App Factory', group: 'Factory', icon: Factory },
  { id: 'capability-foundry', label: 'Capability Foundry', shortLabel: 'Foundry', group: 'Factory', icon: Boxes },
  { id: 'app-library', label: 'App Library', shortLabel: 'Apps', group: 'Factory', icon: Layers },
  { id: 'build-workspace', label: 'Build Workspace', shortLabel: 'Builds', group: 'Factory', icon: FlaskConical },
  { id: 'mission-recorder', label: 'Mission Recorder', shortLabel: 'Missions', group: 'Factory', icon: ScrollText },
  { id: 'verification-centre', label: 'Verification Centre', shortLabel: 'Verify', group: 'Factory', icon: ShieldCheck },
  { id: 'recovery-centre', label: 'Recovery Centre', shortLabel: 'Recovery', group: 'Factory', icon: Undo2 },
];

const NAV_GROUPS = ['Companion', 'Intelligence', 'Capabilities', 'Work', 'Trust', 'Operations', 'Factory'];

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
  const [query, setQuery] = useState('');

  const filteredIds = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return new Set(
      NAV_ITEMS.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.shortLabel.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q),
      ).map((item) => item.id),
    );
  }, [query]);

  const renderNavList = (isCollapsed: boolean) => (
    <nav aria-label="AYAT Studio Navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
      {NAV_GROUPS.map((group) => {
        const items = NAV_ITEMS.filter((i) => i.group === group && (!filteredIds || filteredIds.has(i.id)));
        if (items.length === 0) return null;
        return (
          <div key={group}>
            {!isCollapsed && (
              <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#7E8B97]">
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
                    aria-current={active ? 'page' : undefined}
                    className={`w-full min-h-10 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-[background-color,color,box-shadow] duration-150 ease-out cursor-pointer ${
                      active
                        ? 'bg-emerald-deep/62 text-ivory-warm shadow-[inset_2px_0_0_#C5A46D]'
                        : 'text-[#9AA5B1] hover:bg-ivory-warm/[0.045] hover:text-ivory-warm'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-gold-champagne' : 'text-[#7E8B97]'}`}
                    />
                    {!isCollapsed && (
                      <span className="truncate flex-1 text-start">{item.label}</span>
                    )}
                    {!isCollapsed &&
                      item.id === 'permissions-security' &&
                      pendingApprovalCount > 0 && (
                        <span className="font-mono text-[11px] text-gold-champagne tabular-nums">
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
      {filteredIds && filteredIds.size === 0 && (
        <p className="px-2.5 text-xs text-[#7E8B97]">No matching screen.</p>
      )}
    </nav>
  );

  const searchField = (
    <label className="relative block px-2.5 pt-3">
      <span className="sr-only">Find a screen</span>
      <Search className="pointer-events-none absolute start-5 top-[1.35rem] h-3.5 w-3.5 text-[#7E8B97]" />
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Find a screen"
        className="w-full rounded-lg border border-ivory-warm/[0.08] bg-obsidian py-2 ps-8 pe-2.5 text-xs text-ivory-warm placeholder:text-[#7E8B97] outline-none focus:border-gold-champagne/55"
      />
    </label>
  );

  return (
    <>
      <aside
        className={`hidden lg:flex flex-col shrink-0 h-screen sticky top-0 bg-[#101618]/92 border-e border-ivory-warm/[0.08] transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[4.25rem]' : 'w-[15.5rem]'
        }`}
      >
        <div className="h-14 flex items-center justify-between px-3 border-b border-ivory-warm/[0.08]">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-emerald-deep border border-gold-champagne/45 flex items-center justify-center text-ivory-warm font-editorial font-semibold text-[15px] shrink-0">
                A
              </div>
              <div className="min-w-0">
                <div className="text-[17px] font-editorial font-semibold text-ivory-warm leading-none truncate">
                  AYAT
                </div>
                <div className="mt-1 text-[11px] text-gold-champagne leading-none truncate">
                  Companion console
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-2 rounded-md text-[#9AA5B1] hover:text-ivory-warm hover:bg-ivory-warm/[0.06] cursor-pointer mx-auto lg:mx-0"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {!collapsed && searchField}
        {renderNavList(collapsed)}

        {!collapsed && (
          <div className="p-3 border-t border-ivory-warm/[0.08] text-[11px] text-[#9AA5B1] flex items-center justify-between">
            <span className="truncate">Python runtime</span>
            <kbd className="rounded bg-[#1B2326] border border-ivory-warm/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-gold-champagne">
              Ctrl K
            </kbd>
          </div>
        )}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[86vw] flex flex-col bg-[#101618] border-e border-gold-champagne/25 h-full">
            <div className="h-14 flex items-center justify-between px-4 border-b border-ivory-warm/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-emerald-deep border border-gold-champagne/45 flex items-center justify-center text-ivory-warm font-editorial font-semibold text-[15px]">
                  A
                </div>
                <span className="text-[17px] font-editorial font-semibold text-ivory-warm">
                  AYAT
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-2 rounded-md text-[#9AA5B1] hover:text-ivory-warm"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {searchField}
            {renderNavList(false)}
          </aside>
        </div>
      )}
    </>
  );
}
