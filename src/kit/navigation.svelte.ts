/* Screens as a stack, iOS style: push slides a screen in from the right, pop slides it back out, and a swipe from the
   left edge pops (kit/ui/Screen.svelte). Each change is a View Transition (kit/motion.ts). The app declares its routes
   and makes one navigator (src/app/navigation.ts); screens never write the stack directly. */
import {viewTransition} from './motion.ts';
import {justReloadedForNewBuild, onReloadForNewBuild} from './update.ts';
import appConfig from '../../app.config.ts';

const STACK_ACROSS_RELOAD_KEY = appConfig.slug + '.navigationStack';

/** a screen and what it shows, e.g. {screen: 'idea', ideaId: 'k3x'}: plain data, so it can be saved and restored */
export interface Route {
  screen: string;
}

export function createNavigator<AppRoute extends Route>(home: AppRoute) {
  const state = $state({stack: [home] as AppRoute[]});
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
      return viewTransition('push', () => {
        state.stack.push(route);
        alongside?.();
      });
    },
    /** back one screen (on the home screen only `alongside` runs) */
    pop(alongside?: () => void) {
      if (state.stack.length < 2) return alongside?.();
      viewTransition('pop', () => {
        state.stack.pop();
        alongside?.();
      });
    },
    /** back to the home screen */
    popToHome() {
      if (state.stack.length > 1) viewTransition('pop', () => state.stack.splice(1));
    },
    /** a new stack without animating (restoring a saved place, tests) */
    resetTo(...stack: AppRoute[]) {
      if (!stack.length) throw new Error('resetTo needs at least one route');
      state.stack = stack;
    },
  };
}
export type Navigator<AppRoute extends Route> = ReturnType<typeof createNavigator<AppRoute>>;
