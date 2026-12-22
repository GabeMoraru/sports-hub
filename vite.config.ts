import {svelte} from '@sveltejs/vite-plugin-svelte';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import appConfig, {type AppConfig} from './app.config.ts';
import {appShellPlugin, preloadBackendPlugin, preloadFontsPlugin} from './scripts/app-shell.js';

/** the build of an app with this configuration: test/build.js builds the app without its Firebase too */
export const viteConfigOf = (appConfig: AppConfig) =>
  defineConfig({
    plugins: [
      svelte(),
      appShellPlugin(appConfig),
      preloadFontsPlugin(),
      preloadBackendPlugin(appConfig, ['/src/app/firebaseSource.ts']),
    ],
    // Firestore's regex engine (re2js, ~46 kB gzipped) serves only pipeline queries, which the kit never runs
    resolve: {
      alias: [
        {find: /^re2js$/, replacement: fileURLToPath(new URL('./src/kit/backend/re2js-stub.ts', import.meta.url))},
      ],
    },
    // relative URLs: GitHub Pages serves the app under /<repository>/
    base: './',
    // the live preview over Wi-Fi on an iPhone: http://<mac>.local:5173
    server: {allowedHosts: ['.local']},
    // Firebase is imported lazily; pre-bundled so the dev server doesn't reload on the first sign-in
    optimizeDeps: {include: ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/database', 'three']},
    // three.js and Firebase are lazy chunks over the default warning size
    build: {target: ['es2022', 'safari18', 'chrome120'], chunkSizeWarningLimit: 800},
  });

export default viteConfigOf(appConfig);
