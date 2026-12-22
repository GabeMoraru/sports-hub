/* Where the focus goes when the screen changes, so a screen reader or a keyboard is never left on nothing: the new screen's
   heading, and on the way back whatever opened the screen that closed. Used by navigation.svelte.ts and Sheet.svelte. */

/** how to find a control again on a screen that was built anew */
export interface ControlLocator {
  id: string;
  selector: string;
  words: string;
  /** which of the controls with these words it was */
  index: number;
}

const CONTROL = 'button, a[href], input, select, textarea, [role="button"]';
/** iOS gives a tapped button no focus, so the last one pressed is remembered */
let lastPressed: Element | null = null;
let isKeyboardUsed = false;
addEventListener(
  'click',
  (event) => (lastPressed = event.target instanceof Element ? event.target.closest(CONTROL) : null),
  {capture: true},
);
addEventListener('keydown', () => (isKeyboardUsed = true), {capture: true});
addEventListener('pointerdown', () => (isKeyboardUsed = false), {capture: true});

const isFocused = (element: Element | null): element is HTMLElement =>
  element instanceof HTMLElement && element !== document.body && element.isConnected;
/** the control a change of screen comes from */
export const pressedControl = (): Element | null =>
  isFocused(document.activeElement) ? document.activeElement : lastPressed;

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
