/* The screens and sheets Home does without (screens/later.ts), fetched once the first screen is up, so a launch waits for less
   and a tap still finds them there. A tap that comes sooner (a first visit on a slow connection) slides in
   parts/ComingScreen.svelte, which the real screen then replaces. The steps of the way in come the other way round: only
   for someone who needs them, but then at once. */
import {viewTransitionRunning} from '../kit/motion.ts';
import {swapScreen} from '../kit/navigation.svelte.ts';
import {afterPaced} from '../kit/pace.svelte.ts';
import {reloadAfterMissingChunk} from '../kit/update.ts';

/** how long after the way in failed to load it is asked for again */
const RELOAD_AFTER_MS = 5000;

type LaterScreens = Awaited<ReturnType<typeof fetchLaterScreens>>;
type WelcomeSteps = typeof import('./parts/welcome/WelcomeSteps.svelte');

/** the group parlay is code of its own, fetched along: it has a machine to itself */
async function fetchLaterScreens() {
  const [screens, {default: GroupParlay}] = await Promise.all([
    import('./screens/later.ts'),
    import('./screens/GroupParlay.svelte'),
  ]);
  return {...screens, GroupParlay};
}

let screens = $state.raw<LaterScreens | null>(null);
let welcomeSteps = $state.raw<WelcomeSteps | null>(null);
let hasFailed = $state(false);
/** screens on the page that wait for them */
let waitingScreens = 0;
let loading: Promise<LaterScreens> | null = null;

export const later = {
  /** null until they are here */
  get screens() {
    return screens;
  },
  /** they could not be fetched: no connection, on a first visit */
  get hasFailed() {
    return hasFailed;
  },
  /** null until they are here */
  get welcomeSteps() {
    return welcomeSteps;
  },
};

export function loadLaterScreens(): Promise<LaterScreens> {
  loading ??= fetchLaterScreens().then(
    (loaded) => {
      const show = () => void ((screens = loaded), (hasFailed = false));
      // a slide under way takes the real screen along; one already waiting at rest fades over to it
      if (waitingScreens && !viewTransitionRunning()) swapScreen('fade', show);
      else show();
      return loaded;
    },
    (error: unknown) => {
      loading = null;
      hasFailed = true;
      // some browsers (Safari) never fetch a module again once it has failed: only a new page can
      addEventListener('online', () => void loadLaterScreens().catch(reloadAfterMissingChunk), {once: true});
      throw error;
    },
  );
  return loading;
}

/** for screens/Welcome.svelte, which says it is still connecting until they come */
export async function loadWelcomeSteps() {
  if (welcomeSteps) return;
  try {
    welcomeSteps = await import('./parts/welcome/WelcomeSteps.svelte');
  } catch (error) {
    console.warn('The way in could not load', error);
    afterPaced(RELOAD_AFTER_MS, reloadForWelcomeSteps);
  }
}
/** nobody taps here, so the page asks again by itself; offline, or too soon after the last, this one does nothing */
function reloadForWelcomeSteps() {
  reloadAfterMissingChunk();
  afterPaced(RELOAD_AFTER_MS, reloadForWelcomeSteps);
}

/** a screen is up that cannot be shown yet; returns its release */
export function awaitLaterScreens() {
  waitingScreens++;
  loadLaterScreens().catch((error: unknown) => console.warn('A screen could not load', error));
  return () => void waitingScreens--;
}

/** a sheet of theirs for `openSheet`: the component once it is here, a loader before */
export const laterSheet = <Name extends keyof LaterScreens>(name: Name) =>
  screens?.[name] ?? (async () => ({default: (await loadLaterScreens())[name]}));
