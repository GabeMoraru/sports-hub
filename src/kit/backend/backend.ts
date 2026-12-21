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
declare global {
  interface Window {
    firebaseStandIn?: SyncBackend;
  }
}
