/* The app's screens and the one navigator that moves between them (kit/navigation.svelte.ts). App.svelte renders
   `navigator.current`; components move with `openTab`, `navigator.push` and `navigator.pop`, never by writing the stack.
   The stack is always Home, then the open tab (unless that is Home), then whatever was pushed from it. */
import type {NavigationDirection} from '../kit/motion.ts';
import {createNavigator, swapScreen} from '../kit/navigation.svelte.ts';

export const TABS = ['home', 'odds', 'bets', 'standings', 'profile'] as const;
export type Tab = (typeof TABS)[number];

export type AppRoute =
  | {screen: Tab}
  /** one game: its lines, props and other members' bets on it */
  | {screen: 'game'; gameId: string}
  /** the bet slip, on the counter */
  | {screen: 'slip'}
  /** an All In that was just accepted, on the big board */
  | {screen: 'allIn'; betId: string}
  /** settled bets not seen yet, one after another; or one of them */
  | {screen: 'result'; betId?: string}
  /** a final week told in a few beats */
  | {screen: 'recap'; seasonId: string; number: number}
  | {screen: 'member'; memberId: string}
  | {screen: 'bracket'}
  /** everyone out of the bracket, playing for the Plate */
  | {screen: 'plate'}
  /** betting is closed: the week being decided, live */
  | {screen: 'stretch'}
  /** the end of a season: its cup is engraved with whoever won it */
  | {screen: 'crowning'; seasonId: string}
  /** and after it, whose the Plate is */
  | {screen: 'plateWon'; seasonId: string};

/** these fill the screen: no tab bar, no docked slip */
const FULL_SCREENS: readonly AppRoute['screen'][] = [
  'slip',
  'allIn',
  'result',
  'recap',
  'stretch',
  'crowning',
  'plateWon',
];
export const isFullScreen = (route: AppRoute) => FULL_SCREENS.includes(route.screen);

export const navigator = createNavigator<AppRoute>({screen: 'home'});

export const isTab = (screen: AppRoute['screen']): screen is Tab => (TABS as readonly string[]).includes(screen);
/** the tab the current screen belongs to */
export const currentTab = (): Tab => {
  const screen = navigator.stack.findLast((route) => isTab(route.screen))?.screen;
  return screen && isTab(screen) ? screen : 'home';
};

/** shows a tab from its top; tapping the open tab goes back to its first screen */
export function openTab(tab: Tab, direction: NavigationDirection = currentTab() === tab ? 'pop' : 'fade') {
  if (navigator.current.screen === tab) return;
  swapScreen(direction, () => navigator.resetTo({screen: 'home'}, ...(tab === 'home' ? [] : [{screen: tab}])));
}

/** what a swipe on a tab does: the tab to its right slides in, or the one to its left (undefined past either end) */
export function swipeToTabBeside(tab: Tab, side: 'left' | 'right') {
  const beside = TABS[TABS.indexOf(tab) + (side === 'right' ? 1 : -1)];
  return beside && (() => openTab(beside, side === 'right' ? 'push' : 'pop'));
}

/** shows a screen in place of the current one, so back skips the one it replaced */
export function replaceScreen(route: AppRoute) {
  swapScreen('fade', () => navigator.resetTo(...navigator.stack.slice(0, -1), route));
}
