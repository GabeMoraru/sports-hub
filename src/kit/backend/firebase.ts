/* The real backends: Firebase Auth (Google sign-in) and Firestore behind SyncBackend, and those plus the Realtime
   Database and callable functions behind DataBackend. The only file that imports Firebase (eslint.config.js);
   cloud.svelte.ts and data.ts load it on demand, so the first screen never waits for the SDK. */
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
  connectDatabaseEmulator,
  getDatabase,
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
} from 'firebase/database';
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

// sync and the club's data share one app: Firebase refuses to initialize twice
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
  // made on first use: getDatabase throws without a databaseURL, which only live boards need
  let database: ReturnType<typeof getDatabase> | null = null;
  const realtime = () => {
    if (!database) {
      database = getDatabase(app);
      if (emulatorHost) connectDatabaseEmulator(database, emulatorHost, 9000);
    }
    return database;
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
    createDocument: (path, value) => setDoc(doc(firestore, path), value),
    call: async (name, input) => (await httpsCallable(functions, name)(input)).data,
    watchValue: (path, next, fail) => onValue(ref(realtime(), path), (snapshot) => next(snapshot.val()), fail),
    setWhileConnected(path) {
      const target = ref(realtime(), path);
      const stopListening = onValue(ref(realtime(), '.info/connected'), (connected) => {
        if (connected.val() !== true) return;
        // the removal is registered before the value exists, so a lost phone never leaves it behind
        onDisconnect(target)
          .remove()
          .then(() => set(target, serverTimestamp()))
          .catch((error: unknown) => console.warn('Could not mark ' + path, error));
      });
      return () => {
        stopListening();
        remove(target).catch((error: unknown) => console.warn('Could not clear ' + path, error));
      };
    },
  };
}
