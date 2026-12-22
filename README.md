# Sports Hub

A base for iPhone Home Screen web apps: Svelte 5, Vite and TypeScript, with three.js for 3D, optional Firebase sign-in
and sync, a motion system whose every tap is tested to animate, and a CI that merges a passing PR by itself.
Started from a copy of base-ios-web-app; standalone since. Published to Firebase Hosting.

## What you get

- **Home Screen first**: safe areas at both edges (status bar blur, home indicator, keyboard), the WebKit full-height
  fix, launch screens for every iPhone, an icon pipeline, offline launch, and reload onto a new deploy.
- **Add to Home Screen guide**: a miniature iPhone acting out each tap with the app's own icon and name, offered once.
- **Screens and sheets**, iOS style: a navigation stack with View Transitions and swipes back and between sections, large titles that
  move into a frosted bar, stacking bottom sheets you can flick away, haptics.
- **2D and 3D scenes**: a `Stage` that runs a canvas 2D or three.js scene, sizes it, pauses it, and frees it.
- **Saves**: device saves per app, synced to a Google account when Firebase is configured (BACKEND.md).
- **Guard rails**: layered imports, house rules, docs that can't go stale, and tests that crawl every tap.

## Development

```sh
npm ci && npm run test:install   # dependencies + Playwright's Chromium
npm run dev                      # dev server (?fresh forgets this app's saves); on an iPhone: http://<mac>.local:5173
npm run check                    # ESLint, Prettier, svelte-check, production build, at once
npm test                         # every test/*.js; one: node test/taps.js
npm run test:quick               # all but the three that visit every scene
npm run assets                   # icons, launch screens and the link's picture from brand/ and app.config.ts
```

| Path                            | What                                                                        |
| ------------------------------- | --------------------------------------------------------------------------- |
| `app.config.ts`                 | the app's identity: name, slug, colors, Firebase config                     |
| `src/main.ts`, `src/App.svelte` | entry and shell (the current screen, sheets)                                |
| `src/model/`                    | the app's rules, pure (Node-testable)                                       |
| `src/app/`                      | state and the changes a tap makes                                           |
| `src/ui/`                       | `screens/`, `sheets/`, `parts/`, `scenes/`                                  |
| `src/kit/`                      | the base: navigation, sheets, motion, stage, saves, backend, offline, guide |
| `src/styles/`                   | the look: `theme.css` tokens, `components.css`                              |
| `brand/`, `public/`             | icon art; generated icons, launch screens, the service worker               |
| `scripts/`                      | shell plugin, assets, parallel check, rehearsal with tonight's games        |
| `test/`                         | Playwright and Node suites; `support/` harness, scenes, CI groups           |

Changes land through pull requests: CI runs `npm run check` and the tests in parallel jobs; a passing PR by the owner
merges itself, and the site goes out with it. A change to the server waits for `npm run deploy:server`, which puts out both
(BACKEND.md).
Agents: CLAUDE.md (and CLAUDE-KIT.md, which it imports).
