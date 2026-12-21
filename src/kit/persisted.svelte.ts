/* App state that survives a relaunch: a deep $state saved to the device (kit/storage.ts) on every change, and synced
   to the signed-in account when the backend is on (kit/backend/cloud.svelte.ts reads `persistedDocuments`).
   Saved as {updatedAt, value}: between the device and the account the newer copy wins, whole (last writer wins).
   `normalize` turns whatever was saved (an older shape, another device's, garbage) into a valid value: it never
   throws. Change a saved shape with a new `version` whose `normalize` reads the old key (CLAUDE-KIT.md "Saves"). */
import {flushSync} from 'svelte';
import {loadSaved, save, storageKey} from './storage.ts';

export interface PersistedDocument {
  /** the storage key, also the account's document id */
  key: string;
  read(): {updatedAt: number; value: unknown};
  /** another copy arrived (the account's); applied only when newer */
  applyIfNewer(updatedAt: number, value: unknown): void;
}
/** every persisted value of the app, by key, for the sync */
// a registry filled at startup, never rendered: no reactivity needed
// eslint-disable-next-line svelte/prefer-svelte-reactivity
export const persistedDocuments = new Map<string, PersistedDocument>();

export function persisted<Value>(name: string, version: number, normalize: (saved: unknown) => Value) {
  const key = storageKey(name, version);
  if (persistedDocuments.has(key)) throw new Error('persisted("' + name + '") is declared twice');
  const saved = loadSaved<{updatedAt?: number; value?: unknown}>(key);
  const state = $state({value: normalize(saved?.value ?? null)});
  let updatedAt = saved?.updatedAt ?? 0;
  /** set while a remote copy is applied, so it isn't stamped and sent back as a local change */
  let applyingRemoteCopy = false;
  $effect.root(() => {
    let firstRun = true;
    $effect(() => {
      const snapshot = $state.snapshot(state.value);
      if (firstRun) return void (firstRun = false);
      if (applyingRemoteCopy) return save(key, {updatedAt, value: snapshot});
      // after the copy it replaces, even when that copy came stamped by a phone whose clock runs ahead
      updatedAt = Math.max(Date.now(), updatedAt + 1);
      save(key, {updatedAt, value: snapshot});
      for (const listener of changeListeners) listener(key);
    });
  });
  persistedDocuments.set(key, {
    key,
    read: () => ({updatedAt, value: $state.snapshot(state.value)}),
    applyIfNewer(remoteUpdatedAt, remoteValue) {
      if (remoteUpdatedAt <= updatedAt) return;
      applyingRemoteCopy = true;
      updatedAt = remoteUpdatedAt;
      try {
        state.value = normalize(remoteValue);
        // runs the save effect now, while the flag says the change came from the account
        flushSync();
      } finally {
        applyingRemoteCopy = false;
      }
    },
  });
  return state;
}

// eslint-disable-next-line svelte/prefer-svelte-reactivity -- listeners, never rendered
const changeListeners = new Set<(key: string) => void>();
/** called with a document's key after each local save (the sync sends it) */
export function onPersistedChange(listener: (key: string) => void) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}
