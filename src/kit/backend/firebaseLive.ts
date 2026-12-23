/* The Realtime Database half of DataBackend (firebase.ts), apart so its code loads after the first screen's documents. */
import type {FirebaseApp} from 'firebase/app';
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
import type {DataBackend} from './backend.ts';

export type LiveDatabase = Pick<DataBackend, 'watchValue' | 'watchClock' | 'setWhileConnected' | 'setValue'>;

export function createLiveDatabase(app: FirebaseApp, emulatorHost: string | null): LiveDatabase {
  const database = getDatabase(app);
  if (emulatorHost) connectDatabaseEmulator(database, emulatorHost, 9000);
  return {
    watchValue: (path, next, fail) => onValue(ref(database, path), (snapshot) => next(snapshot.val()), fail),
    // the SDK measures it from the server's greeting, each time it connects: nothing is read or billed
    watchClock: (next, fail) =>
      onValue(ref(database, '.info/serverTimeOffset'), (snapshot) => next(Number(snapshot.val()) || 0), fail),
    setValue: (path, value) => set(ref(database, path), value),
    setWhileConnected(path, value) {
      const target = ref(database, path);
      let isStopped = false;
      let isConnected = false;
      let isThere = false;
      const put = () =>
        // the removal is registered before the value exists, so a lost phone never leaves it behind
        onDisconnect(target)
          .remove()
          // left meanwhile: set now, it would come after the removal below and stay
          .then(() => (isStopped ? undefined : set(target, value ?? serverTimestamp())))
          .then(() => void (isThere = true))
          .catch((error: unknown) => console.warn('Could not mark ' + path, error));
      const stopListening = onValue(ref(database, '.info/connected'), (connected) => {
        isConnected = connected.val() === true;
        isThere = false;
        if (isConnected) void put();
      });
      const stopLooking = value
        ? onValue(
            target,
            (snapshot) => {
              if (snapshot.exists() || !isThere || !isConnected) return;
              isThere = false;
              void put();
            },
            (error) => console.warn('Could not look after ' + path, error),
          )
        : () => {};
      return () => {
        isStopped = true;
        stopListening();
        stopLooking();
        remove(target).catch((error: unknown) => console.warn('Could not clear ' + path, error));
      };
    },
  };
}
