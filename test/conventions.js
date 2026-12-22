// Run in Node. House rules the linters can't see, checked over src/ so they hold in every app made from this base.
// Each rule names the one place that may break it and why; fix the code, or (rarely) widen the allowance here.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const filesUnder = (folder) =>
  readdirSync(join(root, folder), {recursive: true, withFileTypes: true})
    .filter((entry) => entry.isFile() && /\.(svelte|ts|css|js)$/.test(entry.name))
    .map((entry) => relative(root, join(entry.parentPath, entry.name)));
const sources = filesUnder('src').map((path) => ({path, text: readFileSync(join(root, path), 'utf8')}));
/** the <style> of a component, or a whole stylesheet */
const stylesOf = ({path, text}) =>
  path.endsWith('.css') ? text : (text.match(/<style[^>]*>([\s\S]*?)<\/style>/)?.[1] ?? '');
/** styles without their @media (hover: hover) blocks: a mouse's hover styles, which an iPhone never matches */
function withoutHoverOnlyBlocks(styles) {
  for (;;) {
    const start = styles.search(/@media\s*\(hover:\s*hover\)[^{]*\{/);
    if (start < 0) return styles;
    let depth = 0,
      end = styles.indexOf('{', start);
    for (; end < styles.length; end++)
      if (styles[end] === '{') depth++;
      else if (styles[end] === '}' && --depth === 0) break;
    styles = styles.slice(0, start) + styles.slice(end + 1);
  }
}
/** source without comments, so a rule may be named in a comment */
const codeOf = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*\/\/.*$/gm, '');

/** the values of every `property: value` in a component's styles or a stylesheet whose property matches `property` */
const declarationsOf = (file, property) =>
  [...codeOf(stylesOf(file)).matchAll(new RegExp(`(?:^|[{;\\s])(?:${property.source})\\s*:([^;}]*)`, 'g'))].map(
    (match) => match[1],
  );

const RULES = [
  {
    what: 'a persisted() name is 3 to 24 letters: firestore.rules refuse to sync any other (users/{uid}/docs)',
    allowed: ['src/kit/persisted.svelte.ts'],
    find: (file) =>
      [...codeOf(file.text).matchAll(/\bpersisted(?:<[^(]*>)?\(\s*([^,]*),/g)].some(
        ([, name]) => !/^['"][a-z][A-Za-z]{2,23}['"]$/.test(name),
      ),
  },
  {
    what: 'no :hover outside @media (hover: hover) (an iPhone has no hover; a tap leaves it stuck): use :active',
    find: (file) => /:hover\b/.test(withoutHoverOnlyBlocks(codeOf(stylesOf(file)))),
  },
  {
    what: 'screen-tall sizes use var(--screen), never vh/svh/dvh (WebKit bug 301108, kit/styles/kit.css)',
    allowed: ['src/kit/styles/kit.css'],
    find: (file) => /\d(vh|svh|dvh|lvh)\b/.test(codeOf(stylesOf(file))),
  },
  {
    what: 'safe areas come from --safe-*, --top-clear, --bottom-clear (kit/styles/kit.css), never env() directly',
    allowed: ['src/kit/styles/kit.css'],
    find: (file) => /env\(safe-area/.test(codeOf(file.text)),
  },
  {
    what: 'motion curves are tokens (--ease-* in src/styles/theme.css), never a cubic-bezier of its own',
    allowed: ['src/styles/theme.css'],
    find: (file) => /cubic-bezier\(/.test(codeOf(file.text)),
  },
  {
    what: 'colors are tokens (src/styles/theme.css), never a hex value in a component or stylesheet',
    // the Add to Home Screen guide draws iOS's own chrome in iOS's own colors
    allowed: ['src/styles/theme.css', 'src/kit/ui/HomeScreenGuide.svelte', 'src/kit/ui/home-screen-guide/'],
    find: (file) => /#[0-9a-f]{3,8}\b/i.test(codeOf(stylesOf(file))),
  },
  {
    what: 'type sizes are tokens (--font-* in src/styles/theme.css), never a px, pt or rem font size of its own',
    // the guide's miniature iPhone (and the app's own screen in it) has a scale of its own; kit.css floors fields at 16px (iOS zooms
    // into a smaller one)
    allowed: [
      'src/styles/theme.css',
      'src/kit/ui/HomeScreenGuide.svelte',
      'src/kit/ui/home-screen-guide/',
      'src/ui/sheets/HomeScreenGuideSheet.svelte',
      'src/kit/styles/kit.css',
    ],
    find: (file) =>
      declarationsOf(file, /font(?:-size)?/).some((value) =>
        // a length left once the tokens are taken out: `900 52px/1 var(--font-family-display)` is caught; em stays
        // allowed, a size relative to the text it sits in (an inline code run)
        /\d(px|pt|rem)\b/.test(value.replace(/var\([^()]*\)/g, '')),
      ),
  },
  {
    what: 'radii are tokens (--radius-* in src/styles/theme.css; 50% for a circle), never a length of their own',
    allowed: [
      'src/styles/theme.css',
      'src/kit/ui/HomeScreenGuide.svelte',
      'src/kit/ui/home-screen-guide/',
      'src/ui/sheets/HomeScreenGuideSheet.svelte',
    ],
    find: (file) =>
      declarationsOf(file, /border(?:-[a-z]+)*-radius/).some(
        // derived from a token (concentric: calc(var(--radius-small) + 2px), or a fallback) counts as the token
        (value) => !/var\(--radius-/.test(value) && /\d(px|pt|rem|em)\b/.test(value),
      ),
  },
  {
    what: 'Svelte 5 only: class={[...]} not class:, {@attach} not use:, onclick not on:click, $props not export let',
    find: (file) =>
      file.path.endsWith('.svelte') &&
      /\s(class|use|on):[a-z]|export let /i.test(codeOf(file.text).replace(/<style[\s\S]*<\/style>/, '')),
  },
  {
    what: 'saves go through kit/persisted.svelte.ts or kit/storage.ts (keys per app, versioned), never localStorage',
    allowed: ['src/kit/storage.ts', 'src/kit/backend/'],
    find: (file) => /\blocalStorage\b/.test(codeOf(file.text)),
  },
  {
    what: 'app waits are paced (kit/pace.svelte.ts afterPaced), so tests can hold them still: no setTimeout in app/ or ui/',
    only: ['src/app/', 'src/ui/'],
    find: (file) => /\bsetTimeout\(/.test(codeOf(file.text)),
  },
  {
    what: 'a |global exit in a screen keeps the whole screen on the page, above the next one, until it ends: use in:x|global out:x',
    only: ['src/ui/'],
    // mounted once by the shell, not inside a screen
    allowed: ['src/ui/parts/SlipDock.svelte', 'src/ui/screens/Welcome.svelte'],
    find: (file) => /\b(out|transition):\w+\|global/.test(codeOf(file.text)),
  },
];

const broken = [];
for (const rule of RULES)
  for (const file of sources) {
    if (rule.only && !rule.only.some((prefix) => file.path.startsWith(prefix))) continue;
    if (rule.allowed?.some((prefix) => file.path.startsWith(prefix))) continue;
    if (rule.find(file)) broken.push(`${file.path}: ${rule.what}`);
  }
assert.deepEqual(broken, [], `${broken.length} house rules broken:\n${broken.join('\n')}`);
console.log(`Passed conventions: ${RULES.length} rules over ${sources.length} files`);
