// Run with Node (no browser). The app's icon and Home Screen shell are present and current: brand/icon.svg is a square
// SVG (unless brand/icon.html draws the art); every icon PNG and every iPhone launch screen exists at its exact pixel size, rendered from the current icon and
// app.config.ts (public/icons/source-hash.txt; else run `npm run assets`); app.config.ts is valid and its colors match
// src/styles/theme.css; index.html keeps the tags a Home Screen app needs.
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import appConfig from '../app.config.ts';
import {IPHONE_SCREENS, LINK_PREVIEW, linkPreviewTags, splashFileNameOf} from '../scripts/app-shell.js';
import {
  assetSourceHash,
  ICON_OUTPUTS,
  ICON_PAGE_PATH,
  ICON_SOURCE_PATH,
  ICONS_DIRECTORY,
  SOURCE_HASH_PATH,
  SPLASH_DIRECTORY,
} from '../scripts/assets.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const problems = [];
const check = (condition, problem) => condition || problems.push(problem);

// ---- the icon's source (brand/icon.html, when there is one, is a square page by construction)
if (!existsSync(ICON_PAGE_PATH)) {
  const iconSvg = readFileSync(ICON_SOURCE_PATH, 'utf8');
  const svgTag = iconSvg.match(/<svg\b[^>]*>/)?.[0] ?? '';
  const viewBox = svgTag
    .match(/viewBox="([^"]+)"/)?.[1]
    .split(/[\s,]+/)
    .map(Number);
  check(svgTag, 'brand/icon.svg is not an SVG');
  check(viewBox?.length === 4 && viewBox[2] === viewBox[3], 'brand/icon.svg must be square (viewBox width = height)');
}

// ---- PNG icons: exact size (IHDR), 8-bit truecolor (iOS fills transparency with black: draw a background)
const pngInfo = (path) => {
  const bytes = readFileSync(path);
  assert.equal(bytes.toString('ascii', 12, 16), 'IHDR', `${path} is not a PNG`);
  return {width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bitDepth: bytes[24], colorType: bytes[25]};
};
for (const {fileName, sizePixels} of ICON_OUTPUTS) {
  let info;
  try {
    info = pngInfo(join(ICONS_DIRECTORY, fileName));
  } catch (error) {
    problems.push(`public/icons/${fileName}: ${error.code === 'ENOENT' ? 'missing (npm run assets)' : error.message}`);
    continue;
  }
  check(
    info.width === sizePixels && info.height === sizePixels,
    `public/icons/${fileName} is ${info.width}×${info.height}, not ${sizePixels}×${sizePixels}`,
  );
  check(info.bitDepth === 8 && [2, 6].includes(info.colorType), `public/icons/${fileName}: not 8-bit RGB(A)`);
}

// ---- launch screens: one per iPhone at its pixel size (JPEG SOF0/SOF2), and no others
const jpegSize = (path) => {
  const bytes = readFileSync(path);
  assert.ok(bytes[0] === 0xff && bytes[1] === 0xd8, `${path} is not a JPEG`);
  for (let offset = 2; offset < bytes.length;) {
    const marker = bytes[offset + 1];
    if (marker === 0xc0 || marker === 0xc2)
      return {height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7)};
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  throw new Error(`${path}: no frame header`);
};
const expectedSplashes = IPHONE_SCREENS.map(splashFileNameOf);
let splashFiles = [];
try {
  splashFiles = readdirSync(SPLASH_DIRECTORY);
} catch {
  problems.push('public/splash/ is missing (npm run assets)');
}
for (const screen of IPHONE_SCREENS) {
  const fileName = splashFileNameOf(screen);
  if (!splashFiles.includes(fileName)) {
    problems.push(`public/splash/${fileName} is missing (npm run assets)`);
    continue;
  }
  const {width, height} = jpegSize(join(SPLASH_DIRECTORY, fileName));
  const want = [screen.widthPoints * screen.pixelRatio, screen.heightPoints * screen.pixelRatio];
  check(
    width === want[0] && height === want[1],
    `public/splash/${fileName} is ${width}×${height}, not ${want.join('×')}`,
  );
}
for (const fileName of splashFiles)
  check(expectedSplashes.includes(fileName), `public/splash/${fileName} is for no iPhone in IPHONE_SCREENS`);

// ---- the shared link's card: its picture at its size and light enough for a chat to fetch, every address absolute
const MOST_PREVIEW_BYTES = 300_000; // WhatsApp drops a heavier one
try {
  const path = join(ICONS_DIRECTORY, LINK_PREVIEW.fileName);
  const {width, height} = jpegSize(path);
  check(
    width === LINK_PREVIEW.widthPixels && height === LINK_PREVIEW.heightPixels,
    `public/icons/${LINK_PREVIEW.fileName} is ${width}×${height}`,
  );
  check(statSync(path).size <= MOST_PREVIEW_BYTES, `public/icons/${LINK_PREVIEW.fileName} is over 300 kB`);
} catch (error) {
  problems.push(`public/icons/${LINK_PREVIEW.fileName}: ${error.message} (npm run assets)`);
}
const cardTags = linkPreviewTags(appConfig).join('\n');
for (const property of ['og:title', 'og:description', 'og:url', 'og:image'])
  check(new RegExp(`property="${property}" content="[^"]+"`).test(cardTags), `the link's card has no ${property}`);
check(
  cardTags.includes(`property="og:image" content="${appConfig.siteUrl}icons/${LINK_PREVIEW.fileName}"`),
  'og:image must be a full address under app.config.ts siteUrl: chats ignore a relative one',
);

// ---- rendered from the current sources
let savedHash = '';
try {
  savedHash = readFileSync(SOURCE_HASH_PATH, 'utf8').trim();
} catch {}
check(
  savedHash === (await assetSourceHash()),
  'icons and launch screens are stale (brand/, app.config.ts or scripts/assets.js changed): run `npm run assets`',
);

// ---- app.config.ts
const HEX = /^#[0-9a-f]{6}$/i;
check(appConfig.name.trim(), 'app.config.ts name is empty');
check(appConfig.shortName.length <= 12, 'app.config.ts shortName: 12 characters at most (iOS truncates)');
check(/^[a-z0-9-]+$/.test(appConfig.slug), 'app.config.ts slug: lowercase letters, digits and dashes');
check(HEX.test(appConfig.backgroundColor), 'app.config.ts backgroundColor must be #rrggbb');
check(HEX.test(appConfig.accentColor), 'app.config.ts accentColor must be #rrggbb');
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const linear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};
if (HEX.test(appConfig.backgroundColor))
  check(
    luminance(appConfig.backgroundColor) < 0.2,
    'app.config.ts backgroundColor is too light: the status bar draws white text over it (black-translucent)',
  );

// ---- theme.css agrees with app.config.ts (the launch screen and first paint use the config before the CSS loads)
const theme = readFileSync(join(root, 'src/styles/theme.css'), 'utf8');
const token = (name) =>
  theme
    .match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]
    .trim()
    .toLowerCase();
check(
  token('--color-background') === appConfig.backgroundColor.toLowerCase(),
  `theme.css --color-background (${token('--color-background')}) ≠ app.config.ts backgroundColor`,
);
check(
  token('--color-accent') === appConfig.accentColor.toLowerCase(),
  `theme.css --color-accent (${token('--color-accent')}) ≠ app.config.ts accentColor`,
);

// ---- index.html: what a Home Screen app needs
const html = readFileSync(join(root, 'index.html'), 'utf8');
for (const [needle, why] of [
  ['rel="apple-touch-icon" href="./icons/icon-180.png"', 'the Home Screen icon'],
  ['name="apple-mobile-web-app-capable" content="yes"', 'opening full screen from the Home Screen'],
  ['name="apple-mobile-web-app-status-bar-style" content="black-translucent"', 'drawing under the status bar'],
  ['viewport-fit=cover', 'drawing under the notch and home indicator'],
  ['rel="manifest" href="./manifest.webmanifest"', 'the manifest'],
  ['<!-- app-shell -->', 'the marker scripts/app-shell.js fills (title, launch screens)'],
])
  check(html.includes(needle), `index.html lost ${needle} (${why})`);
check(!/maximum-scale|user-scalable/.test(html), 'index.html stops pinch zoom (WCAG 1.4.4)');

assert.deepEqual(problems, [], problems.length + ' app icon or shell problems');
console.log(`Passed assets: ${ICON_OUTPUTS.length} icons, ${IPHONE_SCREENS.length} launch screens, shell tags`);
