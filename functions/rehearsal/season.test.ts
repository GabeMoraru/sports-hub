/* A whole season at speed: twelve people, ten weeks of made-up games and the real server on the emulators, with all the
   trouble that can be thought of. Run: npm run rehearse:season. */
import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {championOf} from '../../src/model/season.ts';
import type {MemberHistory} from '../../src/model/honours.ts';
import type {FeedItem, Member} from '../../src/model/types.ts';
import {weekBoundsAt} from '../../src/model/week.ts';
import {removeAccount} from '../src/members/removeAccount.ts';
import {DAY, HOUR, MINUTE, readAll, readNewestWeek, SECOND, type StoredWeek} from '../src/server.ts';
import {correctWeek} from '../src/weeks/correctWeek.ts';
import type {StoredSeason} from '../src/weeks/season.ts';
import * as check from './checks.ts';
import {clearEmulators, firestore, loadRulesOnScriptedClock, meter, phoneOf, stopEmulators} from './emulators.ts';
import {createCrowd, PEOPLE, type Moment} from './habits.ts';
import {complaints, createHub} from './hub.ts';
import {createRandom, World, writeWeek, type ScriptedGame} from './world.ts';

const WEEKS = 10;
// a Tuesday, 6:00 in New York; the clocks go back in the fifth week, on November 1
const START = Date.parse('2026-09-29T10:00:00Z');
const random = createRandom(Number(process.env.REHEARSAL_SEED ?? 7));
const world = new World(START + 20 * SECOND);
const hub = createHub(world);
const crowd = createCrowd(world, hub, random);
const {server} = hub;

const slates: ScriptedGame[][] = [];
const bounds = [weekBoundsAt(START)];
for (let index = 0; index < WEEKS; index++) {
  slates.push(writeWeek(world, random, index + 1, bounds[index].opensAt));
  bounds.push(weekBoundsAt(bounds[index].finalizesAt));
  // a third game on Saturday, which nobody bets on: enough for a card that day
  const [, , , saturdays] = slates[index];
  const id = String(Number(saturdays.id) + 50);
  world.games.set(id, {...saturdays, id, league: 'nba', spread: 1.5, players: {}});
}

// ---- the trouble, by week
const NEVER_AGAIN = Infinity;
const [first, second, third, fourth, fifth, sixth] = slates;
first[2].trouble = {from: first[2].startsAt - 2 * HOUR, until: NEVER_AGAIN, state: 'postponed'};
first[4].trouble = {from: first[4].startsAt - 3 * HOUR, until: NEVER_AGAIN, state: 'canceled'};
// the feed says "postponed" for half an hour and is wrong
second[3].trouble = {from: second[3].startsAt - 4 * HOUR, until: second[3].startsAt - 3.5 * HOUR, state: 'postponed'};
// stopped in the middle and finished the next day; another stopped for good, "live" to the end
second[1].trouble = {from: second[1].startsAt + HOUR, until: second[1].startsAt + 20 * HOUR, state: 'live'};
third[5].trouble = {from: third[5].startsAt + HOUR, until: NEVER_AGAIN, state: 'live'};
// Monday's first game moves: betting closes with the second one, or never does before Tuesday
fourth[6].trouble = {from: fourth[6].startsAt - 9 * HOUR, until: NEVER_AGAIN, state: 'postponed'};
// down from Saturday's kickoff until after the final, and over Tuesday morning
world.outages.push({from: third[3].startsAt - 10 * MINUTE, until: third[3].endsAt + 2 * HOUR});
world.outages.push({from: fifth[6].startsAt + HOUR, until: bounds[4].finalizesAt + 3 * HOUR});
// corrected on Friday, and after its week was final
second[0].correction = {at: second[0].endsAt + 5 * HOUR, homePoints: -4, points: 7};
sixth[4].correction = {at: bounds[5].finalizesAt + 9 * HOUR, homePoints: -12, points: 0};

/** the last: two runs at once open the same week, and only one can */
const expectedComplaints = /the feed is down|killed|its plays cannot be read|ALREADY_EXISTS.*path=\/weeks\//;
const members = () => readAll<Member>(firestore.collection('members'));
const weekNow = async () => (await readNewestWeek(server)) as StoredWeek;
const seasonOf = async (id: string) => (await firestore.doc('seasons/' + id).get()).data() as StoredSeason;

/** weeks that only have to pass: their games start, end and are graded, and nothing is looked at in between */
const PASSING_WEEKS = [3, 6, 7, 9];

/** when the three schedules run: around anything that happens, and every few hours otherwise */
function ticksOf(index: number): number[] {
  const {opensAt, finalizesAt} = bounds[index];
  const isPassing = PASSING_WEEKS.includes(index);
  const at = [opensAt + 30 * SECOND, opensAt + 3 * MINUTE, finalizesAt + 30 * SECOND];
  const every = (step: number, from: number, until: number) => {
    for (let time = from; time < until; time += step) at.push(time);
  };
  every(isPassing ? DAY : 10 * HOUR, opensAt + HOUR, finalizesAt);
  for (const {startsAt, endsAt, trouble} of slates[index]) {
    at.push(startsAt + 2 * MINUTE, ...[2, 13].map((minutes) => endsAt + minutes * MINUTE));
    if (!isPassing) at.push(startsAt - 5 * MINUTE, startsAt + HOUR, endsAt + 40 * MINUTE);
    if (trouble) every(16 * MINUTE, trouble.from, trouble.from + 100 * MINUTE);
  }
  return at;
}

/** these five bet plainly in weeks 4 to 7: four weeks that count, so that any season has a full bracket */
const REGULARS = ['ana', 'ben', 'cleo', 'eli', 'june'];
/** Saturday's card: up at 8:30, a side for each of its games from whoever feels like it, one of them too late */
const cardDay = (index: number): Moment[] => {
  const at = bounds[index].opensAt + 4 * DAY;
  return [
    {at: at + 2.5 * HOUR, act: () => hub.minute({isRough: false})},
    ...PEOPLE.flatMap(({id}, person) => ({at: at + 3 * HOUR + person * MINUTE, act: () => crowd.playCard(id)})),
    {at: slates[index][2].startsAt + MINUTE, act: () => crowd.playCard('ana')},
  ];
};
const plainly = (index: number) => crowd.plainWeek(REGULARS, slates[index]);
const isTheirOwnWay = (id: string) => ['dev', 'gus', 'kai', 'lou'].includes(id);
/** a week that only has to pass, with nobody else: every bet takes the emulator a while */
const playPlainWeek = (index: number) => playWeek(index, plainly(index), () => false);

let writesSeen = -1;
let steps = 0;
let pastPosted = 0;
let practiceBets = 0;
let cardsPlayed = 0;
/** what must hold after every step */
async function checkStep(week: StoredWeek) {
  // nothing was written since the last look
  if (meter.writes === writesSeen) return;
  writesSeen = meter.writes;
  const truth = await check.readWeek(week.id);
  const when = `${week.id}, ${new Date(world.now).toISOString()}`;
  check.checkChips(truth, when);
  check.checkTimes(world, week, truth.bets);
  if (steps++ % 8 === 0) await check.checkSecrets(world, week, random.pick(['ana', 'hana', 'june']), truth);
}

async function playWeek(index: number, extra: Moment[] = [], isPlaying = (_id: string): boolean => true) {
  await hub.minute({isRough: false});
  let week = await weekNow();
  assert.equal(week.opensAt, bounds[index].opensAt, 'the week opened on Tuesday at 6:00');
  assert.equal(new Date(week.opensAt).toLocaleTimeString('en-US', {timeZone: 'America/New_York'}), '6:00:00 AM');
  const here = new Set((await members()).map(({id}) => id));
  check.checkPairings(week, (await seasonOf(week.seasonId)).bracket, here);
  const moments = [
    ...ticksOf(index).map((at) => ({at, act: () => hub.minute()})),
    ...extra,
    ...cardDay(index),
    ...PEOPLE.filter(({id}) => here.has(id) && isPlaying(id)).flatMap((one) => crowd.plan(one, week, slates[index])),
  ].toSorted((a, b) => a.at - b.at);
  let isClosingChecked = false;
  for (const {at, act} of moments) {
    world.now = Math.max(world.now, at);
    await act();
    week = (await firestore.doc('weeks/' + week.id).get()).data() as StoredWeek;
    await checkStep(week);
    if (!isClosingChecked && week.status === 'bettingClosed') {
      isClosingChecked = true;
      const truth = await check.readWeek(week.id);
      const shown = truth.bets.filter((bet) => ['open', 'won', 'lost', 'push', 'void'].includes(bet.status));
      assert.ok(
        shown.every((bet) => bet.isStakePublic),
        'every stake is out once betting has closed',
      );
      await check.checkPhoneTable(world, week, 'hana', truth);
    }
  }
  // a feed that is down holds the results back
  for (let wait = 0; week.status !== 'final'; wait++) {
    assert.ok(wait < 60, `${week.id} is never final`);
    world.now += 9 * MINUTE;
    await hub.minute();
    week = (await firestore.doc('weeks/' + week.id).get()).data() as StoredWeek;
  }
  await checkFinal(week, index);
  return week;
}

async function checkFinal(week: StoredWeek, index: number) {
  const truth = await check.readWeek(week.id);
  const everyone = await members();
  check.checkChips(truth, week.id + ' final');
  practiceBets += truth.bets.filter((bet) => bet.isPractice).length;
  pastPosted += check.checkGrades(world, truth.bets, Math.max(bounds[index].finalizesAt - 20 * MINUTE, 0));
  check.checkResults(week, truth, everyone);
  for (const id of ['ana', 'hana']) await check.checkPhoneTable(world, week, id, truth);
  cardsPlayed += await check.checkCards(world, week, Math.max(bounds[index].finalizesAt - 20 * MINUTE, 0));
  const season = await seasonOf(week.seasonId);
  const weeks = (await readAll<StoredWeek>(firestore.collection('weeks'))).filter(
    (one) => one.seasonId === week.seasonId && one.stage === 'regular' && one.status === 'final',
  );
  check.checkStandings(season.standings, weeks, everyone);
  for (const result of week.results!) {
    const history = await phoneOf('ana').document<MemberHistory>('history/' + result.memberId);
    const kept = history!.seasons[week.seasonId].weeks[week.number];
    assert.equal(kept.profit, result.profit, `${result.memberId}'s history of ${week.id}`);
    check.checkRivals(week, result.memberId, kept.rivals ?? []);
  }
}

before(async () => {
  await clearEmulators();
  await loadRulesOnScriptedClock();
});
after(async () => {
  const {ticks, kills} = hub.counts();
  console.warn({steps, ticks, kills, pastPosted, practiceBets, heard: crowd.heard, complaints: complaints.length});
  await stopEmulators();
});

test('a season of seven weeks, playoffs and the next season', async (t) => {
  const joinsLate = (id: string) => id === 'kai';
  for (const person of PEOPLE) if (!joinsLate(person.id)) await crowd.join(person);

  await t.test('two weeks', async () => {
    // the first loses two of its games: one postponed, one canceled
    await playWeek(0, crowd.groupParlay(first));
    await playWeek(1, crowd.groupParlay(second));
  });
  await t.test('someone joins in the third, in the middle of the week', async () => {
    await playWeek(2, [{at: slates[2][2].startsAt, act: () => crowd.join(PEOPLE[10])}], isTheirOwnWay);
    assert.equal((await members()).length, 12);
    await playPlainWeek(3);
  });
  await t.test('someone leaves in the fifth, as the clocks change', async () => {
    const auth = {deleteUser: async () => {}};
    await playWeek(
      4,
      [...plainly(4), {at: slates[4][4].startsAt, act: () => removeAccount(server, auth, 'lou_plays')}],
      isTheirOwnWay,
    );
    assert.equal(bounds[4].finalizesAt - bounds[4].opensAt, 7 * DAY + HOUR, 'a week of 169 hours');
    assert.equal((await members()).length, 11);
  });
  await t.test('a final week is corrected', async () => {
    await playWeek(5, [...plainly(5), ...crowd.badWeek('gus', slates[5])], (id) => isTheirOwnWay(id) && id !== 'gus');
    world.now = bounds[5].finalizesAt + 10 * HOUR;
    const {unreadGames} = await correctWeek(server, 's1-w6');
    // the game still suspended or called off keeps its void
    assert.deepEqual(unreadGames, []);
    const corrected = (await firestore.doc('weeks/s1-w6').get()).data() as StoredWeek;
    const truth = await check.readWeek('s1-w6');
    check.checkChips(truth, 'corrected');
    check.checkGrades(world, truth.bets, world.now);
    check.checkResults(corrected, truth, await members());
  });
  await t.test('the last regular week makes the bracket', async () => {
    await playPlainWeek(6);
    const {seeds, bracket} = await seasonOf('s1');
    assert.equal(seeds.length, 4);
    assert.equal(bracket.length, 3);
  });

  await t.test('a tie goes to the higher seed, and one who sits out is beaten', async () => {
    const {seeds} = await seasonOf('s1');
    const [one, two, three, four] = seeds;
    await playWeek(7, crowd.sameWeek([one, three, four], slates[7]), () => false);
    const [upper, lower, final] = (await seasonOf('s1')).bracket;
    assert.equal(upper.higherSeedProfit, upper.lowerSeedProfit);
    assert.equal(upper.winnerId, one);
    assert.deepEqual([lower.higherSeedId, lower.higherSeedProfit, lower.winnerId], [two, 0, three]);
    assert.deepEqual([final.higherSeedId, final.lowerSeedId], [one, three]);
  });

  await t.test('the champion, the tiers and a new season', async () => {
    const tiersBefore = new Map((await members()).map(({id, tier}) => [id, tier]));
    const {seeds} = await seasonOf('s1');
    const week = await playWeek(8, [], (id) => seeds.includes(id));
    const season = await seasonOf('s1');
    assert.ok(season.isFinished);
    const champion = championOf(season.bracket)!;
    const finalists = season.bracket[2];
    const profit = (id: string | null) => week.results!.find(({memberId}) => memberId === id)!;
    const [high, low] = [profit(finalists.higherSeedId), profit(finalists.lowerSeedId)];
    if (high.isCounted === low.isCounted)
      assert.equal(champion, low.profit > high.profit ? low.memberId : high.memberId);
    else assert.equal(champion, high.isCounted ? high.memberId : low.memberId);
    const now = new Map((await members()).map(({id, tier}) => [id, tier]));
    assert.equal(tiersBefore.get(champion), 'bronze');
    assert.equal(now.get(champion), 'silver');
    assert.equal(now.get('hana'), 'bronze');
    const news = await phoneOf('hana').document<FeedItem>('feed/s1-w9:champion');
    assert.equal(news!.memberId, champion);
    await playPlainWeek(9);
    const {seasonId, number, stage, status} = (await firestore.doc('weeks/s2-w1').get()).data() as StoredWeek;
    assert.deepEqual({seasonId, number, stage, status}, {seasonId: 's2', number: 1, stage: 'regular', status: 'final'});
  });

  await t.test('all of it happened', () => {
    const {heard} = crowd;
    const together = ['group parlay bet', 'group parlay tailed', 'groupParlayGone', 'groupNotOn'];
    for (const what of [...together, 'accepted', 'live open', 'live rejected', 'offer accept', 'late bets turned away'])
      assert.ok(heard[what], `nobody heard "${what}"`);
    assert.ok(!heard['live left hanging'], 'a live bet was never decided');
    assert.ok(cardsPlayed >= 8, `${cardsPlayed} cards were played`);
    assert.ok(heard.pickLocked, 'nobody picked too late');
    assert.ok(practiceBets > 0, 'nobody went broke and bet for practice');
    assert.ok(hub.counts().kills > 20, 'the server was killed often enough');
    const surprises = complaints.filter((one) => !expectedComplaints.test(one));
    assert.deepEqual([...new Set(surprises)], []);
  });
});
