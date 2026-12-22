/* The app's identity, in one place. Read by vite.config.ts (page title, manifest, launch screens), scripts/assets.js
   (icons and launch screens), the Add to Home Screen guide, the service worker's cache name and the sync
   backend's storage keys (src/kit/backend/cloud.svelte.ts).
   Plain data, erasable TypeScript only: Node imports this file directly (scripts, tests, CI).
   `npm run create-app` rewrites it for a new app; after changing colors, the name or brand/ run `npm run assets`. */

export interface AppConfig {
  /** full name: the launch screen, the share sheet, the manifest */
  name: string;
  /** under the Home Screen icon: 12 characters at most or iOS truncates it */
  shortName: string;
  /** one sentence: the page description and the manifest */
  description: string;
  /** where the app lives, ending in a slash: the link members share and its card in a chat. Everything else in the build
      is relative, so it still runs at any address */
  siteUrl: string;
  /** the card a chat shows for the link: iMessage shows only the title, under the picture (brand/link-preview.html) */
  linkPreview: {title: string; description: string; imageAlt: string};
  /** lowercase letters, digits and dashes: the GitHub repository, the Pages path (/<slug>/), storage keys, caches */
  slug: string;
  /** the screen behind everything from the first paint: the launch screen, the manifest, the html background. The
      status bar draws white text over it (black-translucent), so keep it dark. */
  backgroundColor: string;
  /** the launch screen's name and the accent the theme starts from (src/styles/theme.css reads its own copy) */
  accentColor: string;
  /** the screens a notification may open, by name: public/sw.js opens no others (src/model/push.ts `PushPath`) */
  notificationPlaces: string[];
  /** Firebase web config (not a secret: firestore.rules decide who reads what). Empty apiKey = no sign-in, saves stay
      on the device. See BACKEND.md. */
  firebase: {apiKey: string; authDomain: string; projectId: string; appId: string; databaseURL?: string};
}

const config: AppConfig = {
  name: 'Sports Hub',
  shortName: 'Sports Hub',
  description: 'A no-money sportsbook for friends and family.',
  siteUrl: 'https://sports-hub-club.web.app/',
  linkPreview: {
    title: 'Sports Hub: real odds, no money',
    description: 'A sportsbook for friends and family. Everyone gets 1,000 chips a week.',
    imageAlt: 'A split-flap odds board that reads “You vs everyone”',
  },
  slug: 'sports-hub',
  backgroundColor: '#20254a',
  accentColor: '#ffc928',
  notificationPlaces: ['result', 'bets', 'standings', 'bracket'],
  firebase: {
    apiKey: 'AIzaSyD3xEjSknelmhqkv9Ifo_YZkBaLchAiVTM',
    authDomain: 'sports-hub-club.web.app',
    projectId: 'sports-hub-club',
    appId: '1:592142560957:web:08ed02eec2fe2342de51d4',
    databaseURL: 'https://sports-hub-club-default-rtdb.firebaseio.com',
  },
};

export default config;
