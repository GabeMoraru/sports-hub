/* A made-up phone for the sample season: it asks, is answered and has an address, and no real question is ever put.
   `?push=` on | decline (the person says no) | blocked | notOnHomeScreen | tooOld | unsupported; notYet: sampleSource.ts. */
import {afterPaced} from '../../kit/pace.svelte.ts';
import {canAddToHomeScreen} from '../../kit/platform.ts';
import type {PushHere, PushSupport} from '../../kit/push.ts';
import {loadSaved, save, storageKey} from '../../kit/storage.ts';

const ANSWER_MS = 1200;
/** a real phone remembers its answer */
const ANSWER_KEY = storageKey('samplePushAnswer', 1);

export function createSamplePush(parameters: URLSearchParams): PushHere {
  const asked = parameters.get('push') ?? '';
  const bad = (['notOnHomeScreen', 'tooOld', 'unsupported'] as PushSupport[]).find((one) => one === asked);
  const permission = (): NotificationPermission =>
    asked === 'blocked' ? 'denied' : asked === 'on' ? 'granted' : (loadSaved(ANSWER_KEY) ?? 'default');
  return {
    support: () => bad ?? (canAddToHomeScreen() ? 'notOnHomeScreen' : 'ready'),
    permission,
    askPermission: () =>
      new Promise((resolve) =>
        afterPaced(ANSWER_MS, () => {
          save(ANSWER_KEY, asked === 'decline' ? 'denied' : 'granted');
          resolve(permission());
        }),
      ),
    subscribeHere: async () => ({endpoint: 'https://push.example/sample', keys: {p256dh: 'sample', auth: 'sample'}}),
    unsubscribeHere: async () => {},
  };
}
