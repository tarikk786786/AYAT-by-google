import type { ScreenId } from '../../types/ayat.ts';
import { NAV_ITEMS } from '../Sidebar.tsx';

export interface DesktopLayout {
  startScreen: ScreenId;
  navigationSide: 'left' | 'right';
  showEngineStatus: boolean;
}

export const DEFAULT_DESKTOP_LAYOUT: DesktopLayout = {
  startScreen: 'command-center',
  navigationSide: 'right',
  showEngineStatus: true,
};

const KEY = 'ayat_desktop_layout_v1';

export function parseDesktopLayout(value: unknown): DesktopLayout {
  if (!value || typeof value !== 'object') return DEFAULT_DESKTOP_LAYOUT;
  const data = value as Record<string, unknown>;
  return {
    startScreen: NAV_ITEMS.find(({ id }) => id === data.startScreen)?.id ?? DEFAULT_DESKTOP_LAYOUT.startScreen,
    navigationSide: data.navigationSide === 'left' ? 'left' : 'right',
    showEngineStatus: data.showEngineStatus !== false,
  };
}

export function readDesktopLayout(): DesktopLayout {
  try {
    return parseDesktopLayout(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return DEFAULT_DESKTOP_LAYOUT;
  }
}

export function saveDesktopLayout(layout: DesktopLayout): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(layout));
  } catch {
    // Preferences still apply to the current window.
  }
}

export function resolveDesktopStartScreen(search: string, preferred: ScreenId): ScreenId {
  const mode = new URLSearchParams(search).get('ayatMode');
  if (mode === 'chat') return 'conversation';
  if (mode === 'talk') return 'command-center';
  return preferred;
}
