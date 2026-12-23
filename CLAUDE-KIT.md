# The base: how every app made from it works

The kit this app was started from, copied in whole: sports-hub is standalone and pulls nothing from another
repository. App-specific notes go in CLAUDE.md.

Svelte 5 (runes; class arrays, `{@attach}`, `onclick`; no `class:`, `use:`, `on:`, `export let`) + strict TypeScript +
Vite, three.js for 3D, Firebase for optional sign-in and sync. Node 24. Name things verbosely
(“wait_until_obs_is_saved”, not “wait”); fail fast with explicit errors; extract a pattern on its second copy.

## Audience: iPhone, from the Home Screen

Every app runs from Safari's Add to Home Screen icon (standalone, offline-capable) on an iPhone. Design, test and fix for
that first: the SE (375×667, and 320×568 with Display Zoom), the base model (393×852), the Pro (402×874) and the Pro
Max (440×956) (`IPHONES` in `test/support/app.js`). Keep taps and motion at 60 fps on a phone GPU and battery: small first bundle, heavy code lazy
(three.js loads with the first 3D scene, Firebase with sign-in). Press states use `:active`; `:hover` only inside
`@media (hover: hover)`, which an iPhone never matches (a tap would leave it stuck).

Desktop second: a window wider and taller than any iPhone (`DESKTOP` in `test/support/app.js`) shows the app as a
centered column `--app-column-width` wide, the phone layout unchanged inside; fixed parts keep to it with
`--app-inline-inset` (`kit.css`). Escape closes the top sheet, else goes back; a mouse gets hover. `mobile.js` checks
the column like a phone.

## The screen's edges

- Top: the app draws under the status bar (`black-translucent`, white text: themes stay dark). iOS 26 also draws a soft
  blur under a Home Screen app's status bar, a little below the inset, that no page can turn off. Nothing readable or
  tappable goes above `--top-clear` (`--safe-top` + `--status-bar-clearance`). Screens scroll under a frosted `TopBar`;
  an immersive screen gets a scrim instead (`Screen.svelte`).
- Bottom: nothing tappable that stays put goes below `--bottom-clear` (the home indicator); scrolling content fades out
  above it. Sheets also rise above the keyboard (`--keyboard-inset`, `keyboard.ts`).
- Height: screen-tall boxes use `var(--screen)`, never `vh`/`svh`/`dvh`, and `html`/`body` never clip: on the Home
  Screen WebKit can report a viewport short by the top inset and leave a dead strip at the foot (bug 301108; the fix is
  in `kit.css`).
- Zoom: pinch zoom stays on, so every field's text is 16 px or more (iOS zooms into a smaller one and stays there).
- Text size: type follows the iPhone's own setting up to 135% (`--pt` in `kit.css`, which every font token is made of).
  A box whose height holds text is `calc(46 * var(--pt))`, container queries are in `em`, and a figure limited by its
  box's width is `min(1em, 25cqi)`.
- Tests: `mobile.js` (usual and largest text) fails text off the side, a control under either edge, under 44 px, off screen or clipped, a field under 16 px, and a
  page that scrolls sideways or clips its root. In Chromium the insets are stand-ins set by `newPhonePage`.

## Layers

- `src/model/`: the app's rules. Pure functions over plain data (no runes, DOM, UI or SDKs); Node imports it directly
  (`test/model.js`), so erasable TypeScript only and `.ts` extensions in imports.
- `src/app/`: state and the changes a tap makes (saves, haptics, navigation). Never imports `ui/`.
- `src/ui/`: `screens/`, `sheets/` (opened only through `src/ui/sheets/index.ts`), `parts/`, `scenes/` (2D and 3D).
  Components render and wire events; a rule written in a component gets copied and drifts.
- `src/kit/`: the same in every app, app-agnostic (never imports `app/`, `ui/` or `model/`; `app.config.ts` aside).
  Fix kit bugs here.
- One door per SDK: three.js only in `src/kit/stage/` and `src/ui/scenes/`; Firebase only in `src/kit/backend/firebase.ts`
  and `firebaseLive.ts` beside it, which holds the Realtime Database and loads when something live is first watched (the
  page preloads the first once it is set up: `preloadBackendPlugin`)
  (screens reach sign-in through `src/app/account.ts`). `eslint.config.js` enforces the layers; `test/conventions.js`
  the house rules ESLint can't see. Files stay under 400 lines (ESLint `max-lines`): split a part out.
- Identity: `app.config.ts` (name, slug, colors, Firebase config) feeds the page head, manifest, launch screens, icons,
  storage keys and the service worker's cache (`scripts/app-shell.js`). Look: `src/styles/theme.css` tokens only;
  components never write a raw color, curve, font size or radius. Shared component looks: `src/styles/components.css`.

## The kit

- Screens: `createNavigator()` (`navigation.svelte.ts`) is a stack; `App.svelte` renders `navigator.current`.
  `push`/`pop` are View Transitions (slide in, slide back; reduced motion: a 150 ms cross fade); a state change that
  belongs to the move goes in their `alongside` callback so it lands in the new screen. `Screen.svelte`: a scrolling
  screen with `largeTitle` that moves into the bar, `onback` (also a swipe right: Home Screen apps
  have no browser back), `sections` (a swipe turns between the views of the screen's own tab strip; an app's tab bar is only
  ever tapped). A swipe may start on a button, which is then not pressed; a field, a sideways scroller or anything with
  its own `touch-action` keeps its drags, or `immersive` for full-bleed 3D. The focus moves along (`screenFocus.ts`): to the new screen's h1
  (every `Screen` has one: `title`, unseen without `largeTitle`), and back to the control that opened a closed one; a
  change that is neither push nor pop goes through `swapScreen`.
- Sheets: `openSheet(title, Component, props)` (`sheets.svelte.ts`), or a loader `() => import(...)` for a heavy sheet.
  A sheet component gets `close` (`SheetProps`). They stack; close by button, dim, Escape or a flick down. An open sheet
  holds the focus (its title, or a field that focuses itself), the page behind is inert, and closing gives focus back.
- Saves: `persisted(name, version, normalize)` (`persisted.svelte.ts`): a deep `$state` saved on every change under
  `<slug>.<name>.v<version>`, synced to the account when signed in (newest copy wins). `normalize` never throws: it
  turns any saved value (older shape, another device's, garbage) into a valid one. A new shape gets a new version and
  reads the old key in its `normalize`; never rename a saved field. Never `localStorage` directly.
- Time: anything the app waits on by itself uses `afterPaced`/`paced` (`pace.svelte.ts`) so tests can run it fast or
  hold it still (`pace.scale`); no bare `setTimeout` in `app/` or `ui/`.
- Feedback: no toasts; say things where they happened (a line in the sheet or screen). `haptic()` (`haptics.ts`, iOS 18+ switch
  trick, best effort) for toggles, deletes, snaps.
- Offline and deploys: `public/sw.js` precaches the whole build (lazy chunks too) and launches offline. Users get the
  latest deploy whenever it costs them nothing (`update.ts`): at launch, on every return to the app, and while it sits
  open untouched; never with a sheet open, a field focused, right after a tap, or while a guard says no
  (`addReloadGuard`: sync vetoes it mid sign-in). Nothing is lost: saves are written on every change and the
  account's copy catches up after the reload, and the reload lands on the same screen (`onReloadForNewBuild`). State
  that must survive one lives in `persisted()`, never only in memory. A launch whose own script or styles never came
  (a dropped connection) has nothing running to notice: a few lines in `index.html` say so and load the page again.
- Add to Home Screen: a first visit in iPhone Safari opens `HomeScreenGuide.svelte` once (a miniature iPhone acting out
  each tap with the app's own icon and name); Settings reopens it anywhere but on Android, where
  `addThisApp` opens Chrome's own question. `platform.ts` tells a page inside another app (`isInAppBrowser`: Google
  signs nobody in there) from a real browser. Give it a
  `preview` of the app's first screen.
- Notifications: `push.ts` says whether this device can have them and why not (`devicePush.support`), asks (only inside a
  tap), makes, renews and ends its address, and clears shown ones and the icon's number. `public/sw.js` shows whatever
  arrives, readable or not (Safari ends a subscription that shows nothing), and leads only to `notificationPlaces` in
  `app.config.ts`. What must happen before a sign-out goes in `onBeforeSignOut`.
- Icon and launch screens: `brand/icon.svg` is the art (full bleed, square; iOS rounds it). `npm run assets` renders
  `public/icons/` and a launch screen per iPhone into `public/splash/`; `test/assets.js` fails when they are stale or
  missing, or when the config breaks a rule (short name over 12 characters, a light background under white status text).
  Art beyond an SVG (CSS, filters, the app's fonts): an optional brand/icon.html replaces `icon.svg` (a full-bleed
  square page) and an optional brand/splash.html the default launch screen (laid out in `vw`/`vh`, rendered at every
  iPhone's size). brand/link-preview.html is the picture a chat shows for the shared link (1200×630, rendered beside the
  icons); its title and line are `linkPreview` in `app.config.ts`, and `siteUrl` there makes the card's addresses, the
  only absolute ones in the build (`linkPreviewTags` in `scripts/app-shell.js`). They open from their file, so `../node_modules/@fontsource/…woff2` and
  `../public/icons/icon-512.png` work; a font that fails to load fails the run (`scripts/assets.js`).
- Fonts: system fonts by default. A custom one: `npm i @fontsource/<family>`, then one `@font-face` per weight in the
  app's CSS with only the latin woff2, e.g. `src: url('@fontsource/x/files/x-latin-400-normal.woff2') format('woff2')`
  and `font-display: swap` (every supported Safari reads woff2: the package's own CSS would only add files). The build
  preloads every woff2 (`preloadFontsPlugin`) and the service worker precaches it.

## Motion

Every tap that changes the screen animates, and everything it changes is covered by motion: `taps.js` taps every
kind of control in the scenes of `test/support/scenes.js` and fails on a static change (add a scene for each new screen, sheet
or state). Reduced motion: nothing moves, fades ≤150 ms (`motion.js`). Use `animate`/`arrive`/`viewTransition`
(`src/kit/motion.ts`) and `popIn`, `popOut`, `rise`, `fold`, `reorder`, `pulse`, `reveal`, `slideOnResize`
(`src/kit/transitions.ts`). Svelte transitions are local: one inside a block created with its parent needs `|global`.
Something that disappears gets an exit, or what it leaves behind jumps. Every button gets a press pulse
(`installPressFeedback`); it never counts as the tap's animation.

## 2D and 3D scenes

A scene is one file in `src/ui/scenes/` whose default export is a `SceneFactory` (`src/kit/stage/scene.ts`): it builds
on `context.canvas`, draws in `frame()` (return true to keep animating, false to sleep until `invalidate()`), follows
`pointer()`, frees everything in `dispose()`. Show it with `<Stage scene={() => import('../scenes/x.ts')} label=… />`:
the stage sizes the canvas (pixel ratio capped at 2), pauses while hidden or off screen, runs no loop under reduced
motion, disposes with its screen, and shows `fallback` when WebGL is missing. 3D: `createThreeRenderer` (`three.ts`),
which draws again when iOS has taken the GPU's memory back
(await it: the renderer is a task of its own, so making a scene never blocks a tap for long);
`src/ui/scenes/` holds the app's own. Colors come from theme tokens (`cssColor`). Tests run WebGL in
software (SwiftShader), so keep test scenes modest. `stage.js` checks the lifecycle.

## Room to be extraordinary

The kit keeps the floor high (motion, edges, offline, tests) so an app's effort can go into what makes it memorable.
What it makes cheap, for when a moment earns it:

- Physical motion: `spring()` (`spring.ts`) turns a damped spring, with a gesture's release velocity, into an easing for
  `animate()`; `draggable()` (`gesture.ts`) follows a finger with axis lock and velocity (swipeable rows, card stacks,
  sliders, anything thrown).
- Continuity: View Transitions with shared elements: the same `view-transition-name` on both ends of a push morphs one
  into the other (`titleTransitionName` on `Screen.svelte`; a hero canvas into a full-screen scene).
- Rendering beyond CSS: the `Stage` runs canvas 2D, three.js (shaders, particles, post-processing) or anything that
  draws on a canvas, paced and freed for you. CSS scroll-driven animations, `@property` and `@starting-style` work in
  Safari 18+; give each a still fallback.

None of it is required, and the starter's uses are examples, not a style. Each app finds its own idea of extraordinary
with the owner (the impeccable plugin's commands, e.g. overdrive, read PRODUCT.md and DESIGN.md); one focused moment
per screen beats several competing ones, and it must hold 60 fps on an iPhone with a fallback where support is partial.

## Tests

`test/*.js`, one suite per file, plain Node scripts run by `node --test`. `npm test` runs all; `npm run test:quick` all
but the three that visit every scene (`taps.js`, `motion.js`, `mobile.js`); `node test/x.js` one (`CRAWL_SCENES=game,slip`
for a few scenes). Playwright files open the test build
(`vite build --mode test`, built once by `test/support/setup.js`) with `newPhonePage` and `open()` from
`test/support/app.js` (animations 10× fast; `setAnimationSpeed(page, 1)` where motion is measured) and reach every
module's exports through `window.T` (`T.navigator`, `T.pace`). A suite that never looks at a 3D scene launches with
`launch({webgl: false})` (stages show their fallback; much lighter on CI); the three above go without it too, but for the
few `WEBGL_SCENES` with a control only 3D shows, one page at a time: software 3D is one GPU for all pages. A scene costs
nine page layouts and a look by two crawls: add one for a control, part or state no other scene shows, not for other
words in the same parts. Sign-in and sync run against
`test/support/firebase.js`, an in-memory Firebase with failure switches (refused or hanging writes, a slow server, a
failing popup or sign-out). Wait on what the page shows, not a fixed time. A new test file goes in a group in
`test/support/groups.js` (one in none fails CI); keep the jobs' times even. `test/docs.js` fails when a doc names a file or identifier that no longer exists: changing a path, name or rule
documented here, in CLAUDE.md or README, fix the doc in the same change.

## Workflow

- Gate: `npm run check` (lint, format, types, build at once) and `npm test`. CI runs both.
- Work on a branch (agents: a git worktree under .claude/worktrees/, ignored by git, ESLint and Prettier; run
  `npm ci` in a fresh one). Open a PR to `main`; never push to `main` directly. Edited files are Prettier-formatted by a
  hook (`.claude/hooks/`); the gate commands run without asking (`.claude/settings.json`).
- A PR by the repository owner, from this repo and not a draft, merges itself once CI passes (`auto-merge.yml`: merges
  exactly the commit CI tested, deletes the branch, then starts `warm-caches.yml` and runs `deploy-site.yml`). Keep a PR a draft to hold it. A conflict
  fails the merge: rebase on `main` and push again.
- CI (`ci.yml`): `check` lints and builds; `test` runs the jobs of `test/support/groups.js` side by side; `server` runs
  what `test:emulators` does on two runners: a rehearsed season on one, the server's tests and the rules on the other.
  `warm-caches.yml` keeps the `node_modules`, Chromium and emulator caches warm on `main`. `deploy-site.yml` publishes the
  site after each merge, unless the server or the rules changed: then it fails, and `npm run deploy:server` puts out both
  (BACKEND.md).
- Sign-in and sync: off until `firebase.apiKey` is set; the owner's steps are in BACKEND.md.
