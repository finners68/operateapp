import { useLayoutEffect, useRef } from 'react';
import { animateContentChange } from './motion.js';

/** Only a changed selection animates. Initial entry belongs to the page transition. */
export function useContentTransition<T extends HTMLElement = HTMLDivElement>(selection: unknown){
  const ref = useRef<T>(null);
  const previous = useRef(selection);
  useLayoutEffect(() => {
    if(Object.is(previous.current, selection)) return;
    previous.current = selection;
    return animateContentChange(ref.current);
  }, [selection]);
  return ref;
}
