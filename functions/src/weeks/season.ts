/* The season after a week's results, worked out from those results and nothing else, so it can be worked out again. */
import {
  championOf,
  createBracket,
  headToHead,
  playRound,
  rankStandings,
  REGULAR_WEEKS,
} from '../../../src/model/season.ts';
import type {CardRow} from '../../../src/model/dailyCard.ts';
import {bestEyes} from '../../../src/model/dailyCardRules.ts';
import {followRecords, timesTailedIn} from '../../../src/model/follows.ts';
import {seasonEnd, weekRecord, type SeasonEnd} from '../../../src/model/honours.ts';
import {isPlayoffWeek, plateStandings, plateWinnerOf, type PlateRow} from '../../../src/model/plate.ts';
import {rivalRecords} from '../../../src/model/rival.ts';
import {weekRecaps, type RecapInputs, type WeekRecap} from '../../../src/model/recap.ts';
import type {
  FeedItem,
  FeedKind,
  HeadToHead,
  Member,
  PlayoffMatch,
  Standing,
  WeekResult,
} from '../../../src/model/types.ts';
import type {WriteBatch} from 'firebase-admin/firestore';
import {readGames, type Server, type StoredBet, type StoredWeek} from '../server.ts';
import {formatChips} from '../words.ts';

/** seasons/{seasonId} */
export interface StoredSeason {
  seasonId: string;
  standings: Standing[];
  /** each pair once, whichever way round; seasons from before that hold both ways */
  headToHead: HeadToHead[];
  bracket: PlayoffMatch[];
  /** who made the playoffs, best first */
  seeds: string[];
  /** from the end of the regular season on: everyone out of the bracket, best first; empty without a Plate. Seasons from
      before there was one have none */
  plate?: PlateRow[];
  /** who won the last season's: their name is on the nameplate through this one */
  plateHolderId?: string | null;
  isFinished: boolean;
}

/** `last`: the season before it, whose records and Plate winner go on */
export const newSeason = (
  seasonId: string,
  last: Pick<StoredSeason, 'headToHead' | 'plate' | 'bracket'> | null,
): StoredSeason => ({
  seasonId,
  standings: [],
  headToHead: last?.headToHead ?? [],
  bracket: [],
  seeds: [],
  plate: [],
  plateHolderId: last && plateWinnerOf(last.plate ?? [], last.bracket),
  isFinished: false,
});

export const resultsOf = (weeks: readonly StoredWeek[]) => weeks.flatMap((one) => one.results ?? []);
export const regularResultsOf = (seasonId: string, weeks: readonly StoredWeek[]) =>
  resultsOf(weeks.filter((one) => one.seasonId === seasonId && one.stage === 'regular'));

/** a document holds 1 MB: records are kept for the best this many, far more than play */
const HEAD_TO_HEAD_MEMBERS = 70;

/** the season after a week's results: standings and records in the regular season, the bracket and the Plate in the playoffs */
export function advanceSeason(
  season: StoredSeason,
  week: Pick<StoredWeek, 'number' | 'stage'>,
  memberIds: readonly string[],
  seasonResults: readonly WeekResult[],
  everyResult: readonly WeekResult[],
  weekResults: readonly WeekResult[],
): StoredSeason {
  const isRegular = week.stage === 'regular';
  const standings = isRegular ? rankStandings(memberIds, seasonResults, season.standings) : season.standings;
  let {seeds, bracket} = season;
  if (isRegular && week.number === REGULAR_WEEKS) {
    seeds = standings.filter(({isInPlayoffPosition}) => isInPlayoffPosition).map(({memberId}) => memberId);
    bracket = createBracket(season.seasonId, seeds);
  } else if (!isRegular) bracket = playRound(bracket, seeds, week.number - REGULAR_WEEKS, weekResults);
  const playoffResults = everyResult.filter(({weekId}) => isPlayoffWeek(weekId, season.seasonId));
  const plate = plateStandings(memberIds, bracket, playoffResults, standings, season.plate);
  const rounds = Math.max(0, ...bracket.map(({round}) => round));

  const hasPlayed = new Set(everyResult.filter(({isCounted}) => isCounted).map(({memberId}) => memberId));
  const ranked = standings.map(({memberId}) => memberId).filter((id) => hasPlayed.has(id));
  const players = ranked.slice(0, HEAD_TO_HEAD_MEMBERS);
  // each pair once, from the better placed: the phone turns its own around (`headToHeadOf`)
  const records = players.flatMap((memberId, index) =>
    players.slice(index + 1).flatMap((opponentId) => {
      const record = headToHead(memberId, opponentId, everyResult);
      return record.wins + record.losses + record.ties ? [record] : [];
    }),
  );
  const isFinished = week.number >= REGULAR_WEEKS + rounds;
  return {...season, standings, headToHead: records, seeds, bracket, plate, isFinished};
}

export function weekNews(
  week: StoredWeek,
  season: StoredSeason,
  before: StoredSeason,
  results: readonly WeekResult[],
  at: number,
): FeedItem[] {
  const item = (kind: FeedKind, memberId: string, text: string, suffix: string = kind): FeedItem => ({
    id: `${week.id}:${suffix}`,
    kind,
    memberId,
    betId: null,
    text,
    at,
    reactions: {},
  });
  const items: FeedItem[] = [];
  const [best] = results.filter(({isCounted}) => isCounted).toSorted((a, b) => b.profit - a.profit);
  if (best) items.push(item('weeklyWinner', best.memberId, `won the week with ${formatChips(best.profit)}`));
  const [leader] = season.standings;
  if (week.stage === 'regular' && leader && before.standings.length && before.standings[0].memberId !== leader.memberId)
    items.push(item('rankChange', leader.memberId, 'took first place'));
  const champion = season.isFinished ? championOf(season.bracket) : null;
  if (champion) items.push(item('weeklyWinner', champion, 'won the season', 'champion'));
  const plateWinner = season.isFinished ? plateWinnerOf(season.plate ?? [], season.bracket) : null;
  if (plateWinner) items.push(item('weeklyWinner', plateWinner, 'won the Plate', 'plate'));
  return items;
}

// ---- history/{memberId}: what a member's own page shows of the weeks behind them, theirs and everyone's to read

/** how the season went for each member; null while it is being played */
export function seasonEnds(season: StoredSeason, seasonResults: readonly WeekResult[]) {
  if (!season.isFinished) return () => null;
  const hasPlayed = new Set(seasonResults.filter(({settledBets}) => settledBets > 0).map(({memberId}) => memberId));
  const ranked = season.standings.map(({memberId}) => memberId).filter((id) => hasPlayed.has(id));
  return (memberId: string): SeasonEnd => seasonEnd(memberId, ranked, season.bracket, season.plate);
}

const historyOf = (server: Server, memberId: string) => server.firestore.doc('history/' + memberId);

/** Everyone's week in a few beats. Reads the games that were bet on (a hundred or so, once a week): how each one ended. */
export async function recapsOf(
  server: Server,
  week: Pick<StoredWeek, 'number' | 'stage' | 'bettingClosesAt'>,
  season: StoredSeason,
  inputs: Pick<RecapInputs, 'results' | 'tiers'> & {bets: readonly StoredBet[]},
): Promise<Map<string, WeekRecap>> {
  const games = await readGames(server, [...new Set(inputs.bets.flatMap(({gameIds}) => gameIds))]);
  const {standings, bracket, plate, isFinished} = season;
  const playoffRound = week.stage === 'playoffs' ? week.number - REGULAR_WEEKS : null;
  const {bettingClosesAt} = week;
  return weekRecaps({
    ...{...inputs, bettingClosesAt, games, standings, bracket, plate, playoffRound, isSeasonOver: isFinished},
  });
}

/** Written with the results, so it says nothing before they are final. One write a member, no reads. */
export function writeHistory(
  server: Server,
  batch: WriteBatch,
  {
    week,
    bets,
    results,
    members,
    endOf,
    recaps,
    cardRows = [],
  }: {
    week: StoredWeek;
    bets: readonly StoredBet[];
    results: readonly WeekResult[];
    members: readonly Member[];
    endOf: (memberId: string) => SeasonEnd | null;
    recaps: ReadonlyMap<string, WeekRecap>;
    /** left out when a week is corrected: what it says of the cards stays */
    cardRows?: readonly CardRow[];
  },
): void {
  const betsOf = Map.groupBy(bets, ({memberId}) => memberId);
  const isHere = new Set(members.map(({id}) => id));
  const best = new Set(bestEyes(cardRows).map(({memberId}) => memberId));
  for (const result of results) {
    const {memberId} = result;
    if (!isHere.has(memberId)) continue;
    const own = betsOf.get(memberId) ?? [];
    const record = weekRecord(week.number, result, own);
    const follows = followRecords(own);
    const timesTailed = timesTailedIn(bets, memberId);
    const {right = 0, wrong = 0} = cardRows.find((row) => row.memberId === memberId) ?? {};
    const card = right + wrong > 0 ? {card: {right, wrong, isBestEye: best.has(memberId)}} : {};
    const rivals = rivalRecords(week, memberId, results);
    const kept = {
      ...record,
      recap: recaps.get(memberId),
      follows,
      timesTailed,
      ...card,
      ...(rivals.length ? {rivals} : {}),
    };
    const weeks = {[week.number]: kept};
    const seasons = {[week.seasonId]: {weeks, end: endOf(memberId)}};
    batch.set(historyOf(server, memberId), {memberId, seasons}, {merge: true});
  }
}

export function writeSeasonEnd(
  server: Server,
  batch: WriteBatch,
  {seasonId, memberId, end}: {seasonId: string; memberId: string; end: SeasonEnd | null},
): void {
  batch.set(historyOf(server, memberId), {memberId, seasons: {[seasonId]: {end}}}, {merge: true});
}
