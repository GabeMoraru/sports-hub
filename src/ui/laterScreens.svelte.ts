/* The screens and sheets Home does without (screens/later.ts), fetched once the first screen is up, so a launch waits for less
   and a tap still finds them there. A tap that comes sooner (a first visit on a slow connection) slides in
   parts/ComingScreen.svelte, which the real screen then replaces. */
import {viewTransitionRunning} from '../kit/motion.ts';
import {swapScreen} from '../kit/navigation.svelte.ts';
import {reloadAfterMissingChunk} from '../kit/update.ts';

/** the daily card has a chunk of its own beside the rest */
const fetchScreens = async () => {
  const [others, {default: DailyCard}] = await Promise.all([
    import('./screens/later.ts'),
    import('./screens/DailyCard.svelte'),
  ]);
  return {...others, DailyCard};
};
type LaterScreens = Awaited<ReturnType<typeof fetchScreens>>;

let screens = $state.raw<LaterScreens | null>(null);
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
};

export function loadLaterScreens(): Promise<LaterScreens> {
  loading ??= fetchScreens().then(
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

/** a screen is up that cannot be shown yet; returns its release */
export function awaitLaterScreens() {
  waitingScreens++;
  loadLaterScreens().catch((error: unknown) => console.warn('A screen could not load', error));
  return () => void waitingScreens--;
}

/** a sheet of theirs for `openSheet`: the component once it is here, a loader before */
export const laterSheet = <Name extends keyof LaterScreens>(name: Name) =>
  screens?.[name] ?? (async () => ({default: (await loadLaterScreens())[name]}));
