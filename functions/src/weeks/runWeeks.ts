/* The week's clock: opens a week, closes betting at Monday's first game and hands over to finalizeWeek.ts on Tuesday at
   6:00. Every step can be cut off anywhere and run again: what a step is for is written last. */
import {REGULAR_WEEKS} from '../../../src/model/season.ts';
import {LEAGUES, type Game, type Member} from '../../../src/model/types.ts';
import {bettingClosesAt, createWeek, weekBoundsAt} from '../../../src/model/week.ts';
import {changeBet} from '../bets/changeBet.ts';
import {weeklyBankroll} from '../bets/writeBet.ts';
import {
  DAY,
  HOUR,
  inLanes,
  MINUTE,
  readAll,
  readNewestWeek,
  type Server,
  type StoredBet,
  type StoredWeek,
} from '../server.ts';
import {finalizeWeek, type StoredSeason} from './finalizeWeek.ts';

/** what the one warm instance remembers between runs */
export interface WeekMemory {
  /** when Monday's games were last asked for */
  mondayReadAt: number;
}
export const createWeekMemory = (): WeekMemory => ({mondayReadAt: 0});

/** every league's games of the week's Monday; null when one of them cannot be read: guessing would close too late */
async function readMondayGames(server: Server, mondayStartsAt: number): Promise<Game[] | null> {
  try {
    const noon = mondayStartsAt + 6 * HOUR;
    return (await Promise.all(LEAGUES.map((league) => server.feeds.scoreboard(league, noon)))).flat();
  } catch (error) {
    console.error("Reading Monday's games failed", error);
    return null;
  }
}

/** Sunday night's NFL game; from Friday on, without one, the last game known before Monday */
function pickBoostedGame(games: readonly Game[], week: StoredWeek, now: number): string | null {
  const {mondayStartsAt} = weekBoundsAt(week.opensAt);
  const choices = games
    .filter(({state, startsAt}) => state === 'scheduled' && startsAt > now && startsAt < mondayStartsAt)
    .sort((a, b) => b.startsAt - a.startsAt || (a.id < b.id ? -1 : 1));
  const isLate = now > week.opensAt + 3 * DAY;
  return (choices.find(({league}) => league === 'nfl') ?? (isLate ? choices[0] : undefined))?.id ?? null;
}

/** corrects the closing time as Monday's games become known, and picks the boosted game once there is one */
async function followSchedule(server: Server, week: StoredWeek, memory: WeekMemory): Promise<void> {
  const now = server.now();
  const bounds = weekBoundsAt(week.opensAt);
  const interval = now >= bounds.mondayStartsAt - 12 * HOUR ? 20 * MINUTE : 6 * HOUR;
  if (now - memory.mondayReadAt < interval) return;
  const mondayGames = await readMondayGames(server, bounds.mondayStartsAt);
  if (!mondayGames) return;
  const games = server.firestore
    .collection('games')
    .where('startsAt', '>', now)
    .where('startsAt', '<', bounds.mondayStartsAt);
  const change = {
    bettingClosesAt: bettingClosesAt(bounds, mondayGames),
    boostedGameId: week.boostedGameId ?? pickBoostedGame(await readAll<Game>(games), week, now),
  };
  if (change.bettingClosesAt !== week.bettingClosesAt || change.boostedGameId !== week.boostedGameId)
    await server.firestore.doc('weeks/' + week.id).update(change);
  memory.mondayReadAt = now;
}

/** gives every member without one this week's chips */
async function giveBankrolls(server: Server, weekId: string): Promise<void> {
  const members = await readAll<Member>(server.firestore.collection('members'));
  const fresh = members.map(({id}) => weeklyBankroll(server, weekId, id));
  if (!fresh.length) return;
  const found = await server.firestore.getAll(...fresh.map(({reference}) => reference));
  const missing = fresh.filter((_, index) => !found[index].exists);
  await inLanes(missing, ({reference, bankroll, entryReference, entry}) =>
    // created together: a bet placed meanwhile has already made both, and must not be undone
    server.firestore
      .batch()
      .create(reference, bankroll)
      .create(entryReference, entry)
      .commit()
      .catch((error: {code?: number}) => {
        const ALREADY_EXISTS = 6;
        if (error.code !== ALREADY_EXISTS) throw error;
      }),
  );
}

const seasonNumber = (seasonId: string) => Number(seasonId.replace(/\D/g, ''));

async function openWeek(server: Server, previous: StoredWeek | null): Promise<void> {
  const {firestore} = server;
  const now = server.now();
  const season = previous && ((await firestore.doc('seasons/' + previous.seasonId).get()).data() as StoredSeason);
  const isNewSeason = !previous || !season || season.isFinished;
  const seasonId = isNewSeason ? `s${previous ? seasonNumber(previous.seasonId) + 1 : 1}` : previous.seasonId;
  const number = isNewSeason ? 1 : previous.number + 1;
  const mondayGames = (await readMondayGames(server, weekBoundsAt(now).mondayStartsAt)) ?? [];
  const stage = number > REGULAR_WEEKS ? 'playoffs' : 'regular';
  const week: StoredWeek = createWeek({seasonId, number, stage, boostedGameId: null}, now, mondayGames);
  // started on a Monday night: nothing left to bet on, so the week waits for Tuesday
  if (now >= week.bettingClosesAt) return;

  // the chips first: once the week exists, people bet
  await giveBankrolls(server, week.id);
  const batch = firestore.batch().create(firestore.doc('weeks/' + week.id), week);
  if (isNewSeason) {
    const fresh: StoredSeason = {
      seasonId,
      standings: [],
      headToHead: season?.headToHead ?? [],
      bracket: [],
      seeds: [],
      isFinished: false,
    };
    batch.set(firestore.doc('seasons/' + seasonId), fresh);
  }
  await batch.commit();
  // whoever signed up in between
  await giveBankrolls(server, week.id);
}

/** Monday's first game has started: every stake becomes public, then the week says so */
async function closeBetting(server: Server, week: StoredWeek): Promise<void> {
  const bets = server.firestore.collection('bets');
  const secret = bets.where('weekId', '==', week.id).where('isStakePublic', '==', false);
  // a bet still in its hold stays unseen and is shown whole once it stands
  await inLanes(await readAll<StoredBet>(secret), ({id}) => changeBet(server, id, (bet) => bet));
  await server.firestore.doc('weeks/' + week.id).update({status: 'bettingClosed'});
}

export async function runWeeks(server: Server, memory: WeekMemory): Promise<void> {
  let week = await readNewestWeek(server);
  if (week && week.status !== 'final') {
    if (week.status === 'open' && server.now() < week.bettingClosesAt) {
      await followSchedule(server, week, memory);
      return;
    }
    if (week.status === 'open') await closeBetting(server, week);
    if (server.now() < week.finalizesAt) return;
    if (!(await finalizeWeek(server, week.id))) return;
    week = await readNewestWeek(server);
  }
  await openWeek(server, week);
  memory.mondayReadAt = 0;
}

