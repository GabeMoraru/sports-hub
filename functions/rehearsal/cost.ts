/* What Firestore would bill for a day, counted: the server's schedules every minute of it, everybody's bets, and what a
   phone reads as it opens. Run: npm run rehearse:cost. Compare with "What it costs" in BACKEND.md. */
import type {Bet, Market} from '../../src/model/types.ts';
import {placeBet} from '../src/bets/placeBet.ts';
import {createProfile} from '../src/members/profile.ts';
import {DAY, HOUR, MINUTE, readNewestWeek, SECOND} from '../src/server.ts';
import {
  clearEmulators,
  loadRulesOnScriptedClock,
  measure,
  phoneOf,
  realtime,
  setRulesClock,
  stopEmulators,
} from './emulators.ts';
import {createHub} from './hub.ts';
import {createRandom, World, type ScriptedGame} from './world.ts';

const LEAGUES = ['nfl', 'nba', 'mlb', 'ncaaf', 'ncaab'] as const;
/** how often each person opens the app in a day */
const OPENINGS = 5;
const START = Date.parse('2026-12-01T11:00:00Z');

/** an ordinary Wednesday has basketball only; Sunday has football from 1 PM and basketball at night */
function writeDays(world: World) {
  const add = (day: number, hoursAfterSix: number, league: 'nba' | 'nfl' | 'ncaab') => {
    const id = String(5000 + world.games.size);
    const startsAt = START + day * DAY + hoursAfterSix * HOUR;
    const endsAt = startsAt + (league === 'nfl' ? 3.2 : 2.4) * HOUR;
    const scores = Array.from({length: league === 'nfl' ? 8 : 60}, (_, index, all = league === 'nfl' ? 8 : 60) => ({
      at: startsAt + Math.floor(((index + 0.5) / all) * (endsAt - startsAt)),
      side: index % 2 ? ('home' as const) : ('away' as const),
      points: league === 'nfl' ? 7 : 2,
    }));
    world.games.set(id, {id, league, startsAt, endsAt, scores, spread: -3.5, total: 44.5, players: {}});
  };
  for (let index = 0; index < 10; index++) add(1, 13 + (index % 4), 'nba');
  for (let index = 0; index < 20; index++) add(1, 12 + (index % 5), 'ncaab');
  for (let index = 0; index < 13; index++) add(5, [7, 7, 10, 14.3][index % 4], 'nfl');
  for (let index = 0; index < 8; index++) add(5, 12 + (index % 5), 'nba');
}

/** everything the phone listens to as it opens (src/app/hubWiring.ts); each listener also costs the rules' own look at
    the member document */
async function openApp(uid: string, weekId: string, seasonId: string) {
  const phone = phoneOf(uid);
  await phone.document('members/' + uid);
  await phone.list('members');
  await phone.list('weeks', {orderBy: 'opensAt', limit: 1});
  await phone.document(`weeks/${weekId}/bankrolls/${uid}`);
  await phone.list('publicBets', {where: ['weekId', weekId]});
  await phone.document('seasons/' + seasonId);
  for (const league of LEAGUES) await phone.document('boards/' + league);
  const own = (await phone.list<Bet>('bets', {where: ['memberId', uid], orderBy: 'placedAt', limit: 100})) ?? [];
  await phone.list('feed', {orderBy: 'at', limit: 50});
  await phone.list('cards', {orderBy: 'postedAt', limit: 2});
  await phone.document(`weeks/${weekId}/cardPicks/${uid}`);
  await phone.document('groupParlays/' + weekId);
  const games = new Set(own.flatMap(({legs}) => legs.map(({gameId}) => gameId)));
  for (const id of games) await phone.document('games/' + id);
  const listeners = 16 + games.size;
  return phone.reads + listeners;
}

async function countDays(count: number) {
  await clearEmulators();
  await loadRulesOnScriptedClock();
  const world = new World(START + 20 * SECOND);
  writeDays(world);
  const {server, minute} = createHub(world);
  const random = createRandom(count);
  const people = Array.from({length: count}, (_, index) => 'member' + index);
  for (const uid of people)
    await createProfile(server, {uid, googleId: 'google-' + uid}, {username: 'Plays_' + uid.slice(6)}, 1000);
  await minute({isRough: false});
  const week = (await readNewestWeek(server))!;

  let requests = 0;
  const bet = async (uid: string, game: ScriptedGame) => {
    const [spread] = (await world.feeds.gameOdds(game.league, game.id)).filter(({kind}: Market) => kind === 'spread');
    if (!spread) return;
    const {side, line, price} = random.pick(spread.selections);
    const legs = [{marketId: spread.id, side, seenLine: line, seenPrice: price}];
    const slip = {
      requestId: 'request-' + ++requests,
      legs,
      stake: 25,
      useBoost: false,
      isAllIn: false,
      isShared: false,
    };
    await placeBet(server, uid, slip).catch(() => {});
  };

  for (const [name, day, betsEach] of [
    ['ordinary Wednesday', 1, 2],
    ['big Sunday', 5, 4],
  ] as const) {
    const dayStartsAt = START + day * DAY;
    const games = [...world.games.values()].filter(
      ({startsAt}) => startsAt >= dayStartsAt && startsAt < dayStartsAt + DAY,
    );
    world.now = dayStartsAt;
    const watched = games.slice(0, 4);
    const total = {schedules: {reads: 0, writes: 0}, bets: {reads: 0, writes: 0}, opening: 0, openings: 0};
    const add = (to: {reads: number; writes: number}, cost: {reads: number; writes: number}) => {
      to.reads += cost.reads;
      to.writes += cost.writes;
    };
    /** bets and openings, spread from 8 in the morning to midnight */
    const things = [
      ...people.flatMap((uid) =>
        Array.from({length: betsEach}, () => {
          const game = random.pick(games);
          const at = Math.min(game.startsAt - 5 * MINUTE, dayStartsAt + random.between(120, 900) * MINUTE);
          return {at, act: async () => add(total.bets, await measure(() => bet(uid, game)))};
        }),
      ),
      ...people.flatMap((uid) =>
        Array.from({length: OPENINGS}, () => ({
          at: dayStartsAt + random.between(120, 1080) * MINUTE,
          act: async () => {
            await setRulesClock(world.now);
            total.opening += await openApp(uid, week.id, week.seasonId);
            total.openings++;
          },
        })),
      ),
    ].toSorted((a, b) => a.at - b.at);
    for (let at = dayStartsAt; at < dayStartsAt + DAY; at += MINUTE) {
      // somebody watches four games for two hours
      const isWatching = watched.some(({startsAt}) => at >= startsAt && at < startsAt + 2 * HOUR);
      const watching = Object.fromEntries(watched.map(({id}) => [id, {member0: true}]));
      await realtime.ref('watching').set(isWatching ? watching : null);
      while (things.length && things[0].at <= at) await things.shift()!.act();
      world.now = Math.max(world.now, at);
      add(total.schedules, await measure(() => minute({isRough: false})));
    }
    const {schedules, bets, opening, openings} = total;
    console.warn(`${count} members, ${name}:`, {
      'schedules, reads': schedules.reads,
      'schedules, writes': schedules.writes,
      'placing bets, reads': bets.reads,
      'placing bets, writes': bets.writes,
      'one opening, reads': Math.round(opening / openings),
      [`${OPENINGS} openings each, reads`]: opening,
      'together, reads': schedules.reads + bets.reads + opening,
      'together, writes': schedules.writes + bets.writes,
      free: '50,000 reads, 20,000 writes',
    });
  }
}

for (const count of (process.argv[2] ?? '12,50').split(',').map(Number)) await countDays(count);
await stopEmulators();
