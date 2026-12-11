/** Keep the matching --motion-content-* tokens in styles.css in sync. */
export const CONTENT_MOTION = {
  duration: 160,
  easing: 'cubic-bezier(.2,.8,.2,1)',
};

const active = new WeakMap<HTMLElement, () => void>();
const noop = () => {};

/** Animate already committed content; navigation never waits for an exit animation. */
export function animateContentChange(element: HTMLElement | null): () => void {
  if(!element) return noop;
  active.get(element)?.();
  const preference = element.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
  if(preference?.matches || typeof element.animate !== 'function') return noop;

  const animation = element.animate([
    { opacity: .65, transform: 'translateY(4px)' },
    { opacity: 1, transform: 'none' },
  ], CONTENT_MOTION);
  const release = () => {
    preference?.removeEventListener('change', onPreferenceChange);
    if(active.get(element) === stop) active.delete(element);
  };
  const stop = () => {
    animation.cancel();
    release();
  };
  const onPreferenceChange = (event: MediaQueryListEvent) => {
    if(event.matches) stop();
  };
  active.set(element, stop);
  preference?.addEventListener('change', onPreferenceChange);
  animation.onfinish = release;
  animation.oncancel = release;
  return stop;
}
