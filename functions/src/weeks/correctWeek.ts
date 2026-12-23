/* Putting a final week right, when a league corrects a statistic or a score after Tuesday 6:00. Run by the owner from
   functions/scripts/correct-week.js, never by the app: the week's games are read and graded again, then its results and
   all that follows from them are worked out again, as if they had been right the first time. Tiers stay as they were
   given. It also fills in the history of a week that was final before histories were kept. */
import {CHIPS_FOR_A_COUNTED_WEEK} from '../../../src/model/limits.ts';
import {playWeek} from '../../../src/model/season.ts';
import {settleBet, summarizeWeek} from '../../../src/model/settlement.ts';
import type {FeedItem, LedgerEntry, Member, WeekResult} from '../../../src/model/types.ts';
import {changeBet} from '../bets/changeBet.ts';
import {readFacts} from '../bets/settle.ts';
import {forEachBet, readAll, type Server, type StoredBet, type StoredWeek} from '../server.ts';
import {
  advanceSeason,
  newSeason,
  recapsOf,
  regularResultsOf,
  resultsOf,
  seasonEnds,
  weekNews,
  writeHistory,
  writeSeasonEnd,
  type StoredSeason,
} from './season.ts';

export interface Correction {
  /** games no feed could tell about: their bets stand as they were */
  unreadGames: string[];
  /** members whose week came out differently */
  changed: {memberId: string; before: number; after: number}[];
}

/** grades the week's bets again; the ids of the games that could not be read */
async function gradeAgain(server: Server, bets: readonly StoredBet[]): Promise<string[]> {
  const games = new Map(bets.flatMap(({legs}) => legs.map((leg) => [leg.gameId, leg] as const)));
  const unread: string[] = [];
  for (const [gameId, {league, gameStartsAt}] of games) {
    const gameBets = bets.filter(({gameIds}) => gameIds.includes(gameId));
    const read = await readFacts(server, {gameId, league, startsAt: gameStartsAt}, gameBets).catch((error: unknown) => {
      console.error(`Reading game ${gameId} failed`, error);
      return null;
    });
    // only a final score is worth a second look: "postponed" would void the bets for good
    if (read?.game.state !== 'final' || read.isWaitingForBoxScore) {
      unread.push(gameId);
      continue;
    }
    const facts = [read.facts];
    await forEachBet(gameBets, ({id}) =>
      changeBet(server, id, (bet, {now}) => settleBet(bet, facts, now), {facts, isCorrection: true}),
    );
  }
  return unread;
}

/** every season from `firstSeasonId` on, played again week by week, with the news each week from `weekId` on made, and
    the season as that week left it */
function replay(weeks: readonly StoredWeek[], firstSeasonId: string, weekId: string, at: number) {
  const inOrder = weeks.toSorted((a, b) => a.opensAt - b.opensAt);
  const seasons = new Map<string, StoredSeason>();
  const news: FeedItem[] = [];
  const newsWeeks: string[] = [];
  let asItEnded: StoredSeason | undefined;
  let last: StoredSeason | null = null;
  // from the season before it, whose Plate winner it names
  const firstWeek = inOrder.findIndex(({seasonId}) => seasonId === firstSeasonId);
  const seasonBeforeId = inOrder[firstWeek - 1]?.seasonId ?? firstSeasonId;
  const start = inOrder.findIndex(({seasonId}) => seasonId === seasonBeforeId);
  for (let index = start; index < inOrder.length; index++) {
    const week = inOrder[index];
    const before = seasons.get(week.seasonId) ?? newSeason(week.seasonId, last);
    seasons.set(week.seasonId, before);
    if (week.status !== 'final') continue;
    const played = inOrder.slice(0, index + 1).filter(({status}) => status === 'final');
    const results = week.results ?? [];
    const memberIds = results.map(({memberId}) => memberId);
    const seasonResults = regularResultsOf(week.seasonId, played);
    const season = advanceSeason(before, week, memberIds, seasonResults, resultsOf(played), results);
    seasons.set(week.seasonId, season);
    last = season;
    if (week.id === weekId) asItEnded = season;
    if (!newsWeeks.length && week.id !== weekId) continue;
    newsWeeks.push(week.id);
    news.push(...weekNews(week, season, before, results, at));
  }
  if (seasonBeforeId !== firstSeasonId) seasons.delete(seasonBeforeId);
  return {seasons, news, newsWeeks, asItEnded};
}

const NEWS_KINDS = ['weeklyWinner', 'rankChange', 'champion', 'plate'];

export async function correctWeek(server: Server, weekId: string): Promise<Correction> {
  const {firestore} = server;
  const [weeks, members] = await Promise.all([
    readAll<StoredWeek>(firestore.collection('weeks')),
    readAll<Member>(firestore.collection('members')),
  ]);
  const week = weeks.find(({id}) => id === weekId);
  if (!week?.results || week.status !== 'final') throw new Error(`Week ${weekId} is not final`);
  if (weeks.some(({isFinalizing}) => isFinalizing))
    throw new Error('A week is being closed right now: try again later');

  const weekBets = firestore.collection('bets').where('weekId', '==', weekId);
  const unreadGames = await gradeAgain(server, await readAll<StoredBet>(weekBets));
  const [bets, ledger] = await Promise.all([
    readAll<StoredBet>(weekBets),
    readAll<LedgerEntry>(firestore.collection('ledger').where('weekId', '==', weekId)),
  ]);
  // whoever was there that week, and nobody who came later; someone who left keeps the result others played against
  const isHere = new Set(members.map(({id}) => id));
  const summaryOf = (result: WeekResult) =>
    isHere.has(result.memberId)
      ? summarizeWeek(result.memberId, weekId, week.bettingClosesAt, bets, ledger)
      : {...result, countingChips: result.isCounted ? CHIPS_FOR_A_COUNTED_WEEK : 0};
  const results = playWeek(weekId, week.results.map(summaryOf));
  const corrected = weeks.map((one) => (one === week ? {...week, results} : one));
  const {seasons, news, newsWeeks, asItEnded} = replay(corrected, week.seasonId, weekId, server.now());

  const newsReferences = newsWeeks.flatMap((id) => NEWS_KINDS.map((kind) => firestore.doc(`feed/${id}:${kind}`)));
  const posted = await firestore.getAll(...newsReferences);
  // the week's own recap; the ones after it keep the places they told
  const recaps = await recapsOf(server, week, asItEnded as StoredSeason, {bets, results});
  const batch = firestore.batch();
  for (const season of seasons.values()) batch.set(firestore.doc('seasons/' + season.seasonId), season);
  for (const old of posted) {
    const item = news.find(({id}) => id === old.id);
    const {at, reactions} = (old.data() as FeedItem | undefined) ?? {};
    if (item) batch.set(old.ref, {...item, at: at ?? week.finalizesAt, reactions: reactions ?? {}});
    else if (old.exists) batch.delete(old.ref);
  }
  const season = seasons.get(week.seasonId) as StoredSeason;
  const endOf = seasonEnds(season, regularResultsOf(week.seasonId, corrected));
  writeHistory(server, batch, {week, bets, results, members, recaps, endOf});
  // someone who joined after this week still has a place in how the season ended
  const isWritten = new Set(results.map(({memberId}) => memberId));
  for (const {id: memberId} of season.isFinished ? members : [])
    if (!isWritten.has(memberId))
      writeSeasonEnd(server, batch, {seasonId: season.seasonId, memberId, end: endOf(memberId)});
  batch.update(firestore.doc('weeks/' + weekId), {results});
  await batch.commit();

  const profitBefore = new Map(week.results.map(({memberId, profit}) => [memberId, profit]));
  const changed = results.flatMap(({memberId, profit}) => {
    const before = profitBefore.get(memberId) ?? 0;
    return before === profit ? [] : [{memberId, before, after: profit}];
  });
  return {unreadGames, changed};
}
