// Run with Playwright. Teams bring their own colors: the letters on a shield read on every one of them (4.5 to 1), and a
// team's color on the arena's black wall is light enough to make out.
import assert from 'node:assert/strict';
import open, {launch, newPhonePage, waitForStillness} from './support/app.js';
import {contrast, luminance} from '../src/kit/contrast.ts';

const browser = await launch({webgl: false});
const hex = (rgb) =>
  '#' +
  rgb
    .match(/\d+/g)
    .slice(0, 3)
    .map((part) => Number(part).toString(16).padStart(2, '0'))
    .join('');
try {
  const page = await newPhonePage(browser);
  await open(page);
  const unreadable = [];
  let count = 0;
  for (const league of ['nfl', 'ncaaf', 'mlb', 'nba', 'ncaab']) {
    await page.evaluate((shown) => (T.openTab('odds'), T.chooseBoardTab(shown)), league);
    await page.locator('[data-screen="odds"] .shield text').first().waitFor();
    await waitForStillness(page);
    const shields = await page.evaluate(() =>
      [...document.querySelectorAll('.shield:has(text)')].map((shield) => ({
        team: shield.textContent.trim(),
        ink: getComputedStyle(shield.querySelector('text')).fill,
        ground: getComputedStyle(shield.querySelector('path')).fill,
      })),
    );
    count += shields.length;
    for (const {team, ink, ground} of shields) {
      const ratio = contrast(hex(ink), hex(ground));
      if (ratio < 4.5) unreadable.push(`${team} ${ratio.toFixed(2)}`);
    }
  }
  assert.ok(count > 20, 'shields were looked at');
  assert.deepEqual([...new Set(unreadable)], [], 'every shield reads');

  // the arena's wall is drawn in WebGL, dimmer than its colors: they need some light to spare on a black flap
  const theme = await page.evaluate(() => {
    const read = (token) => getComputedStyle(document.documentElement).getPropertyValue(token).trim();
    return Object.fromEntries(['--color-text', '--color-flap'].map((token) => [token, read(token)]));
  });
  Object.assign(globalThis, {
    document: {documentElement: null},
    getComputedStyle: () => ({getPropertyValue: (token) => theme[token]}),
  });
  const {litTeamColor} = await import('../src/ui/scenes/arenaBoard.ts');
  const teams = await page.evaluate(() =>
    Object.values(T.hub.games).flatMap(({home, away}) =>
      [home, away].map(({abbreviation, color, alternateColor}) => ({abbreviation, color, alternateColor})),
    ),
  );
  const dim = teams
    .map((team) => ({name: team.abbreviation, ratio: contrast(litTeamColor(team), theme['--color-flap'])}))
    .filter(({ratio}) => ratio < 5);
  assert.deepEqual([...new Set(dim.map(({name, ratio}) => `${name} ${ratio.toFixed(2)}`))], [], 'lit on the wall');
  assert.deepEqual(page.errors, []);
  assert.ok(luminance('#ffffff') === 1 && Math.abs(contrast('#000000', '#ffffff') - 21) < 1e-9);
  console.log('Passed contrast: team shields, team colors on the wall');
} finally {
  await browser.close();
}
