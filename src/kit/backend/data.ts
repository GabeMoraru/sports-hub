/* The app's shared data backend (backend.ts DataBackend), loaded on first use so no screen waits for the SDK. The app
   has one when app.config.ts names a Firebase project, the dev server runs against the emulators, or a test put a
   stand-in at window.dataStandIn. */
import appConfig from '../../../app.config.ts';
import type {DataBackend} from './backend.ts';
import {EMULATOR_HOST, backendConfig} from './cloud.svelte.ts';

// the test build never reaches a real project: only a test's stand-in
export const hasDataBackend = () =>
  !!(window.dataStandIn || EMULATOR_HOST || (appConfig.firebase.apiKey && import.meta.env.MODE !== 'test'));

let loading: Promise<DataBackend> | null = null;
export function loadDataBackend(): Promise<DataBackend> {
  if (window.dataStandIn) return Promise.resolve(window.dataStandIn);
  // a failed load (an offline launch) is tried again on the next call
  return (loading ??= import('./firebase.ts')
    .then(({createFirebaseData}) => createFirebaseData(backendConfig(), EMULATOR_HOST))
    .catch((error: unknown) => {
      loading = null;
      throw error;
    }));
}
