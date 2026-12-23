/* Interaction motion as Svelte transitions and attachments ({@attach ...}). Each one moves nothing under reduced
   motion (a short fade at most). Svelte transitions are local: one inside a block created with its parent needs
   `|global`. Something that disappears gets an exit transition, or what it leaves behind jumps. */
import {flip} from 'svelte/animate';
import {backOut, cubicIn, cubicOut} from 'svelte/easing';
import {fade, fly, scale, type TransitionConfig} from 'svelte/transition';
import {animate, DURATION, EASE, REDUCED_FADE_MS, reducedMotion} from './motion.ts';

const reducedFade = (node: Element) => fade(node, {duration: REDUCED_FADE_MS});

/** Transition: a chip, badge or bubble pops in with a little overshoot. */
export const popIn = (node: Element, {delay = 0} = {}): TransitionConfig =>
  reducedMotion.matches ? reducedFade(node) : scale(node, {start: 0.5, duration: 360, delay, easing: backOut});
/** Transition: the exit popIn pairs with, quick. */
export const popOut = (node: Element): TransitionConfig =>
  reducedMotion.matches ? reducedFade(node) : scale(node, {start: 0.6, duration: 180, easing: cubicIn});
/** Transition: a panel or row rises into place (as an exit it sinks away). */
export const rise = (node: Element, {y = 16, delay = 0, duration = 320} = {}): TransitionConfig =>
  reducedMotion.matches ? reducedFade(node) : fly(node, {y, duration, delay, easing: cubicOut});
/** Transition: a list row folds its height open (in) or closed (out), so the rows below slide instead of jumping. */
export const fold = (node: Element, {duration = 260} = {}): TransitionConfig => {
  if (reducedMotion.matches) return reducedFade(node);
  const height = (node as HTMLElement).offsetHeight;
  return {
    duration,
    easing: cubicOut,
    css: (t) => `height:${t * height}px;opacity:${t};transform:scale(${0.96 + t * 0.04});overflow:clip`,
  };
};

const lastPulsedValue = new WeakMap<Element, unknown>();
/** Attachment: the element ticks when `value` changes (a count, a score, a toggled state), not when it first shows. */
export const pulse = (value: unknown) => (element: HTMLElement) => {
  if (lastPulsedValue.has(element) && lastPulsedValue.get(element) !== value)
    animate(
      element,
      [
        {opacity: 0.5, transform: 'scale(.85)'},
        {opacity: 1, transform: 'scale(1.1)', offset: 0.6},
        {opacity: 1, transform: 'none'},
      ],
      {duration: 380, easing: EASE.out},
    );
  lastPulsedValue.set(element, value);
};

/** Attachment: the first rows of a list rise in one after another when the list shows. */
export const reveal = (list: HTMLElement) => {
  if (reducedMotion.matches) return;
  [...list.children].slice(0, 12).forEach((row, index) =>
    row.animate(
      [
        {opacity: 0, transform: 'translateY(12px)'},
        {opacity: 1, transform: 'none'},
      ],
      {duration: 340, delay: index * 35, easing: EASE.out, fill: 'backwards'},
    ),
  );
};

/** Attachment for a bottom-anchored panel: when its content makes it taller or shorter, it slides to its new top. */
export const slideOnResize = (panel: HTMLElement) => {
  let lastHeight = panel.offsetHeight;
  const observer = new ResizeObserver(() => {
    const height = panel.offsetHeight,
      grownBy = height - lastHeight;
    lastHeight = height;
    if (Math.abs(grownBy) < 2 || panel.dataset.dragging) return;
    animate(panel, [{transform: `translateY(${grownBy}px)`}, {transform: 'none'}], {
      duration: DURATION.base,
      easing: EASE.out,
    });
  });
  observer.observe(panel);
  return () => observer.disconnect();
};

/** Makes a change that moves these elements (rows that make room, a scroll), then slides each from where it was. */
export async function slideAfter(elements: Iterable<Element>, change: () => void | Promise<void>) {
  const places = [...elements].map((element) => ({element, before: element.getBoundingClientRect().top}));
  await change();
  for (const {element, before} of places) {
    const moved = before - element.getBoundingClientRect().top;
    if (moved) animate(element, [{transform: `translateY(${moved}px)`}, {transform: 'none'}]);
  }
}

/** Press feedback for every button: a quick squeeze and settle, also for taps too quick to paint :active and for
    keyboard activation. Installed once by main.ts; test/support/crawl.js knows this pulse is no answer to a tap. */
export function installPressFeedback() {
  document.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest?.('button, [role=button]');
      if (!button || (button as HTMLButtonElement).disabled) return;
      animate(button, [{scale: '0.95'}, {scale: '1.02', offset: 0.6}, {scale: '1'}], {
        duration: 240,
        easing: EASE.out,
      });
    },
    true,
  );
  // iOS Safari shows :active press styles only once a touch listener exists
  document.addEventListener('touchstart', () => {}, {passive: true});
}

/** animate: for a keyed {#each}: rows that change places slide to their new place (none under reduced motion). */
export const reorder = (node: Element, positions: {from: DOMRect; to: DOMRect}) =>
  reducedMotion.matches ? {duration: 0} : flip(node, positions, {duration: DURATION.base, easing: cubicOut});
