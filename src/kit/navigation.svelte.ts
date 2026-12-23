/* Screens as a stack, iOS style: push slides a screen in from the right, pop slides it back out, and a swipe to
   the right pops (kit/ui/Screen.svelte). Each change is a View Transition (kit/motion.ts), and takes the focus along
   (screenFocus.ts): to the new screen's heading, and back to the control that opened the one that closed. The app declares its routes
   and makes one navigator (src/app/navigation.ts); screens never write the stack directly. */
import {tick} from 'svelte';
import {viewTransition, type NavigationDirection} from './motion.ts';
import {focusHeading, focusOpener, locate, pressedControl, type ControlLocator} from './screenFocus.ts';
import {justReloadedForNewBuild, onReloadForNewBuild} from './update.ts';
import appConfig from '../../app.config.ts';

const STACK_ACROSS_RELOAD_KEY = appConfig.slug + '.navigationStack';

/** a screen and what it shows, e.g. {screen: 'idea', ideaId: 'k3x'}: plain data, so it can be saved and restored */
export interface Route {
  screen: string;
}

let changes = 0;
/** Changes the screen, then runs `refocus`, unless another change has started since. */
function changeScreen(direction: NavigationDirection, update: () => void, refocus: () => void) {
  const change = ++changes;
  const transition = viewTransition(direction, update);
  // a screen reader finds nothing under the pictures of a running transition
  void (transition?.finished ?? tick()).then(() => {
    if (change === changes) refocus();
  });
  return transition;
}

/** A change of screen that is neither a push nor a pop (another tab, one screen in another's place). A control that is still
    there, such as the tab that was tapped, keeps the focus. */
export function swapScreen(direction: NavigationDirection, update: () => void) {
  const pressed = pressedControl();
  return changeScreen(direction, update, () => {
    if (!pressed?.isConnected) focusHeading();
  });
}

export function createNavigator<AppRoute extends Route>(home: AppRoute) {
  const state = $state({stack: [home] as AppRoute[]});
  /** what opened each screen above the first */
  let openers: (ControlLocator | null)[] = [];
  // a reload onto a new build lands where the user was (routes are plain data); any other launch starts at home
  onReloadForNewBuild(() => {
    try {
      sessionStorage.setItem(STACK_ACROSS_RELOAD_KEY, JSON.stringify(state.stack));
    } catch {}
  });
  if (justReloadedForNewBuild())
    try {
      const saved = JSON.parse(sessionStorage.getItem(STACK_ACROSS_RELOAD_KEY) ?? 'null') as AppRoute[] | null;
      if (Array.isArray(saved) && saved.length && saved[0].screen === home.screen) state.stack = saved;
    } catch {}
  return {
    /** the screen on top */
    get current(): AppRoute {
      return state.stack[state.stack.length - 1];
    },
    /** every screen open, the home screen first (read only: move with push, pop and resetTo) */
    get stack(): readonly AppRoute[] {
      return state.stack;
    },
    /** how many screens deep (1 on the home screen) */
    get depth(): number {
      return state.stack.length;
    },
    /** `alongside`: a state change that belongs to the same moment (it lands in the new screen, not the old one) */
    push(route: AppRoute, alongside?: () => void): ViewTransition | undefined {
      const pressed = pressedControl();
      const opener = locate(pressed);
      const update = () => {
        openers[state.stack.length - 1] = opener;
        state.stack.push(route);
        alongside?.();
      };
      return changeScreen('push', update, () => {
        const focused = document.activeElement;
        // a field of the new screen may have taken it
        if (focused === pressed || !focused?.closest('[data-screen]')) focusHeading();
      });
    },
    /** back one screen (on the home screen only `alongside` runs) */
    pop(alongside?: () => void) {
      if (state.stack.length < 2) return alongside?.();
      const opener = openers[state.stack.length - 2];
      const update = () => {
        // a second quick back starts before the first has changed the stack: the home screen stays
        if (state.stack.length > 1) state.stack.pop();
        alongside?.();
      };
      changeScreen('pop', update, () => focusOpener(opener));
    },
    /** back to the home screen */
    popToHome() {
      if (state.stack.length < 2) return;
      const [opener] = openers;
      changeScreen(
        'pop',
        () => state.stack.splice(1),
        () => focusOpener(opener),
      );
    },
    /** a new stack without animating (restoring a saved place, tests) */
    resetTo(...stack: AppRoute[]) {
      if (!stack.length) throw new Error('resetTo needs at least one route');
      state.stack = stack;
      openers = openers.slice(0, stack.length - 1);
    },
  };
}
export type Navigator<AppRoute extends Route> = ReturnType<typeof createNavigator<AppRoute>>;
