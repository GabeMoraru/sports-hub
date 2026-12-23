/* The small surface the app needs from its sync backend. firebase.ts implements it with the Firebase SDK;
   test/support/firebase.js implements it in memory as window.firebaseStandIn. */
export interface AuthUser {
  uid: string;
  email?: string | null;
}
export interface SyncedDocument {
  id: string;
  /** hasPendingWrites: this device's own write, not yet accepted by the server (it may still refuse it) */
  metadata: {hasPendingWrites: boolean};
  data(): unknown;
}
export interface DocumentsSnapshot {
  /** true while the copy comes from this device's cache, not yet the server */
  metadata: {fromCache: boolean};
  docs: SyncedDocument[];
}
export interface SyncBackend {
  readonly currentUser: AuthUser | null;
  onAuthStateChanged(callback: (user: AuthUser | null) => void): () => void;
  signInWithPopup(): Promise<unknown>;
  signInWithRedirect(): Promise<unknown>;
  getRedirectResult(): Promise<unknown>;
  signOut(): Promise<void>;
  /** resolves once every write made so far reached the server (never, while offline) */
  waitForPendingWrites(): Promise<void>;
  /** deletes this device's cache of the documents (after sign-out); the backend is unusable afterwards */
  clearCache(): Promise<void>;
  /** every document of a collection, now and on each change; returns the stop */
  watchDocuments(
    collectionPath: string,
    next: (snapshot: DocumentsSnapshot) => void,
    fail: (error: unknown) => void,
  ): () => void;
  /** rejects when the rules refuse it (a write made offline resolves only once it reaches the server) */
  setDocument(path: string, value: Record<string, unknown>): Promise<void>;
}

/** who is signed in, as far as an app needs to introduce them */
export interface DataUser {
  uid: string;
  displayName: string;
  photoUrl: string;
}
export interface DataQuery {
  where?: [field: string, operator: '==' | 'in' | 'array-contains', value: unknown][];
  orderBy?: [field: string, direction: 'asc' | 'desc'];
  limit?: number;
}
/** An app's shared data: documents, live values and server calls. firebase.ts implements it with the SDK; a test puts
    a stand-in at window.dataStandIn (test/support/store.js). Watches return their stop. */
export interface DataBackend {
  onUserChanged(callback: (user: DataUser | null) => void): () => void;
  /** null when the document does not exist; fromCache while it is this device's copy, not yet the server's */
  watchDocument(
    path: string,
    next: (data: unknown, fromCache: boolean) => void,
    fail: (error: unknown) => void,
  ): () => void;
  watchQuery(
    collectionPath: string,
    query: DataQuery,
    next: (documents: {id: string; data: unknown}[], fromCache: boolean) => void,
    fail: (error: unknown) => void,
  ): () => void;
  /** a callable function; rejects with the server's error */
  call(name: string, input: unknown): Promise<unknown>;
  /** a Realtime Database value, null when absent */
  watchValue(path: string, next: (value: unknown) => void, fail: (error: unknown) => void): () => void;
  /** the server's clock less this device's, in ms, now and whenever it is measured again */
  watchClock(next: (offsetMilliseconds: number) => void, fail: (error: unknown) => void): () => void;
  /** holds a value (the server's time) at a Realtime Database path while this device is connected; the release removes it.
      A `value` of its own needs a path this device may read: when an older connection of its own ends late and takes the
      value along, it is put back. */
  setWhileConnected(path: string, value?: object): () => void;
  /** rejects when the rules refuse it */
  setValue(path: string, value: object): Promise<void>;
}
/** in a Realtime Database value: the time the server writes there */
export const SERVER_TIME = {'.sv': 'timestamp'} as const;
declare global {
  interface Window {
    firebaseStandIn?: SyncBackend;
    dataStandIn?: DataBackend;
  }
}
