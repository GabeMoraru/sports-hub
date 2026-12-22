import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';
import svelteConfig from './svelte.config.js';

/** An import a layer may not make, as a regex on the import path, with the reason ESLint prints. */
const forbid = (regex, message) => ({regex, message});
// Layers (CLAUDE.md "Layers"): model is pure, app owns state and never renders, ui renders, kit is app-agnostic.
// Heavy or platform SDKs stay behind one door each: three.js in the stage and scenes, Firebase in kit/backend.
const THREE_ONLY_IN_SCENES = forbid('^three', 'three.js lives in src/ui/scenes/ and src/kit/stage/ only (lazy chunk)');
const FIREBASE_ONLY_IN_BACKEND = forbid(
  '^firebase',
  'Firebase lives in src/kit/backend/firebase.ts and firebaseLive.ts only: use src/kit/backend/cloud.svelte.ts',
);
const layerRules = (...patterns) => ({'no-restricted-imports': ['error', {patterns}]});

export default ts.config(
  // public/__/ is Firebase's sign-in helper, copied as it is (BACKEND.md); .claude/worktrees/ holds agents' copies
  {
    ignores: [
      '.claude/skills/',
      'functions/lib/',
      'dist/',
      'node_modules/',
      'test-results/',
      'public/__/',
      '.claude/worktrees/',
    ],
  },
  {
    files: ['public/sw.js'],
    languageOptions: {
      globals: {
        ...globals.serviceworker,
        CACHE_NAME: 'readonly',
        PRECACHE_FILES: 'readonly',
        APP_NAME: 'readonly',
        NOTIFICATION_PLACES: 'readonly',
      },
    },
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  {
    languageOptions: {globals: globals.browser},
    rules: {
      // empty catches are deliberate: storage or a browser feature being unavailable is not an error
      'no-empty': ['error', {allowEmptyCatch: true}],
      '@typescript-eslint/no-unused-expressions': ['error', {allowShortCircuit: true, allowTernary: true}],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {caughtErrors: 'none', ignoreRestSiblings: true, argsIgnorePattern: '^_'},
      ],
      eqeqeq: ['error', 'always', {null: 'ignore'}],
      'no-console': ['error', {allow: ['warn', 'error']}],
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: {projectService: true, extraFileExtensions: ['.svelte'], parser: ts.parser, svelteConfig},
    },
  },
  {files: ['src/**/*.ts'], languageOptions: {parserOptions: {projectService: true}}},
  // type-aware rules that catch real bugs at little cost
  {
    files: ['src/**/*.ts', 'src/**/*.svelte'],
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': ['error', {ignoreVoid: true}],
      '@typescript-eslint/no-misused-promises': ['error', {checksVoidReturn: false}],
      '@typescript-eslint/prefer-includes': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      // small files: one job each. Split a file that grows past this (a part, a helper, a model module).
      'max-lines': ['error', {max: 400, skipBlankLines: true, skipComments: true}],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.svelte.ts'],
    rules: {'@typescript-eslint/no-unnecessary-type-assertion': 'error'},
  },
  // ---- layers
  {
    files: ['src/model/**'],
    rules: {
      ...layerRules(
        forbid(
          '(^|/)(app|ui|kit)/|^svelte|^three|^firebase',
          'model/ is pure: no state, DOM, UI or SDKs (Node imports it directly)',
        ),
      ),
      // the model's Maps and Sets are scratch space inside one computation, never state to observe
      'svelte/prefer-svelte-reactivity': 'off',
    },
  },
  {
    files: ['src/app/**'],
    rules: layerRules(
      forbid('(^|/)ui/', 'app/ never imports ui/: components call app/, not the reverse'),
      THREE_ONLY_IN_SCENES,
      FIREBASE_ONLY_IN_BACKEND,
    ),
  },
  {
    files: ['src/kit/**'],
    ignores: ['src/kit/stage/**', 'src/kit/backend/firebase.ts', 'src/kit/backend/firebaseLive.ts'],
    rules: layerRules(
      forbid('(^|/)(app|ui|model)/', 'kit/ is the same in every app: it never imports the app (app.config.ts aside)'),
      THREE_ONLY_IN_SCENES,
      FIREBASE_ONLY_IN_BACKEND,
    ),
  },
  {
    files: ['src/kit/stage/**'],
    rules: layerRules(forbid('(^|/)(app|ui|model)/', 'kit/ never imports the app'), FIREBASE_ONLY_IN_BACKEND),
  },
  {
    files: ['src/ui/**'],
    ignores: ['src/ui/scenes/**'],
    rules: layerRules(
      THREE_ONLY_IN_SCENES,
      FIREBASE_ONLY_IN_BACKEND,
      forbid('(^|/)kit/backend/', 'screens reach the backend through app/ (app/account.ts)'),
    ),
  },
  {
    files: ['src/ui/scenes/**'],
    rules: layerRules(FIREBASE_ONLY_IN_BACKEND, forbid('(^|/)kit/backend/', 'scenes draw; they never sync')),
  },
  // tests and scripts run in Node; the callbacks tests pass to page.evaluate run in the browser
  {
    files: [
      'test/**/*.js',
      'scripts/**/*.js',
      'functions/*.js',
      'functions/scripts/*.js',
      '.claude/hooks/**/*.mjs',
      '*.config.*',
    ],
    languageOptions: {globals: {...globals.node, ...globals.browser, T: 'readonly'}},
    rules: {'no-console': 'off'},
  },
);
