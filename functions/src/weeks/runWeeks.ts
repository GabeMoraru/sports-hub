/* The week's clock: opens a week, closes betting at Monday's first game and hands over to finalizeWeek.ts on Tuesday at
   6:00. Every step can be cut off anywhere and run again: what a step is for is written last. */
import {pairRivals} from '../../../src/model/rival.ts';
import {REGULAR_WEEKS} from '../../../src/model/season.ts';
import {LEAGUES, type Game, type Member} from '../../../src/model/types.ts';
import {bettingClosesAt, createWeek, weekBoundsAt, type WeekBounds} from '../../../src/model/week.ts';
import {changeBet} from '../bets/changeBet.ts';
import {weeklyBankroll} from '../bets/writeBet.ts';
import {
  DAY,
  HOUR,
  forEachBet,
  inLanes,
  MINUTE,
  readAll,
  readNewestWeek,
  type Server,
  type StoredBet,
  type StoredWeek,
} from '../server.ts';
import {queueRevealed} from '../push/queue.ts';
import {finalizeWeek} from './finalizeWeek.ts';
import {newSeason, resultsOf, type StoredSeason} from './season.ts';

/** what the one warm instance remembers between runs */
export interface WeekMemory {
  /** when Monday's games were last asked for */
  mondayReadAt: number;
}
export const createWeekMemory = (): WeekMemory => ({mondayReadAt: 0});

/** every league's games of the day that starts at 6:00; null when one league cannot be read: a guess would close the
    betting too late */
async function readDay(server: Server, dayStartsAt: number): Promise<Game[] | null> {
  try {
    const noon = dayStartsAt + 6 * HOUR;
    return (await Promise.all(LEAGUES.map((league) => server.feeds.scoreboard(league, noon)))).flat();
  } catch (error) {
    console.error("Reading a day's games failed", error);
    return null;
  }
}

/** The boosted game (docs/architecture.md): Sunday's last NFL game, else the last Sunday game of the first league that
    has one, in LEAGUES' order; the lowest id when several start together. */
export function pickBoostedGame(sundayGames: readonly Game[], bounds: WeekBounds): string | null {
  const isOnSunday = ({state, startsAt}: Game) =>
    state === 'scheduled' && startsAt < bounds.mondayStartsAt && startsAt >= bounds.mondayStartsAt - DAY;
  for (const league of LEAGUES) {
    const [last] = sundayGames
      .filter((game) => game.league === league && isOnSunday(game))
      .sort((a, b) => b.startsAt - a.startsAt || Number(a.id) - Number(b.id));
    if (last) return last.id;
  }
  return null;
}
const readBoostedGame = async (server: Server, bounds: WeekBounds) =>
  pickBoostedGame((await readDay(server, bounds.mondayStartsAt - DAY)) ?? [], bounds);

/** corrects the closing time as Monday's games become known or move */
async function followSchedule(server: Server, week: StoredWeek, memory: WeekMemory): Promise<void> {
  const now = server.now();
  const bounds = weekBoundsAt(week.opensAt);
  const interval = now >= bounds.mondayStartsAt - 12 * HOUR ? 20 * MINUTE : 6 * HOUR;
  if (now - memory.mondayReadAt < interval) return;
  const mondayGames = await readDay(server, bounds.mondayStartsAt);
  if (!mondayGames) return;
  const change = {
    bettingClosesAt: bettingClosesAt(bounds, mondayGames),
    // still null when Sunday could not be read as the week opened
    boostedGameId: week.boostedGameId ?? (await readBoostedGame(server, bounds)),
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
  const bounds = weekBoundsAt(now);
  const mondayGames = (await readDay(server, bounds.mondayStartsAt)) ?? [];
  const boostedGameId = await readBoostedGame(server, bounds);
  const stage = number > REGULAR_WEEKS ? 'playoffs' : 'regular';
  const week: StoredWeek = createWeek({seasonId, number, stage, boostedGameId}, now, mondayGames);
  // started on a Monday night: nothing left to bet on, so the week waits for Tuesday
  if (now >= week.bettingClosesAt) return;

  const lastTwoWeeks = await firestore.collection('weeks').orderBy('opensAt', 'desc').limit(2).get();
  week.pairings = pairRivals({
    week,
    members: await readAll<Member>(firestore.collection('members')),
    standings: season?.standings ?? [],
    bracket: isNewSeason ? [] : season.bracket,
    lastWeek: previous,
    recentResults: resultsOf(lastTwoWeeks.docs.map((found) => found.data() as StoredWeek)),
  });

  // the chips first: once the week exists, people bet
  await giveBankrolls(server, week.id);
  const batch = firestore.batch().create(firestore.doc('weeks/' + week.id), week);
  if (isNewSeason) batch.set(firestore.doc('seasons/' + seasonId), newSeason(seasonId, season ?? null));
  await batch.commit();
  // whoever signed up in between
  await giveBankrolls(server, week.id);
}

/** Monday's first game has started: every stake becomes public, then the week says so */
async function closeBetting(server: Server, week: StoredWeek): Promise<void> {
  const bets = server.firestore.collection('bets');
  const secret = bets.where('weekId', '==', week.id).where('isStakePublic', '==', false);
  // a bet still in its hold stays unseen and is shown whole once it stands
  await forEachBet(await readAll<StoredBet>(secret), ({id}) => changeBet(server, id, (bet) => bet));
  await queueRevealed(server, week);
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
    // another run, at the same time, has opened the next one already: opening one more would skip a week of the season
    if (week?.status !== 'final') return;
  }
  await openWeek(server, week);
  memory.mondayReadAt = 0;
}
