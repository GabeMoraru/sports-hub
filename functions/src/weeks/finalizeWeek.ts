/* Tuesday 6:00: the week's results, the standings, head-to-head records, the playoffs, each member's
   history and, at the season's end, the tiers. Everything is worked out from the bets and the ledger and written in one batch, so a crash leaves the week as
   it was and the next run does it again. */
import {championOf, nextTier, playWeek} from '../../../src/model/season.ts';
import {closeOutBet, summarizeWeek} from '../../../src/model/settlement.ts';
import type {CardRow} from '../../../src/model/dailyCard.ts';
import type {Game, LedgerEntry, Member, WeekResult} from '../../../src/model/types.ts';
import {changeBet} from '../bets/changeBet.ts';
import {forEachBet, HOUR, MINUTE, readAll, readGames, type Server, type StoredBet, type StoredWeek} from '../server.ts';
import {bestEyeNews, closeCards} from '../cards/followCards.ts';
import {queuePlayoffs} from '../push/queue.ts';
import {OVERDUE_AFTER} from '../bets/settle.ts';
import {isOver, type Settlement} from '../bets/settlementDue.ts';
import {
  advanceSeason,
  recapsOf,
  regularResultsOf,
  resultsOf,
  seasonEnds,
  weekNews,
  writeHistory,
  type StoredSeason,
} from './season.ts';

/** how long results wait for games that ended but could not be graded (a feed that is down) */
const GRACE = 6 * HOUR;
/** and for cards that cannot be closed */
const CARDS_GRACE = 15 * MINUTE;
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

  const cardRows = await closeCards(server, weekId).catch((error: unknown): CardRow[] => {
    // a passing failure is over by the next run. After that the results do not wait: the card is for pride only
    if (server.now() < week.finalizesAt + CARDS_GRACE) throw error;
    console.error(`Closing the cards of ${weekId} failed`, error);
    return [];
  });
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
    memberIds.map((id) => summarizeWeek(id, weekId, week.bettingClosesAt, bets, ledger)),
  );
  const earlier = weeks.filter(({id}) => id !== weekId);
  const seasonResults = regularResultsOf(week.seasonId, [...earlier, {...week, results}]);
  const everyResult = [...resultsOf(earlier), ...results];
  const season = advanceSeason(before, week, memberIds, seasonResults, everyResult, results);

  // what each tier becomes, or would if the season ended here
  const nextTiers = seasonTiers(season, members, seasonResults);
  const tiers = members.map(({id, tier}, index) => ({id, from: tier, to: nextTiers[index].tier}));
  const recaps = await recapsOf(server, week, season, {bets, results, tiers});

  const batch = firestore.batch();
  batch.set(firestore.doc('seasons/' + season.seasonId), season);
  const news = [
    ...weekNews(week, season, before, results, server.now()),
    ...bestEyeNews(weekId, cardRows, server.now()),
  ];
  for (const item of news) batch.set(firestore.doc('feed/' + item.id), item);
  writeHistory(server, batch, {
    week,
    bets,
    results,
    members,
    recaps,
    cardRows,
    endOf: seasonEnds(season, seasonResults),
  });
  queuePlayoffs(server, batch, {week, season, members, seasonResults});
  if (season.isFinished) for (const {id, tier} of nextTiers) batch.update(firestore.doc('members/' + id), {tier});
  batch.update(weekReference, {status: 'final', isFinalizing: false, results});
  await batch.commit();
  return true;
}
