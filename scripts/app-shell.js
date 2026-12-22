// The Home Screen app's shell, made from app.config.ts at build time so a new app changes one file:
// - index.html: <title>, description, theme color, the first-paint background, Home Screen title, and one
//   apple-touch-startup-image per iPhone screen (without one iOS launches to white)
// - the card a chat shows for the shared link: the only absolute URLs in the build, from app.config.ts siteUrl (chats
//   ignore relative ones). The same build on another address still points its card at siteUrl.
// - manifest.webmanifest
// - the service worker's cache name, the app's name and the screens a notification may open (public/sw.js reads them from
//   sw-config.js)
// IPHONE_SCREENS is shared with scripts/assets.js, which renders the launch screens these tags name.
// preloadFontsPlugin: the built page preloads the app's own font files (nothing for an app on system fonts).
// preloadBackendPlugin: with Firebase set up, the page also preloads its code.

/** Every iPhone screen iOS 26 runs on, in points (portrait). Test sizes for layout live in test/mobile.js. */
export const IPHONE_SCREENS = [
  {widthPoints: 375, heightPoints: 667, pixelRatio: 2}, // SE (2nd, 3rd)
  {widthPoints: 375, heightPoints: 812, pixelRatio: 3}, // 11 Pro, 12 mini, 13 mini
  {widthPoints: 390, heightPoints: 844, pixelRatio: 3}, // 12, 13, 14, 16e
  {widthPoints: 393, heightPoints: 852, pixelRatio: 3}, // 14 Pro, 15, 15 Pro, 16
  {widthPoints: 402, heightPoints: 874, pixelRatio: 3}, // 16 Pro, 17, 17 Pro
  {widthPoints: 414, heightPoints: 896, pixelRatio: 2}, // 11
  {widthPoints: 414, heightPoints: 896, pixelRatio: 3}, // 11 Pro Max
  {widthPoints: 420, heightPoints: 912, pixelRatio: 3}, // Air
  {widthPoints: 428, heightPoints: 926, pixelRatio: 3}, // 12 Pro Max, 13 Pro Max, 14 Plus
  {widthPoints: 430, heightPoints: 932, pixelRatio: 3}, // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  {widthPoints: 440, heightPoints: 956, pixelRatio: 3}, // 16 Pro Max, 17 Pro Max
];
export const splashFileNameOf = ({widthPoints, heightPoints, pixelRatio}) =>
  `${widthPoints}x${heightPoints}@${pixelRatio}x.jpg`;
const splashMediaQueryOf = ({widthPoints, heightPoints, pixelRatio}) =>
  `(device-width: ${widthPoints}px) and (device-height: ${heightPoints}px) and (-webkit-device-pixel-ratio: ${pixelRatio}) and (orientation: portrait)`;

/** the shared link's picture, in public/icons/: scripts/assets.js renders it. 1.91:1 is what chats show uncropped. */
export const LINK_PREVIEW = {fileName: 'link-preview.jpg', widthPixels: 1200, heightPixels: 630};

const escapeHtml = (text) =>
  String(text).replace(/[&<>"]/g, (character) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[character]);

/** the manifest Safari and Chrome read when the app is added to the Home Screen */
export function manifestOf(appConfig) {
  return {
    name: appConfig.name,
    short_name: appConfig.shortName,
    description: appConfig.description,
    start_url: './',
    scope: './',
    display: 'standalone',
    orientation: 'portrait',
    background_color: appConfig.backgroundColor,
    theme_color: appConfig.backgroundColor,
    icons: [
      {src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any'},
      {src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any'},
      {src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
    ],
  };
}

/** Open Graph tags: iMessage, WhatsApp, Messenger, Discord and Slack all read them; X wants its own card type */
export function linkPreviewTags(appConfig) {
  const {siteUrl, linkPreview} = appConfig;
  if (!/^https:\/\/[^/]+\/(.*\/)?$/.test(siteUrl))
    throw new Error('app.config.ts siteUrl: a full https:// address that ends in a slash');
  const properties = {
    'og:type': 'website',
    'og:site_name': appConfig.name,
    'og:title': linkPreview.title,
    'og:description': linkPreview.description,
    'og:url': siteUrl,
    'og:image': new URL('icons/' + LINK_PREVIEW.fileName, siteUrl).href,
    'og:image:type': 'image/jpeg',
    'og:image:width': LINK_PREVIEW.widthPixels,
    'og:image:height': LINK_PREVIEW.heightPixels,
    'og:image:alt': linkPreview.imageAlt,
  };
  return [
    ...Object.entries(properties).map(([name, value]) => `<meta property="${name}" content="${escapeHtml(value)}" />`),
    `<meta name="twitter:card" content="summary_large_image" />`,
  ];
}

/** Vite plugin, builds only: index.html preloads every font file the build emits, so the first paint already has the
    app's faces instead of a fallback that swaps a moment later (the stylesheet alone finds them only once parsed). */
export function preloadFontsPlugin() {
  return {
    name: 'preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (_html, {bundle}) =>
        Object.keys(bundle ?? {})
          .filter((fileName) => fileName.endsWith('.woff2'))
          .map((fileName) => ({
            tag: 'link',
            attrs: {rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: `./${fileName}`},
            injectTo: 'head',
          })),
    },
  };
}

/** code only an app with Firebase loads, whatever the bundler named its file */
const isFirebaseChunk = (chunk) =>
  chunk.type === 'chunk' && chunk.moduleIds.some((id) => /\/node_modules\/@?firebase\//.test(id));

/** Vite plugin, builds only: with Firebase set up, every launch needs its code, which the browser would find only once the
    entry has run and asked for it. The page names it, and `alsoNeeded` (source files loaded with it), so all of it comes
    down at once. The Realtime Database's part waits: only live boards ask for it. */
export function preloadBackendPlugin(appConfig, alsoNeeded = []) {
  const wanted = ['/src/kit/backend/firebase.ts', ...alsoNeeded];
  return {
    name: 'preload-backend',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, {bundle = {}, chunk: entry}) {
        if (!appConfig.firebase.apiKey) return [];
        const files = new Set();
        const add = (fileName) => {
          if (files.has(fileName) || fileName === entry?.fileName || entry?.imports.includes(fileName)) return;
          files.add(fileName);
          bundle[fileName]?.imports?.forEach(add);
        };
        for (const source of wanted) {
          const found = Object.values(bundle).find(
            (chunk) => chunk.type === 'chunk' && chunk.moduleIds.some((id) => id.endsWith(source)),
          );
          if (!found) throw new Error(`preloadBackendPlugin: no chunk holds ${source}`);
          add(found.fileName);
        }
        return [...files].map((fileName) => ({
          tag: 'link',
          attrs: {rel: 'modulepreload', crossorigin: '', href: `./${fileName}`},
          injectTo: 'head',
        }));
      },
    },
  };
}

/** Vite plugin: fills index.html's <!-- app-shell --> and serves/emits the manifest and the worker's config. */
export function appShellPlugin(appConfig) {
  if (!/^[a-z0-9-]+$/.test(appConfig.slug)) throw new Error('app.config.ts slug must be lowercase-dashed');
  if (appConfig.shortName.length > 12)
    throw new Error('app.config.ts shortName: 12 characters at most (iOS truncates)');
  const workerConfig = (precacheFiles) =>
    Object.entries({
      CACHE_NAME: appConfig.slug,
      PRECACHE_FILES: precacheFiles,
      APP_NAME: appConfig.name,
      NOTIFICATION_PLACES: appConfig.notificationPlaces,
    })
      .map(([name, value]) => `self.${name} = ${JSON.stringify(value)};\n`)
      .join('');
  const generatedFiles = {
    'manifest.webmanifest': JSON.stringify(manifestOf(appConfig), null, 2),
    // the dev server registers no worker; this copy only keeps the URL answering
    'sw-config.js': workerConfig([]),
  };
  const headTags = [
    `<title>${escapeHtml(appConfig.name)}</title>`,
    `<meta name="description" content="${escapeHtml(appConfig.description)}" />`,
    ...linkPreviewTags(appConfig),
    `<meta name="theme-color" content="${appConfig.backgroundColor}" />`,
    `<meta name="apple-mobile-web-app-title" content="${escapeHtml(appConfig.shortName)}" />`,
    // the app's own color from the first paint: a Home Screen launch shows no white frame before the stylesheet
    `<style>html{background:${appConfig.backgroundColor}}</style>`,
    ...IPHONE_SCREENS.map(
      (screen) =>
        `<link rel="apple-touch-startup-image" media="${splashMediaQueryOf(screen)}" href="./splash/${splashFileNameOf(screen)}" />`,
    ),
  ].join('\n    ');
  return {
    name: 'app-shell',
    transformIndexHtml: (html) => {
      if (!html.includes('<!-- app-shell -->')) throw new Error('index.html lost its <!-- app-shell --> marker');
      return html.replace('<!-- app-shell -->', headTags);
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const fileName = request.url?.split('?')[0].split('/').pop();
        if (!fileName || !(fileName in generatedFiles)) return next();
        response.setHeader('content-type', fileName.endsWith('.js') ? 'text/javascript' : 'application/manifest+json');
        response.end(generatedFiles[fileName]);
      });
    },
    generateBundle(_options, bundle) {
      this.emitFile({type: 'asset', fileName: 'manifest.webmanifest', source: generatedFiles['manifest.webmanifest']});
      // with the backend off (no Firebase config) its chunk is never loaded: no need to download it for offline use
      const backendOff = !appConfig.firebase.apiKey;
      const precacheFiles = Object.keys(bundle).filter(
        (fileName) => fileName.startsWith('assets/') && !(backendOff && isFirebaseChunk(bundle[fileName])),
      );
      this.emitFile({type: 'asset', fileName: 'sw-config.js', source: workerConfig(precacheFiles)});
    },
  };
}
