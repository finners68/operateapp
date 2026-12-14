import type { KeyboardEvent } from 'react';

/**
 * Props that make a clickable <div> behave like a button for keyboard and
 * screen-reader users: it can be tabbed to, and Enter or Space activates it.
 * Keys pressed inside a nested control (an input, a button) are left alone.
 */
export const clickableProps = {
  role: 'button' as const,
  tabIndex: 0,
  onKeyDown(ev: KeyboardEvent<HTMLElement>){
    if(ev.target !== ev.currentTarget) return;
    if(ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    (ev.currentTarget as HTMLElement).click();
  },
};
