/* Phone notifications: what the server sends, the service worker shows and Settings offers. Shared by all three, so it
   stays plain data. What each says and when is decided here and in functions/src/push/. Never a word about winning or
   losing (results wait to be watched), and never an invitation to bet. */

export const PUSH_KINDS = ['oddsChanged', 'results', 'betsRevealed', 'playoffs'] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

/** which of them a member wants on this device; all of them once notifications are on */
export type PushChoices = Record<PushKind, boolean>;
export const ALL_PUSH_KINDS: PushChoices = {oddsChanged: true, results: true, betsRevealed: true, playoffs: true};

/** What a notification carries. `path` is a place in the app, never an address. A newer one with the same `tag` takes the
    older one's place. */
export interface PushMessage {
  /** `test`: the one sendTestPush asks for */
  kind: PushKind | 'test';
  title: string;
  body: string;
  tag: string;
  path: PushPath;
  /** the number on the app's icon: results not watched yet. Absent: leave it as it is */
  badge?: number;
}
export type PushPath = {screen: 'result'} | {screen: 'bets'} | {screen: 'standings'} | {screen: 'bracket'};

/** What travels: the message itself, for the service worker (event.data.json()), and the same again in the words of
    Declarative Web Push, which an iPhone from iOS 18.4 on shows by itself, without the service worker. */
export interface PushPayload extends PushMessage {
  web_push: 8030;
  app_badge?: number;
  notification: {title: string; body: string; tag: string; lang: 'en'; silent: true; navigate: string};
}
/** The address a tap on such a notification opens: the app reads `open` from its own address. */
export const pushAddress = (siteUrl: string, {screen}: PushPath): string => `${siteUrl}?open=${screen}`;
/** The place an address names, or null. */
export function pathFromAddress(search: string): PushPath | null {
  const screen = new URLSearchParams(search).get('open');
  return screen === 'result' || screen === 'bets' || screen === 'standings' || screen === 'bracket' ? {screen} : null;
}

/** A device as the browser describes it (PushSubscription.toJSON()), under an id the phone keeps for itself. */
export interface PushDevice {
  deviceId: string;
  endpoint: string;
  keys: {p256dh: string; auth: string};
  choices: PushChoices;
  /** IANA, for the hours nobody should be woken: "America/New_York" */
  timeZone: string;
}

/* Calls (functions/src/index.ts, src/app/hubSource.ts):
     savePushDevice(PushDevice) -> {}             also renews one that changed; sent again at each launch
     removePushDevice({deviceId}) -> {}
     sendTestPush({deviceId}) -> {}               "Notifications are on", to that device only
     The first and the last answer `failed-precondition` while the server does not send; a test also `not-found` when
     the device is unknown or its browser has let go of it, and `unavailable` when the push service did not take it.
   The public half of the sending key: Firestore `config/push` {publicKey: string}, read by members. Absent: the server
   does not send yet, and Settings does not offer it.
   Devices: Firestore `pushDevices/{memberId}/devices/{deviceId}`, the server's alone. */
