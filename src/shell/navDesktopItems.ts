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
  const out: SidebarNavItem[] = [];
  for(const t of tabs){
    if(t.id === 'trips') continue;
    if(t.id === 'shows'){
      out.push({
        id: 'shows',
        label: t.label,
        icon: t.icon || 'music',
        children: [
          { id: 'shows', label: 'All shows' },
          { id: 'trips', label: 'Tours' },
        ],
      });
      continue;
    }
    out.push({ id: t.id, label: t.label, icon: t.icon });
  }
  return out;
}

export const SIDEBAR_FOOTER: SidebarNavItem[] = [
  { id: 'settings', label: 'Settings', icon: 'settings' },
];