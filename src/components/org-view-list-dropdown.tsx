import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../show/ui.jsx';

export type OrgViewOption = { id: string; name: string };

type Props = {
  open: boolean;
  anchor: HTMLElement | null;
  orgs: OrgViewOption[];
  selected: string[];
  onToggle: (id: string) => void;
  onClose: () => void;
};

export function OrgViewListDropdown({
  open,
  anchor,
  orgs,
  selected,
  onToggle,
  onClose,
}: Props){
  const menuId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef(anchor);
  const onCloseRef = useRef(onClose);
  anchorRef.current = anchor;
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if(!open || !anchor) return;
    const panel = panelRef.current;
    if(!panel) return;
    const r = anchor.getBoundingClientRect();
    const width = 220;
    let left = r.right + 8;
    if(left + width > window.innerWidth - 12) left = Math.max(12, r.left - width - 8);
    let top = r.top;
    const maxH = 260;
    if(top + maxH > window.innerHeight - 12) top = Math.max(12, window.innerHeight - 12 - maxH);
    panel.style.top = `${top}px`;
    panel.style.left = `${left}px`;
  }, [open, anchor, orgs.length]);

  useEffect(() => {
    if(!open) return;
    const onKey = (e: KeyboardEvent) => { if(e.key === 'Escape') onCloseRef.current(); };
    const onPointer = (e: PointerEvent) => {
      if(e.button !== 0) return;
      const t = e.target as Node;
      if(anchorRef.current?.contains(t)) return;
      if(panelRef.current?.contains(t)) return;
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, [open]);

  if(!open || typeof document === 'undefined') return null;

  return createPortal(
    <div ref={panelRef} id={menuId} className="org-view-menu" role="menu" aria-label="Organisations">
      {orgs.map((org) => {
        const on = selected.includes(org.id);
        const onlyOne = on && selected.length === 1;
        return (
          <button
            key={org.id}
            type="button"
            role="menuitemcheckbox"
            aria-checked={on}
            disabled={onlyOne}
            className={`org-view-menu-item${on ? ' is-on' : ''}`}
            onClick={() => onToggle(org.id)}
          >
            <span className="org-view-menu-label">{org.name}</span>
            <span className="org-view-menu-mark" aria-hidden>{on ? <Icon name="check" size={14} /> : null}</span>
          </button>
        );
      })}
    </div>,
    document.body,
  );
}