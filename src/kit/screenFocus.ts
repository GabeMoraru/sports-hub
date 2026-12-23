/* Where the focus goes when the screen changes, so a screen reader or a keyboard is never left on nothing: the new screen's
   heading, and on the way back whatever opened the screen that closed. Used by navigation.svelte.ts and Sheet.svelte. */

import {tick} from 'svelte';

/** how to find a control again on a screen that was built anew */
export interface ControlLocator {
  id: string;
  selector: string;
  words: string;
  /** which of the controls with these words it was */
  index: number;
}

const CONTROL = 'button, a[href], input, select, textarea, [role="button"]';
/** nobody pressed what is hidden from them: the haptic's switch is clicked by script (haptics.ts) */
const isHidden = (element: Element) => !!element.closest('[aria-hidden="true"]');
/** iOS gives a tapped button no focus, so the last one pressed is remembered */
let lastPressed: Element | null = null;
let isKeyboardUsed = false;
addEventListener(
  'click',
  ({target}) => {
    if (!(target instanceof Element)) lastPressed = null;
    else if (!isHidden(target)) lastPressed = target.closest(CONTROL);
  },
  {capture: true},
);
addEventListener('keydown', () => (isKeyboardUsed = true), {capture: true});
addEventListener('pointerdown', () => (isKeyboardUsed = false), {capture: true});

/** the control a change of screen, or a sheet, comes from; a heading that holds the focus is none */
export function pressedControl(): Element | null {
  const focused = document.activeElement;
  return focused?.matches(CONTROL) && !isHidden(focused) ? focused : lastPressed;
}

const wordsOf = (element: Element) => element.getAttribute('aria-label') ?? element.textContent.trim();
const alike = ({selector, words}: Pick<ControlLocator, 'selector' | 'words'>) =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter((one) => wordsOf(one) === words);

export function locate(control: Element | null): ControlLocator | null {
  if (!control?.isConnected) return null;
  const found = {selector: control.localName, words: wordsOf(control)};
  return {id: control.id, ...found, index: alike(found).indexOf(control as HTMLElement)};
}

/** a keyboard needs to see where it is; a finger must not have the page scroll by itself */
const focusOn = (element: HTMLElement) => element.focus({preventScroll: !isKeyboardUsed});

/** after a control that took itself away: the focus goes on to what `selector` finds, instead of being lost */
export async function focusNext(selector: string) {
  await tick();
  const next = document.querySelector<HTMLElement>(selector);
  if (next) focusOn(next);
}

/** the screen's name is said and reading starts at its top */
export function focusHeading() {
  const heading = document.querySelector<HTMLElement>('[data-screen] h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({preventScroll: true});
}

/** the control that opened the screen just closed, or the heading when it is gone */
export function focusOpener(opener: ControlLocator | null | undefined) {
  const byId = opener?.id ? document.getElementById(opener.id) : null;
  const control = byId ?? (opener && (alike(opener)[opener.index] ?? alike(opener)[0]));
  if (control) focusOn(control);
  if (!control || document.activeElement !== control) focusHeading();
}
