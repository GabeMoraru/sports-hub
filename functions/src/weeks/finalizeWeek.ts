/* Tuesday 6:00: the week's results, the standings, head-to-head records, the playoffs and, at the season's end, the
   tiers. Everything is worked out from the bets and the ledger and written in one batch, so a crash leaves the week as
   it was and the next run does it again. */
import {formatChips} from '../words.ts';
import {
  championOf,
  createBracket,
  headToHead,
  nextTier,
  playRound,
  playWeek,
  rankStandings,
  REGULAR_WEEKS,
} from '../../../src/model/season.ts';
import {closeOutBet, summarizeWeek} from '../../../src/model/settlement.ts';
import type {
  FeedItem,
  FeedKind,
  Game,
  HeadToHead,
  LedgerEntry,
  Member,
  PlayoffMatch,
  Standing,
  WeekResult,
} from '../../../src/model/types.ts';
import {changeBet} from '../bets/changeBet.ts';
import {forEachBet, HOUR, readAll, readGames, type Server, type StoredBet, type StoredWeek} from '../server.ts';
import {OVERDUE_AFTER} from '../bets/settle.ts';
import {isOver, type Settlement} from '../bets/settlementDue.ts';

/** seasons/{seasonId} */
export interface StoredSeason {
  seasonId: string;
  standings: Standing[];
  headToHead: HeadToHead[];
  bracket: PlayoffMatch[];
  /** who made the playoffs, best first */
  seeds: string[];
  isFinished: boolean;
}

/** how long results wait for games that ended but could not be graded (a feed that is down) */
const GRACE = 6 * HOUR;
/** a document holds 1 MB: records are kept for the best this many, far more than play */
const HEAD_TO_HEAD_MEMBERS = 70;

/** the season after a week's results: standings and records in the regular season, the bracket in the playoffs */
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
  const rounds = Math.max(0, ...bracket.map(({round}) => round));

  const hasPlayed = new Set(everyResult.filter(({isCounted}) => isCounted).map(({memberId}) => memberId));
  const ranked = standings.map(({memberId}) => memberId).filter((id) => hasPlayed.has(id));
  const players = ranked.slice(0, HEAD_TO_HEAD_MEMBERS);
  const records = players.flatMap((memberId) =>
    players.flatMap((opponentId) => {
      if (memberId === opponentId) return [];
      const record = headToHead(memberId, opponentId, everyResult);
      return record.wins + record.losses + record.ties ? [record] : [];
    }),
  );
  const isFinished = week.number >= REGULAR_WEEKS + rounds;
  return {...season, standings, headToHead: records, seeds, bracket, isFinished};
}

function weekNews(
  week: StoredWeek,
  season: StoredSeason,
  before: StoredSeason,
  results: readonly WeekResult[],
  at: number,
) {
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
  return items;
}

/** everyone's next tier, one step toward what the season was worth */
function seasonTiers(season: StoredSeason, members: readonly Member[], results: readonly WeekResult[]) {
  const champion = championOf(season.bracket);
  const countedWeeks = (id: string) => results.filter((one) => one.memberId === id && one.isCounted).length;
  const played = season.standings.filter(({memberId}) => countedWeeks(memberId) > 0);
  return members.map(({id, tier}) => {
    const place = played.findIndex(({memberId}) => memberId === id);
    const finish = {
      rank: place + 1,
      members: played.length,
      isChampion: id === champion,
      countedWeeks: countedWeeks(id),
    };
    return {id, tier: nextTier(tier, place < 0 ? null : finish)};
  });
}

/** Are any of these ungraded games over, or long past their time with a feed that has not said lately that they go on? */
async function isResultMissing(server: Server, games: readonly Game[]): Promise<boolean> {
  if (games.some(isOver)) return true;
  const now = server.now();
  const overdue = games.filter(({startsAt}) => startsAt <= now - OVERDUE_AFTER);
  const settlements = await Promise.all(overdue.map(({id}) => server.firestore.doc('settlements/' + id).get()));
  return settlements.some((found) => now - ((found.data() as Settlement | undefined)?.unfinishedAt ?? 0) > 2 * HOUR);
}

/** False while it has to wait: games that are over still have bets to grade, and their feed may only be down. */
export async function finalizeWeek(server: Server, weekId: string): Promise<boolean> {
  const {firestore} = server;
  const weekReference = firestore.doc('weeks/' + weekId);
  const week = (await weekReference.get()).data() as StoredWeek;
  const weekBets = firestore.collection('bets').where('weekId', '==', weekId);
  const unsettled = weekBets.where('isUnsettled', '==', true);
  if (!week.isFinalizing) {
    const left = await readAll<StoredBet>(unsettled);
    const ungraded = left.flatMap(({legs}) => legs.filter(({result}) => result === 'open').map(({gameId}) => gameId));
    const games = await readGames(server, [...new Set(ungraded)]);
    if (server.now() < week.finalizesAt + GRACE && (await isResultMissing(server, games))) return false;
    // from here on only this function changes the week's bets
    await weekReference.update({isFinalizing: true});
  }
  await forEachBet(await readAll<StoredBet>(unsettled), ({id}) =>
    changeBet(server, id, (bet, {now}) => closeOutBet(bet, now), {isClosingOut: true}),
  );

  const [bets, ledger, members, weeks, seasonFound] = await Promise.all([
    readAll<StoredBet>(weekBets),
    readAll<LedgerEntry>(firestore.collection('ledger').where('weekId', '==', weekId)),
    readAll<Member>(firestore.collection('members')),
    readAll<StoredWeek>(firestore.collection('weeks')),
    firestore.doc('seasons/' + week.seasonId).get(),
  ]);
  const before = seasonFound.data() as StoredSeason;
  const memberIds = members.map(({id}) => id);
  const results = playWeek(
    weekId,
    memberIds.map((id) => summarizeWeek(id, weekId, bets, ledger)),
  );
  const earlier = weeks.filter(({id}) => id !== weekId);
  const resultsOf = (some: readonly StoredWeek[]) => some.flatMap((one) => one.results ?? []);
  const seasonResults = [
    ...resultsOf(earlier.filter(({seasonId, stage}) => seasonId === week.seasonId && stage === 'regular')),
    ...(week.stage === 'regular' ? results : []),
  ];
  const everyResult = [...resultsOf(earlier), ...results];
  const season = advanceSeason(before, week, memberIds, seasonResults, everyResult, results);

  const batch = firestore.batch();
  batch.set(firestore.doc('seasons/' + season.seasonId), season);
  for (const item of weekNews(week, season, before, results, server.now()))
    batch.set(firestore.doc('feed/' + item.id), item);
  if (season.isFinished)
    for (const {id, tier} of seasonTiers(season, members, seasonResults))
      batch.update(firestore.doc('members/' + id), {tier});
  batch.update(weekReference, {status: 'final', isFinalizing: false, results});
  await batch.commit();
  return true;
}
