/* The real backends: Firebase Auth (Google sign-in) and Firestore behind SyncBackend, and those plus the Realtime
   Database (firebaseLive.ts, loaded when something live is first watched) and callable functions behind DataBackend. These
   two are the only files that import Firebase (eslint.config.js); cloud.svelte.ts and data.ts load this one on demand, so
   the first screen never waits for the SDK. */
import {initializeApp, type FirebaseOptions} from 'firebase/app';
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence,
  collection,
  connectFirestoreEmulator,
  doc,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  terminate,
  waitForPendingWrites,
  where,
} from 'firebase/firestore';
import {connectFunctionsEmulator, getFunctions, httpsCallable} from 'firebase/functions';
import type {DataBackend, SyncBackend} from './backend.ts';
import type {LiveDatabase} from './firebaseLive.ts';

/** emulatorHost: the Mac running the Firebase emulators (ports in firebase.json); null for production */
function createServices(config: FirebaseOptions, emulatorHost: string | null) {
  const app = initializeApp(config),
    auth = getAuth(app);
  // the account's documents stay readable and writable without signal; writes go out when it returns
  const firestore = initializeFirestore(app, {
    localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()}),
  });
  if (emulatorHost) {
    connectAuthEmulator(auth, `http://${emulatorHost}:9099`, {disableWarnings: true});
    connectFirestoreEmulator(firestore, emulatorHost, 8080);
  }
  return {app, auth, firestore};
}

// sync and the shared data use one app: Firebase refuses to initialize twice
let services: ReturnType<typeof createServices> | null = null;
const servicesFor = (config: FirebaseOptions, emulatorHost: string | null) =>
  (services ??= createServices(config, emulatorHost));

export function createFirebaseBackend(config: FirebaseOptions, emulatorHost: string | null): SyncBackend {
  const {auth, firestore} = servicesFor(config, emulatorHost),
    google = new GoogleAuthProvider();
  return {
    get currentUser() {
      return auth.currentUser;
    },
    onAuthStateChanged: (callback) => onAuthStateChanged(auth, callback),
    signInWithPopup: () => signInWithPopup(auth, google),
    signInWithRedirect: () => signInWithRedirect(auth, google),
    getRedirectResult: () => getRedirectResult(auth),
    signOut: () => signOut(auth),
    waitForPendingWrites: () => waitForPendingWrites(firestore),
    clearCache: async () => {
      await terminate(firestore);
      await clearIndexedDbPersistence(firestore);
    },
    watchDocuments: (collectionPath, next, fail) =>
      onSnapshot(collection(firestore, collectionPath), {includeMetadataChanges: true}, next, fail),
    setDocument: (path, value) => setDoc(doc(firestore, path), value),
  };
}

export function createFirebaseData(config: FirebaseOptions, emulatorHost: string | null): DataBackend {
  const {app, auth, firestore} = servicesFor(config, emulatorHost);
  const functions = getFunctions(app);
  if (emulatorHost) connectFunctionsEmulator(functions, emulatorHost, 5001);
  let loading: Promise<LiveDatabase> | null = null;
  const loadLive = () =>
    // a failed load (a lost connection) is tried again on the next call
    (loading ??= import('./firebaseLive.ts')
      .then(({createLiveDatabase}) => createLiveDatabase(app, emulatorHost))
      .catch((error: unknown) => {
        loading = null;
        throw error;
      }));
  /** starts once the Realtime Database's code is here; the stop works before then too */
  const live = (start: (database: LiveDatabase) => () => void, fail: (error: unknown) => void) => {
    let stop = () => {};
    let isStopped = false;
    loadLive()
      .then((database) => {
        if (!isStopped) stop = start(database);
      })
      .catch((error: unknown) => {
        if (!isStopped) fail(error);
      });
    return () => {
      isStopped = true;
      stop();
    };
  };
  return {
    onUserChanged: (callback) =>
      onAuthStateChanged(auth, (user) =>
        callback(user && {uid: user.uid, displayName: user.displayName ?? '', photoUrl: user.photoURL ?? ''}),
      ),
    watchDocument: (path, next, fail) =>
      onSnapshot(
        doc(firestore, path),
        {includeMetadataChanges: true},
        (snapshot) => next(snapshot.exists() ? snapshot.data() : null, snapshot.metadata.fromCache),
        fail,
      ),
    watchQuery: (path, options, next, fail) =>
      onSnapshot(
        query(
          collection(firestore, path),
          ...(options.where ?? []).map(([field, operator, value]) => where(field, operator, value)),
          ...(options.orderBy ? [orderBy(...options.orderBy)] : []),
          ...(options.limit ? [limit(options.limit)] : []),
        ),
        {includeMetadataChanges: true},
        (snapshot) =>
          next(
            snapshot.docs.map((found) => ({id: found.id, data: found.data()})),
            snapshot.metadata.fromCache,
          ),
        fail,
      ),
    // one function answers them all (functions/src/calls.ts)
    call: async (name, input) => (await httpsCallable(functions, 'call')({name, input})).data,
    watchValue: (path, next, fail) => live((database) => database.watchValue(path, next, fail), fail),
    watchClock: (next, fail) => live((database) => database.watchClock(next, fail), fail),
    setValue: async (path, value) => (await loadLive()).setValue(path, value),
    setWhileConnected: (path, value) =>
      live(
        (database) => database.setWhileConnected(path, value),
        (error) => console.warn('Could not mark ' + path, error),
      ),
  };
}
