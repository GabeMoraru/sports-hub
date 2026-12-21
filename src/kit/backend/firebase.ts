/* The real sync backend: Firebase Auth (Google sign-in) and Firestore, behind SyncBackend. The only file that imports
   Firebase (eslint.config.js); cloud.svelte.ts loads it on demand, so the first screen never waits for the SDK. */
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
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  setDoc,
  terminate,
  waitForPendingWrites,
} from 'firebase/firestore';
import type {SyncBackend} from './backend.ts';

/** emulatorHost: the Mac running the Firebase emulators (ports in firebase.json); null for production */
export function createFirebaseBackend(config: FirebaseOptions, emulatorHost: string | null): SyncBackend {
  const app = initializeApp(config),
    auth = getAuth(app),
    google = new GoogleAuthProvider();
  // the account's documents stay readable and writable without signal; writes go out when it returns
  const firestore = initializeFirestore(app, {
    localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()}),
  });
  if (emulatorHost) {
    connectAuthEmulator(auth, `http://${emulatorHost}:9099`, {disableWarnings: true});
    connectFirestoreEmulator(firestore, emulatorHost, 8080);
  }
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
