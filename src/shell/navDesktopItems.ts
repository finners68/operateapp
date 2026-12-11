/** Desktop sidebar tree (flat tabs + optional children). Mobile still uses bottom TABS. */
export type SidebarNavItem = {
  id: string;
  label: string;
  icon?: string;
  badge?: string | number;
  badgeTone?: 'alert' | 'quiet';
  meta?: string;
  children?: SidebarNavItem[];
};

type TabRow = { id: string; label: string; icon?: string; hint?: string };

export function buildDesktopSidebarItems(tabs: TabRow[]): SidebarNavItem[] {
  /* Flat for now. Nested children (under Shows, Tours, etc.) come later. */
  return tabs.map((t) => ({
    id: t.id,
    label: t.label,
    icon: t.icon,
  }));
}

export const SIDEBAR_FOOTER: SidebarNavItem[] = [
  { id: 'search', label: 'Search', icon: 'search' },
  { id: 'orgView', label: 'View', icon: 'users' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];