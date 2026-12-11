import test from 'node:test';
import assert from 'node:assert/strict';
import { animateContentChange, CONTENT_MOTION } from '../src/app/motion.ts';

function surface(reduced = false){
  const listeners = new Set();
  const preference = {
    matches: reduced,
    addEventListener: (_event, listener) => listeners.add(listener),
    removeEventListener: (_event, listener) => listeners.delete(listener),
  };
  const animations = [];
  const element = {
    ownerDocument: { defaultView: { matchMedia: () => preference } },
    animate(frames, options){
      const animation = { frames, options, cancelled: false, cancel(){ this.cancelled = true; } };
      animations.push(animation);
      return animation;
    },
  };
  return { element, animations, listeners, preference };
}

test('content is animated immediately, using only opacity and transform', () => {
  const { element, animations, listeners } = surface();
  const stop = animateContentChange(element);
  assert.equal(animations.length, 1);
  assert.equal(animations[0].options.duration, 160);
  assert.equal(animations[0].options.delay, undefined);
  assert.equal(animations[0].options.fill, undefined);
  assert.deepEqual(Object.keys(animations[0].frames[0]).sort(), ['opacity', 'transform']);
  stop();
  assert.equal(animations[0].cancelled, true);
  assert.equal(listeners.size, 0);
});

test('rapid navigation replaces an in-flight animation without accumulating listeners', () => {
  const { element, animations, listeners } = surface();
  const firstStop = animateContentChange(element);
  const secondStop = animateContentChange(element);
  assert.equal(animations[0].cancelled, true);
  assert.equal(animations[1].cancelled, false);
  assert.equal(listeners.size, 1);
  // A late cleanup from the old page must not remove the new animation.
  firstStop();
  assert.equal(listeners.size, 1);
  secondStop();
  assert.equal(listeners.size, 0);
});

test('completed animations release their preference listener', () => {
  const { element, animations, listeners } = surface();
  animateContentChange(element);
  animations[0].onfinish();
  assert.equal(listeners.size, 0);
  animateContentChange(element);
  assert.equal(animations[0].cancelled, false);
  animations[1].oncancel();
  assert.equal(listeners.size, 0);
});

test('reduced motion skips entry and cancels an animation if enabled mid-transition', () => {
  const reduced = surface(true);
  animateContentChange(reduced.element)();
  assert.equal(reduced.animations.length, 0);
  const { element, animations, listeners } = surface();
  animateContentChange(element);
  for(const listener of listeners) listener({ matches: true });
  assert.equal(animations[0].cancelled, true);
  assert.equal(listeners.size, 0);
});

test('missing content or unavailable animation APIs do not block navigation', () => {
  assert.doesNotThrow(() => animateContentChange(null)());
  const { element, listeners } = surface();
  delete element.animate;
  assert.doesNotThrow(() => animateContentChange(element)());
  assert.equal(listeners.size, 0);
  assert.ok(CONTENT_MOTION.duration <= 180);
});
