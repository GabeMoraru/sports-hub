# Turning on sign-in and sync

Off by default: with an empty `firebase.apiKey` in `app.config.ts` the app saves on the device only and Settings offers
no sign-in. Turned on, a signed-in user's saves follow them to every device: each `persisted()` value
(`src/kit/persisted.svelte.ts`) is one Firestore document, `users/<uid>/docs/<storage key>` = `{updatedAt, j}`, and the
newer copy wins, whole (`src/kit/backend/cloud.svelte.ts`). Firebase is loaded only when needed and lives in one file,
`src/kit/backend/firebase.ts`.

## Why Firebase (and when Supabase instead)

These apps are free passion projects for friends and family, used in bursts. Firebase's free Spark plan never pauses an
idle project, and Google sign-in is one switch. Supabase's free projects pause after about a week without traffic and
must be restored by hand, which is wrong for an app opened once a month. Choose Supabase only when an app's data is
truly relational (joins, SQL queries, reports across users); then replace `src/kit/backend/firebase.ts` and
`firestore.rules` behind the same `SyncBackend` interface (`src/kit/backend/backend.ts`).

## Steps (the owner's, once per app)

1. **Project.** [console.firebase.google.com](https://console.firebase.google.com) › Add project (Spark plan, no
   Analytics needed). Then Build › Firestore Database › Create database (production mode, a region near you).
2. **Web app.** Project settings › Your apps › Web (`</>`), no Hosting. Copy `apiKey`, `authDomain`, `projectId` and
   `appId` into `firebase` in `app.config.ts`. The config is not a secret: `firestore.rules` decides who reads what.
3. **Google sign-in.** Build › Authentication › Sign-in method › Google › Enable. Under Settings › Authorized domains,
   add the domain the app is served from.
4. **Rules.** `firebase login`, `firebase use --add` (pick the project), then `firebase deploy --only firestore:rules`.
   Check them first with `npm run test:rules` (needs Java for the emulator).
5. **The sign-in domain (read before shipping).** A Home Screen app refuses popups, so it signs in by redirect, and
   Safari blocks the third-party storage a redirect through `<project>.firebaseapp.com` needs. The sign-in helper must
   be served from the app's own site at `/__/auth/` on the domain root, and `authDomain` must be that site. A GitHub
   Pages project site (`<user>.github.io/<repo>/`) cannot serve the domain root, so pick one:
   - **A custom domain on GitHub Pages (recommended).** Buy one (Porkbun), point it at GitHub Pages (Settings › Pages ›
     Custom domain; add `public/CNAME`), set `authDomain` to it, copy the helper's files
     from `https://<project>.firebaseapp.com/__/auth/<file>` (`handler, handler.js, iframe, iframe.js, experiments.js`)
     and `https://<project>.firebaseapp.com/__/firebase/init.json` to the same paths under `public/`, and add
     `https://<domain>/__/auth/handler` to the OAuth client's Authorized redirect URIs (Google Cloud console ›
     APIs & Services › Credentials). The service worker never caches `/__/`. Refresh the helper if sign-in breaks after
     a Firebase SDK update.
   - **Firebase Hosting, when there is no domain.** Hosting serves the helper itself: set `authDomain` to
     `<project>.web.app`, add `https://<project>.web.app/__/auth/handler` as an Authorized redirect URI, and deploy
     `dist/` there (`firebase init hosting:github` sets up a deploy workflow and its secret) instead of GitHub Pages.
6. **Try it.** On the Mac, `firebase emulators:start` and open the dev server over Wi-Fi (`http://<mac>.local:5173`): it
   talks to the emulators under a `demo-` project and can never touch production. Then deploy and sign in from the
   Home Screen app on an iPhone.

## Rules of the road

- Screens reach sign-in only through `src/app/account.ts`; only `src/kit/backend/firebase.ts` imports Firebase
  (`eslint.config.js` enforces both).
- A connection failure is quiet and retried; a refused write keeps the change on the device and says so once.
- Sign-out asks first if changes have not reached the account, then forgets the device's copy and Firestore's cache.
- Tests use the in-memory stand-in `test/support/firebase.js`, never a real project.
