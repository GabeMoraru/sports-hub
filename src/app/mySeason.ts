/* My week and my season as the screens show them, read from the hub and worked out by src/model/. Call inside $derived. */
import {bestWin, betRecord, seasonHonours, seasonWeeks, settledWeek} from '../model/honours.ts';
import {allInsLeft, boostsLeft, isBroke, isUnsettled} from '../model/limits.ts';
import {relabel} from '../model/labels.ts';
import {payoutOf} from '../model/odds.ts';
import {isBetLive, nextStart} from '../model/progress.ts';
import {isCountedWeek} from '../model/season.ts';
import type {Bet} from '../model/types.ts';
import {gameById, hub} from './hub.svelte.ts';
import {MY_BETS_LIMIT} from './hubSource.ts';
import {KEPT_BETS} from './lastSeen.svelte.ts';

/** the store holds the newest bets only: false when older ones of this season may be missing */
const hasEveryBet = () => (hub.myBets?.length ?? 0) < (hub.isStale ? KEPT_BETS : MY_BETS_LIMIT);

export function myWeek() {
  const {week, myBets, memberId, chips} = hub;
  if (!week || !myBets || !memberId) return null;
  const weekBets = myBets.filter((bet) => bet.weekId === week.id);
  const open = weekBets.filter((bet) => isUnsettled(bet) && !bet.isPractice);
  const summary = settledWeek(memberId, week.id, weekBets);
  return {
    ...summary,
    isCounted: isCountedWeek(summary),
    openBets: open.length,
    chipsInPlay: open.reduce((sum, bet) => sum + bet.stake, 0),
    boostsLeft: boostsLeft(weekBets),
    allInsLeft: allInsLeft(weekBets),
    isOut: chips !== null && isBroke(chips, weekBets),
  };
}

/** my open bets by what they ask of me: an answer, patience, attention, or nothing yet */
export function myOpenBets() {
  const open = (hub.myBets ?? []).filter(isUnsettled);
  const accepted = open.filter((bet) => bet.status === 'open');
  const live = accepted.filter((bet) => isBetLive(bet, gameById));
  return {
    offers: open.filter((bet) => bet.status === 'oddsChanged'),
    held: open.filter((bet) => bet.status === 'pending'),
    live,
    upcoming: accepted.filter((bet) => !live.includes(bet)).sort((a, b) => nextStart(a) - nextStart(b)),
  };
}

/** settled bets by week, newest week first, with what the week has made */
export function mySettledWeeks() {
  const {memberId, week} = hub;
  const settled = (hub.myBets ?? []).filter((bet) => !isUnsettled(bet));
  return [...new Set(settled.map((bet) => bet.weekId))].map((weekId) => {
    const bets = settled.filter((bet) => bet.weekId === weekId);
    return {
      weekId,
      title: weekId === week?.id ? 'This week' : `Week ${weekId.slice(weekId.lastIndexOf('-w') + 2)}`,
      profit: settledWeek(memberId ?? '', weekId, bets).profit,
      bets,
    };
  });
}

export function mySeason() {
  const {week, myBets, memberId, bracket} = hub;
  if (!week || !myBets || !memberId) return null;
  const isWhole = hasEveryBet();
  const weeks = seasonWeeks(memberId, week, myBets, isWhole);
  const seasonBets = myBets.filter((bet) => weeks.some((one) => one.weekId === bet.weekId));
  return {
    isWhole,
    weeks,
    bets: betRecord(seasonBets),
    bestWin: bestWin(seasonBets),
    honours: seasonHonours(memberId, seasonBets, weeks, bracket ?? []),
  };
}

export const standingOf = (memberId: string | null) =>
  hub.standings?.find((standing) => standing.memberId === memberId) ?? null;

/** what a live bet held on changed odds would become */
export function offeredTerms(bet: Bet) {
  if (!bet.offer) return null;
  const {legs} = bet.offer;
  const payout = payoutOf(
    bet.stake,
    legs.map((leg) => leg.price),
    bet.boostPercent,
  );
  return {
    legs: legs.map((leg, index) => ({
      ...leg,
      label: relabel(bet.legs[index], leg.line),
      before: bet.legs[index],
    })),
    toWin: payout - bet.stake,
    expiresAt: bet.offer.expiresAt,
  };
}
