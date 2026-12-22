/* Chrome on Android asks whether a page may be added to the Home Screen when the page says so, but only through an event
   it sends once, early: main.ts imports this first thing. The added app shares Chrome's storage, so its sign-in too. */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

let offered: BeforeInstallPromptEvent | null = null;
/** isReady: `addThisApp()` will open Chrome's question. Never on an iPhone. */
export const installPrompt = $state({isReady: false});

function keep(event: BeforeInstallPromptEvent | null) {
  offered = event;
  installPrompt.isReady = !!event;
}
addEventListener('beforeinstallprompt', (event) => keep(event as BeforeInstallPromptEvent));
addEventListener('appinstalled', () => keep(null));

export async function addThisApp() {
  // it can be asked once; Chrome sends another event when it may be asked again
  const asked = offered;
  keep(null);
  await asked?.prompt();
}
