// Run with Playwright. The week's recap as it is lived: Home offers it once, after my own results and never before them;
// Profile opens it again; a tap goes on, one at the edge goes back, and the words never wait for good. The picture to
// share goes to the share sheet as a file, or is saved, and names nobody but me.
import assert from 'node:assert/strict';
import {appUrl, launch, newPhonePage, setAnimationSpeed} from './support/app.js';

const browser = await launch({webgl: false});
async function tuesday(run, {reducedMotion, scenario = 'newWeek', shares = true} = {}) {
  const page = await newPhonePage(browser, {reducedMotion});
  await setAnimationSpeed(page, 10);
  await page.addInitScript((canShare) => {
    window.shared = [];
    navigator.canShare = () => canShare;
    navigator.share = async ({files}) => void window.shared.push(files[0]);
  }, shares);
  await page.goto(`${await appUrl()}?scenario=${scenario}`);
  await page.waitForFunction(() => window.T?.hub?.myBets && T.hub.feed && T.hub.standings);
  await run(page);
  assert.deepEqual(page.errors, []);
  await page.context().close();
}
const headline = (page) => page.locator('#screen-recap .words:not(.sizer) h2').innerText();
const buttonSays = (page, words) =>
  page.waitForFunction((text) => document.querySelector('#advanceRecap')?.textContent.trim() === text, words);
async function toTheEnd(page) {
  const said = [];
  for (;;) {
    said.push(await headline(page));
    if ((await page.locator('#advanceRecap').innerText()).trim() === 'Done') return said;
    await page.click('#advanceRecap');
  }
}

try {
  await tuesday(async (page) => {
    // my rival comes first, the verdict and then the draw, and both stay where they were told
    await page.click('#skipRival');
    assert.equal(await page.locator('#seeRecap').count(), 0, 'the draw is still to come');
    await page.click('#seeDraw');
    await page.click('#skipRival');
    await page.click('.stage ~ * #seeRecap, .stage ~ #seeRecap');
    const said = await toTheEnd(page);
    assert.equal(said.length, 6);
    assert.match(said[0], /7 of 11 had the Chiefs/);
    assert.match(said.at(-1), /Up to 4th in the season/);
    // a tap at the left edge goes back a beat, one anywhere else on
    const {width, height} = page.viewportSize();
    await page.mouse.click(20, height * 0.4);
    assert.match(await headline(page), /ParlayPenguin won the week/);
    await page.mouse.click(width * 0.7, height * 0.4);
    assert.match(await headline(page), /Up to 4th/);

    // the picture: one file, in the share sheet
    await page.getByRole('button', {name: 'Share'}).click();
    await page.waitForFunction(() => window.shared.length === 1);
    const [name, type, size] = await page.evaluate(() => {
      const [file] = window.shared;
      return [file.name, file.type, file.size];
    });
    assert.deepEqual([name, type], ['sports-hub-my-week.png', 'image/png']);
    assert.ok(size > 50_000 && size < 3_000_000, `a picture's size, not ${size}`);

    await buttonSays(page, 'Done');
    await page.click('#advanceRecap');
    await page.locator('#screen-home').waitFor();
    assert.equal(await page.locator('#seeRecap').count(), 0, 'offered once');
    await page.reload();
    await page.waitForFunction(() => window.T?.hub?.standings);
    await page.waitForTimeout(400);
    assert.equal(await page.locator('#seeRecap').count(), 0, 'and not after a relaunch');
    assert.equal(await page.evaluate(() => T.hub.history[T.hub.memberId]), undefined, 'nor is anything read for it');

    // Profile has it again, and the weeks before it
    await page.evaluate(() => T.openTab('profile'));
    await page.getByRole('button', {name: 'Week 4 recap'}).click();
    await page.locator('#screen-recap').waitFor();
    assert.match((await toTheEnd(page)).join(), /This one did not count/);
    await page.click('#closeRecap');
    await page.locator('#screen-profile').waitFor();
    assert.equal(
      await page.getByRole('button', {name: 'Week 2 recap'}).count(),
      0,
      'a week from before they were kept',
    );
  });

  // results of the week wait: they come first, and nothing gives them away
  await tuesday(async (page) => {
    await page.evaluate(() => ['verdict', 'draw'].forEach(T.markRivalShowWatched));
    await page.locator('#seeRecap').waitFor();
    await page.evaluate(() => {
      T.sampleHold.isHeld = true;
      const last = T.hub.myBets.find((bet) => bet.weekId.endsWith('w5'));
      T.hub.myBets = [{...last, id: 'just-in', settledAt: Date.now() - 1000}, ...T.hub.myBets];
    });
    await page.locator('#seeResults').waitFor();
    assert.equal(await page.locator('#seeRecap').count(), 0);
    await page.evaluate(() => T.navigator.resetTo({screen: 'home'}, {screen: 'profile'}));
    await page.locator('.weeks').waitFor();
    assert.equal(await page.getByRole('button', {name: 'Week 5 recap'}).count(), 0);
    await page.evaluate(() => T.unseenResults().forEach((bet) => T.markSeen(bet.id)));
    await page.getByRole('button', {name: 'Week 5 recap'}).waitFor();
  });

  // late in the week Home has other things to say
  await tuesday(
    async (page) => {
      await page.waitForTimeout(400);
      assert.equal(await page.locator('#seeRecap').count(), 0);
    },
    {scenario: 'midSeason'},
  );

  // no share sheet: the picture of a won ticket is saved, and says so
  await tuesday(
    async (page) => {
      await page.evaluate(() => void T.openTicket(T.hub.myBets.find((bet) => bet.isAllIn).id));
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', {name: 'Share picture'}).click(),
      ]);
      assert.equal(download.suggestedFilename(), 'sports-hub-winning-ticket.png');
      await page.getByText('Picture saved').waitFor();
      // only a win has one
      await page.evaluate(() => {
        T.sheets.open.length = 0;
        void T.openTicket(T.hub.myBets.find((bet) => bet.status === 'lost').id);
      });
      await page.locator('[role=dialog] .ticket.lost').waitFor();
      assert.equal(await page.getByRole('button', {name: 'Share picture'}).count(), 0);
    },
    {shares: false, reducedMotion: 'reduce'},
  );
  console.log('Passed recap: offered once, in its turn, told again from Profile, and shared as a picture');
} finally {
  await browser.close();
}
process.exit(0);
