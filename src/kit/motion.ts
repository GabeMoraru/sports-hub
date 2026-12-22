/* Motion primitives. Every one respects reduced motion (nothing moves; a fade of REDUCED_FADE_MS at most).
   Curves and durations are CSS tokens in src/styles/theme.css (--ease-*, --duration-*), the one place they are set.
   Every tap that changes the screen animates (test/taps.js): reach for these first. */
import {tick} from 'svelte';

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const tokenCache = new Map<string, string>();
function cssToken(name: string): string {
  let value = tokenCache.get(name);
  if (!value) {
    value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (!value) throw new Error('Missing CSS motion token ' + name + ' (src/styles/theme.css :root)');
    tokenCache.set(name, value);
  }
  return value;
}
const milliseconds = (name: string) => {
  const value = cssToken(name);
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000);
};

/** Easing curves, read lazily (the stylesheet may load after this module). */
export const EASE = {
  /** settles in: entrances, slides, most things */
  get out() {
    return cssToken('--ease-out');
  },
  /** speeds away: exits */
  get in() {
    return cssToken('--ease-in');
  },
  /** a little overshoot: pops, snaps, a drag springing back */
  get spring() {
    return cssToken('--ease-spring');
  },
  /** a screen sliding in or out (a push, a pop) */
  get screen() {
    return cssToken('--ease-screen');
  },
  /** a bottom sheet rising from the edge */
  get sheet() {
    return cssToken('--ease-sheet');
  },
};
/** Durations in milliseconds. */
export const DURATION = {
  get fast() {
    return milliseconds('--duration-fast');
  },
  get base() {
    return milliseconds('--duration-base');
  },
  get slow() {
    return milliseconds('--duration-slow');
  },
  get screen() {
    return milliseconds('--duration-screen');
  },
};
/** the opacity-only fade that stands in for movement under reduced motion */
export const REDUCED_FADE_MS = 150;

type Timing = number | KeyframeAnimationOptions;
const timingOf = (options: Timing): KeyframeAnimationOptions =>
  typeof options === 'number' ? {duration: options, easing: EASE.out} : {easing: EASE.out, ...options};

/** Plays a Web Animation, unless the user prefers reduced motion (then nothing: for decoration and emphasis). */
export function animate(element: Element | null | undefined, frames: Keyframe[], options: Timing = DURATION.base) {
  if (reducedMotion.matches || !element) return undefined;
  return element.animate(frames, timingOf(options));
}

/** Brings an element in; under reduced motion it only fades in, briefly (screens, sheets, new rows). */
export function arrive(element: Element | null | undefined, frames: Keyframe[], options: Timing = DURATION.base) {
  if (!element) return undefined;
  if (reducedMotion.matches)
    return element.animate([{opacity: 0.3}, {opacity: 1}], {duration: REDUCED_FADE_MS, easing: 'linear'});
  return element.animate(frames, timingOf(options));
}

/**
 * Runs `change` (synchronous DOM or state changes, flushed) and slides each of `elements` from where it was to where
 * it lands (FLIP), instead of jumping there. Use it when a change reflows things the tap did not touch directly.
 */
export async function glide(elements: () => Iterable<Element>, change: () => void, options: Timing = DURATION.base) {
  const before = new Map([...elements()].map((element) => [element, element.getBoundingClientRect()]));
  change();
  await tick();
  for (const element of elements()) {
    const from = before.get(element);
    if (!from) continue;
    const to = element.getBoundingClientRect(),
      dx = from.left - to.left,
      dy = from.top - to.top;
    if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1)
      animate(element, [{transform: `translate(${dx}px,${dy}px)`}, {transform: 'none'}], options);
  }
}

export type NavigationDirection = 'push' | 'pop' | 'fade';
let runningTransition: ViewTransition | undefined;
/**
 * Runs `update` (a change of screen) as a View Transition: the new screen slides in (push), the old one slides back
 * out (pop), or they cross-fade (fade); elements sharing a view-transition-name morph. Reduced motion: a plain cross
 * fade. CSS: kit/styles/kit.css html[data-navigation].
 */
export function viewTransition(direction: NavigationDirection, update: () => void): ViewTransition | undefined {
  if (!document.startViewTransition) {
    update();
    return undefined;
  }
  const root = document.documentElement;
  root.dataset.navigation = reducedMotion.matches ? 'fade' : direction;
  const transition = document.startViewTransition(async () => {
    update();
    await tick();
  });
  runningTransition = transition;
  // a skipped transition (a newer one started) rejects `ready`; the update still ran
  transition.ready.catch(() => {});
  void transition.finished.finally(() => {
    if (runningTransition === transition) delete root.dataset.navigation;
  });
  return transition;
}
/** true while a View Transition changes the screen */
export const viewTransitionRunning = () => 'navigation' in document.documentElement.dataset;
