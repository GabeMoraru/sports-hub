/* Sign-in and sync, when the app has a backend (app.config.ts firebase.apiKey; off by default: saves stay on the
   device). Every persisted value (kit/persisted.svelte.ts) is one document under the signed-in account:
   users/<uid>/docs/<storage key> = {updatedAt, j: JSON}. Between the device and the account the newer copy wins, whole
   (last writer wins per document; firestore.rules refuse a write older than the stored copy). Offline, Firestore keeps
   writes and sends them later. A failed connection is quiet and retried; a refused write keeps the change on the device.
   Screens reach this only through src/app/account.ts. */
import appConfig, {type AppConfig} from '../../../app.config.ts';
import {errorCode, reportUnlessConnectionError} from '../errors.ts';
import {afterPaced} from '../pace.svelte.ts';
import {onPersistedChange, persistedDocuments} from '../persisted.svelte.ts';
import {isHomeScreenApp, whenBack} from '../platform.ts';
import {forgetEverythingSaved, loadSaved, save, storageKey} from '../storage.ts';
import {addReloadGuard} from '../update.ts';
import type {AuthUser, SyncBackend} from './backend.ts';

// a reload onto a new build waits while a sign-in or sign-out is under way (saved changes are safe across one anyway)
addReloadGuard(() => account.busy);

/** the dev server opened over Wi-Fi (http://<mac>.local:5173): the Firebase emulators on that Mac, under a demo-
    project, so it can never reach production */
export const EMULATOR_HOST = import.meta.env.DEV && location.hostname.endsWith('.local') ? location.hostname : null;
/** how long sign-out waits for unsent changes before asking */
const SIGN_OUT_SEND_WAIT_MS = 3000;
/** how long a watch that failed waits before it starts again: twice as long each time, up to the most */
const RETRY = {first: 2000, most: 60_000};
/** which account the device's saves belong to: another account's sign-in starts from nothing */
const DEVICE_ACCOUNT_KEY = storageKey('deviceAccount', 1);

export const account = $state({
  /** the app has a backend: Settings offers sign-in */
  available: false,
  signedIn: false,
  email: '',
  /** a sign-in or sign-out is under way */
  busy: false,
  /** the last thing worth telling the user ('' for nothing) */
  message: '',
  /** sign-out found changes the account hasn't received: Settings offers to sign out anyway (signOutAnyway) */
  signOutWouldLoseChanges: false,
});

/** The Firebase project to talk to: the app's, or its demo- twin on the emulators. Those take any key and address, but the
    SDK refuses empty ones, and the functions emulator names the database after the project. */
export function backendConfig(): AppConfig['firebase'] {
  if (!EMULATOR_HOST) return appConfig.firebase;
  const projectId = 'demo-' + appConfig.slug;
  const databaseURL = `https://${projectId}.firebaseio.com`;
  return {...appConfig.firebase, apiKey: 'demo', authDomain: projectId, projectId, databaseURL};
}

// eslint-disable-next-line svelte/prefer-svelte-reactivity -- callbacks, never rendered
const beforeSignOut = new Set<() => Promise<unknown>>();
/** Runs `prepare` just before a sign-out, while the account can still be reached (this device's notifications stop). It
    gets SIGN_OUT_SEND_WAIT_MS, and cannot stop the sign-out. */
export const onBeforeSignOut = (prepare: () => Promise<unknown>) => void beforeSignOut.add(prepare);

let backend: SyncBackend | null = null;
let backendLoading: Promise<SyncBackend> | null = null;
function loadBackend(): Promise<SyncBackend> {
  if (window.firebaseStandIn) return Promise.resolve(window.firebaseStandIn);
  // a failed load (an offline launch) is tried again on the next call
  return (backendLoading ??= import('./firebase.ts')
    .then(({createFirebaseBackend}) => createFirebaseBackend(backendConfig(), EMULATOR_HOST))
    .catch((error: unknown) => {
      backendLoading = null;
      throw error;
    }));
}

/** after a load that failed: tries it again now */
let startAgain: (() => void) | null = null;

/** Starts sign-in state and sync, once at launch (main.ts). Does nothing when the app has no backend. */
export function startCloudSync() {
  // the test build never reaches a real project: only a test's stand-in (its sign-in iframe held the page's load)
  const realProject = !!appConfig.firebase.apiKey && import.meta.env.MODE !== 'test';
  account.available = !!(window.firebaseStandIn || realProject || EMULATOR_HOST);
  if (!account.available) return;
  const start = () =>
    loadBackend().then(
      (loaded) => {
        backend = loaded;
        // a failed redirect sign-in reports back only here
        loaded.getRedirectResult().catch((error: unknown) => (account.message = signInErrorMessage(error)));
        loaded.onAuthStateChanged((user) => (user ? connect(loaded, user) : disconnect()));
      },
      (error: unknown) => {
        console.warn('Sync backend could not load; trying again on the way back to the app', error);
        startAgain = whenBack(() => {
          startAgain = null;
          void start();
        });
      },
    );
  void start();
}

let stopSync = () => {};
function connect(sync: SyncBackend, user: AuthUser) {
  // the device's saves belong to the last account signed in here; another account starts from nothing
  const deviceAccount = loadSaved<string>(DEVICE_ACCOUNT_KEY);
  if (deviceAccount && deviceAccount !== user.uid) {
    forgetEverythingSaved();
    save(DEVICE_ACCOUNT_KEY, user.uid);
    location.reload();
    return;
  }
  save(DEVICE_ACCOUNT_KEY, user.uid);
  stopSync();
  account.signedIn = true;
  account.email = user.email ?? '';
  const collectionPath = `users/${user.uid}/docs`;
  /** the newest updatedAt the account holds per document, as far as this device has heard */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping for the sync, never rendered
  const accountUpdatedAt = new Map<string, number>();
  let heardFromServer = false;

  function send(key: string) {
    const document = persistedDocuments.get(key);
    if (!document) throw new Error('No persisted document ' + key);
    const {updatedAt, value} = document.read();
    // never changed here (a default value), or the account already has this copy or a newer one
    if (!updatedAt || updatedAt <= (accountUpdatedAt.get(key) ?? 0)) return;
    sync.setDocument(`${collectionPath}/${key}`, {updatedAt, j: JSON.stringify(value)}).then(
      () => accountUpdatedAt.set(key, Math.max(updatedAt, accountUpdatedAt.get(key) ?? 0)),
      (error: unknown) => {
        // refused as older than the account's copy: that copy arrives through the watch
        if (errorCode(error) === 'permission-denied' && (accountUpdatedAt.get(key) ?? 0) >= updatedAt) return;
        if (errorCode(error) === 'permission-denied') {
          console.error('The account refused a change to ' + key + '; it stays on this device', error);
          account.message = 'Couldn’t sync. Your changes stay on this iPhone.';
        } else reportUnlessConnectionError('Sending ' + key + ' failed', error);
      },
    );
  }

  // Firestore ends a watch for good on an error. A new account is refused until it has picked its username (only
  // members sync), so the watch starts again, later each time.
  let stopWatching = () => {};
  let failures = 0;
  const watch = () => {
    stopWatching = sync.watchDocuments(collectionPath, hear, (error) => {
      if (!failures) reportUnlessConnectionError('Watching the account failed', error);
      const cancelRetry = afterPaced(Math.min(RETRY.most, RETRY.first * 2 ** failures++), watch);
      stopWatching = cancelRetry;
    });
  };
  const hear: Parameters<SyncBackend['watchDocuments']>[1] = (snapshot) => {
    for (const synced of snapshot.docs) {
      // this device's own write echoed back before the server answered: not yet the account's copy
      if (synced.metadata.hasPendingWrites) continue;
      const data = synced.data() as {updatedAt?: unknown; j?: unknown};
      if (typeof data.updatedAt !== 'number' || typeof data.j !== 'string') continue;
      accountUpdatedAt.set(synced.id, Math.max(data.updatedAt, accountUpdatedAt.get(synced.id) ?? 0));
      persistedDocuments.get(synced.id)?.applyIfNewer(data.updatedAt, JSON.parse(data.j));
    }
    // once the server's copy is known (not just this device's cache), send what is newer here
    if (!snapshot.metadata.fromCache) failures = 0;
    if (!heardFromServer && !snapshot.metadata.fromCache) {
      heardFromServer = true;
      for (const key of persistedDocuments.keys()) send(key);
    }
  };
  watch();
  const stopListening = onPersistedChange((key) => heardFromServer && send(key));
  stopSync = () => {
    stopWatching();
    stopListening();
    stopSync = () => {};
  };
}

function disconnect() {
  stopSync();
  account.signedIn = false;
  account.email = '';
}

const SIGN_IN_ERROR_MESSAGES: Record<string, string> = {
  'auth/network-request-failed': 'No connection. Try again.',
  'auth/too-many-requests': 'Too many tries. Wait a minute.',
  'auth/user-disabled': 'This account is disabled.',
  'auth/unauthorized-domain': 'Sign-in isn’t set up for this site yet.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/user-cancelled': '',
};
const signInErrorMessage = (error: unknown) =>
  SIGN_IN_ERROR_MESSAGES[errorCode(error)] ?? 'Couldn’t sign in. Try again.';

export async function signInWithGoogle() {
  if (!backend) {
    startAgain?.();
    account.message = 'Sign-in is still loading. Try again.';
    return;
  }
  const sync = backend;
  account.busy = true;
  account.message = '';
  try {
    // a Home Screen app refuses popups: leave the page for Google and come back signed in
    if (isHomeScreenApp()) await sync.signInWithRedirect();
    else
      await sync
        .signInWithPopup()
        .catch((error: unknown) =>
          /popup-blocked|operation-not-supported/.test(errorCode(error))
            ? sync.signInWithRedirect()
            : Promise.reject(error),
        );
  } catch (error) {
    account.message = signInErrorMessage(error);
  } finally {
    account.busy = false;
  }
}

/** Signs out and forgets this device's copy (the next person to sign in here never sees it). Asks first when changes
    haven't reached the account yet. */
export const signOut = () => signOutOfAccount({evenIfUnsent: false});
/** signs out even though some changes haven't reached the account: they are lost */
export const signOutAnyway = () => signOutOfAccount({evenIfUnsent: true});

async function signOutOfAccount({evenIfUnsent}: {evenIfUnsent: boolean}) {
  const sync = backend;
  if (!sync) return;
  account.busy = true;
  account.signOutWouldLoseChanges = false;
  account.message = '';
  try {
    if (!evenIfUnsent) {
      const sent = await Promise.race([
        sync.waitForPendingWrites().then(() => true),
        new Promise<boolean>((done) => setTimeout(() => done(false), SIGN_OUT_SEND_WAIT_MS)),
      ]);
      if (!sent) {
        account.message = 'Some changes haven’t reached your account yet. Signing out now loses them.';
        account.signOutWouldLoseChanges = true;
        return;
      }
    }
    if (beforeSignOut.size)
      await Promise.race([
        Promise.allSettled([...beforeSignOut].map((prepare) => prepare())),
        new Promise((done) => setTimeout(done, SIGN_OUT_SEND_WAIT_MS)),
      ]);
    try {
      await sync.signOut();
    } catch (error) {
      reportUnlessConnectionError('Sign-out failed', error);
      account.message = 'Couldn’t sign out. Try again.';
      return;
    }
    await sync
      .clearCache()
      .catch((error: unknown) =>
        console.error('Could not clear Firestore’s cache after sign-out: the account’s documents may remain', error),
      );
    forgetEverythingSaved();
    location.reload();
  } finally {
    account.busy = false;
  }
}
