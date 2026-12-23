import './kit/styles/kit.css';
import './styles/theme.css';
import './styles/components.css';
import {mount} from 'svelte';
import App from './App.svelte';
import './app/cardRead.svelte.ts';
import {firstRunSaved, welcomeStep} from './app/firstRun.svelte.ts';
import {hubStarted} from './app/hub.svelte.ts';
import {navigator as screens} from './app/navigation.ts';
import {isNewsWaiting} from './app/news.ts';
import {hearNotifications} from './app/notifications.svelte.ts';
import {rivalShowWaiting} from './app/rival.svelte.ts';
import {startCloudSync} from './kit/backend/cloud.svelte.ts';
import './kit/installPrompt.svelte.ts';
import {trackKeyboardInset} from './kit/keyboard.ts';
import {canAddToHomeScreen} from './kit/platform.ts';
import {anySheetOpen} from './kit/sheets.svelte.ts';
import {forgetEverythingSaved, loadSaved, save, storageKey} from './kit/storage.ts';
import {installPressFeedback} from './kit/transitions.ts';
import {registerServiceWorker, watchForNewBuild} from './kit/update.ts';
import {openHomeScreenGuide} from './ui/sheets/index.ts';

// dev server only: ?fresh forgets everything this app saved on this device, for a first-run look
if (import.meta.env.DEV && new URLSearchParams(location.search).has('fresh')) {
  forgetEverythingSaved();
  history.replaceState(null, '', location.pathname);
}

// before anything can reload the page: the place a tapped notification asks for is taken out of the address
hearNotifications();
// the rest of notifications, once the first screen has its data
void hubStarted
  .catch(() => {})
  .then(() => import('./app/push/start.ts'))
  .then(({startNotifications}) => startNotifications())
  .catch((error: unknown) => console.warn('Notifications could not start', error));

installPressFeedback();
trackKeyboardInset();
mount(App, {target: document.body});
startCloudSync();

// a member in iPhone Safari who hasn't seen it: once the first screen has settled, show how to add the app to the Home
// Screen, once. Someone new meets it as a step of the welcome screen instead (ui/parts/welcome/Opening.svelte). It never
// talks over news: with results, a crowning or a recap waiting, or on any screen but Home, it leaves it to the next launch
const HOME_SCREEN_GUIDE_OFFERED_KEY = storageKey('homeScreenGuideOffered', 1);
const HOME_SCREEN_GUIDE_DELAY_MS = 1200;
function offerHomeScreenGuide() {
  // not known yet who this is (a slow connection): ask again once it may be
  if (welcomeStep() === 'waiting') return void setTimeout(offerHomeScreenGuide, HOME_SCREEN_GUIDE_DELAY_MS);
  if (!canAddToHomeScreen() || loadSaved<boolean>(HOME_SCREEN_GUIDE_OFFERED_KEY) || anySheetOpen()) return;
  if (welcomeStep() !== null || firstRunSaved.value.hasSeenHomeScreenGuide) return;
  if (screens.current.screen !== 'home') return;
  const isWaiting = isNewsWaiting();
  // the rival's draw plays by itself on Home, and is over in seconds
  if (isWaiting === null || (!isWaiting && rivalShowWaiting()))
    return void setTimeout(offerHomeScreenGuide, HOME_SCREEN_GUIDE_DELAY_MS);
  if (isWaiting) return;
  // saved first: a reload mid-guide doesn't bring it back
  save(HOME_SCREEN_GUIDE_OFFERED_KEY, true);
  void openHomeScreenGuide();
}
setTimeout(offerHomeScreenGuide, HOME_SCREEN_GUIDE_DELAY_MS);

// production bundles (the test build too): a deploy while the app is open reloads into it, never under an open sheet
// or a focused field (the app's state is saved, and the screen comes back as it was)
if (import.meta.env.PROD)
  watchForNewBuild(() => !anySheetOpen() && !document.activeElement?.matches('input, textarea, [contenteditable]'));
// production only: offline launch (public/sw.js); the dev server and the test build stay uncached
if (import.meta.env.PROD && import.meta.env.MODE !== 'test' && 'serviceWorker' in navigator)
  addEventListener('load', () =>
    registerServiceWorker().catch((error: unknown) =>
      console.error('Service worker registration failed: no offline launch', error),
    ),
  );

// dev server and test build (`--mode test`) only: window.T reads any module's live exports (T.board, T.navigator)
if (import.meta.env.DEV || import.meta.env.MODE === 'test')
  void Promise.all(
    Object.values(import.meta.glob(['./**/*.ts', '!./main.ts', '!./ui/scenes/**', '!./kit/stage/three.ts'])).map(
      (load) => load(),
    ),
  ).then((modules) => {
    (window as unknown as {T: unknown}).T = new Proxy(
      {},
      {get: (_, name) => (modules as Record<string | symbol, unknown>[]).find((module) => name in module)?.[name]},
    );
  });
