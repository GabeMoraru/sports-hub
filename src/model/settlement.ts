/* Settling: grading legs from final scores and box scores, and the ledger that turns results into chips. Everything
   here is safe to run again: the same facts give the same bet and no new ledger entries. */
import {countedOn, WEEKLY_BANKROLL} from './limits.ts';
import {payoutOf, pricesOf} from './odds.ts';
import type {Bet, BetLeg, BetStatus, Game, LedgerEntry, LegResult, PlayerStats, PropSubject} from './types.ts';

export interface PlayerLine {
  /** false: listed but did not play, which voids the bet */
  played: boolean;
  /** a stat left out is not known (never read as zero): the leg waits for it */
  stats: PlayerStats;
  /** baseball: in the starting lineup, or pitched first. Left out when the box score doesn't hold together. */
  isStarter?: boolean;
  /** baseball: taken out of the game, which nobody returns to: his numbers were final before it ended */
  isOut?: boolean;
}
export interface GameFacts extends Pick<Game, 'id' | 'league' | 'state' | 'homeScore' | 'awayScore' | 'isShortened'> {
  /** the final box score, by ESPN athlete id; null until it is in */
  players: Record<string, PlayerLine> | null;
  /**
   * Football only, whose box score leaves out anyone without a statistic: who of the players asked about did not play,
   * from the event rosters. Null until read; then a player in neither list played and did nothing.
   */
  didNotPlay?: readonly string[] | null;
}

/** a leg without its phase was bet before the start */
type GradedLeg = Pick<BetLeg, 'marketKind' | 'side' | 'line' | 'prop'> & Partial<Pick<BetLeg, 'phase'>>;

/** a player's final number, `didNotPlay` (or, bet before a baseball game, did not start it), or null while it is not known */
function propValue(
  {playerId, stat}: PropSubject,
  phase: BetLeg['phase'] | undefined,
  facts: GameFacts,
): number | 'didNotPlay' | null {
  if (facts.state !== 'final' || !facts.players) return null;
  const player = facts.players[playerId];
  if (player?.isStarter === false && phase !== 'live') return 'didNotPlay';
  if (player) return player.played ? (player.stats[stat] ?? null) : 'didNotPlay';
  if (facts.league !== 'nfl' && facts.league !== 'ncaaf') return 'didNotPlay';
  if (!facts.didNotPlay) return null;
  return facts.didNotPlay.includes(playerId) ? 'didNotPlay' : 0;
}

/** how far a prop is past its number (positive) or short of it (negative) with the player at `value` */
export function propMargin({side, line}: Pick<BetLeg, 'side' | 'line'>, value: number): number {
  // "to score a touchdown", "25+": reaching the number is enough, so it cannot push
  if (side === 'yes') return value - (line === null ? 0.5 : Math.ceil(line) - 0.5);
  return side === 'under' ? (line ?? 0) - value : value - (line ?? 0);
}

/**
 * How far a leg won (positive) or lost (negative) by, in points or in the stat; 0 is a push. Null when there is nothing
 * to measure: not final, the statistic is not known, or the player did not play.
 */
export function legMargin(leg: GradedLeg, facts: GameFacts): number | null {
  if (facts.state !== 'final') return null;
  const {side, line} = leg;
  if (leg.marketKind === 'playerProp') {
    const value = leg.prop && propValue(leg.prop, leg.phase, facts);
    return value === null || value === 'didNotPlay' ? null : propMargin(leg, value);
  }
  const {homeScore, awayScore} = facts;
  if (homeScore === null || awayScore === null) return null;
  if (leg.marketKind === 'total') {
    const total = homeScore + awayScore;
    return side === 'under' ? (line ?? 0) - total : total - (line ?? 0);
  }
  const lead = side === 'home' ? homeScore - awayScore : awayScore - homeScore;
  return leg.marketKind === 'spread' ? lead + (line ?? 0) : lead;
}

/**
 * DraftKings' rule for a baseball game that ends short of nine innings: the moneyline stands, and anything else only if
 * nothing in the innings not played could have changed it. Runs, hits and strikeouts only go up, so a number that was
 * passed is decided, and so is one of a player who had left the game. A lead never is.
 */
function isDecidedEarly(leg: GradedLeg, margin: number, facts: GameFacts): boolean {
  if (leg.marketKind === 'moneyline') return true;
  if (leg.marketKind === 'spread') return false;
  const isPassed = leg.side === 'under' ? margin < 0 : margin > 0;
  return isPassed || (!!leg.prop && !!facts.players?.[leg.prop.playerId]?.isOut);
}

/** `open` when the facts cannot tell yet */
export function gradeLeg(leg: GradedLeg, facts: GameFacts): LegResult {
  if (facts.state === 'canceled' || facts.state === 'postponed') return 'void';
  const margin = legMargin(leg, facts);
  if (margin !== null && facts.isShortened && !isDecidedEarly(leg, margin, facts)) return 'void';
  if (margin !== null) return margin > 0 ? 'won' : margin < 0 ? 'lost' : 'push';
  const isVoid = leg.marketKind === 'playerProp' && leg.prop && propValue(leg.prop, leg.phase, facts) === 'didNotPlay';
  return isVoid ? 'void' : 'open';
}

function statusFrom(legs: readonly BetLeg[]): BetStatus {
  const has = (result: LegResult) => legs.some((leg) => leg.result === result);
  if (has('lost')) return 'lost';
  if (has('open')) return 'open';
  if (has('won')) return 'won';
  return has('push') ? 'push' : 'void';
}

/** what is known of a leg now: its result and, for a player prop, the number it was graded on */
type LegOutcome = Pick<BetLeg, 'result' | 'statValue'>;

function withOutcome({statValue: _old, ...leg}: BetLeg, {result, statValue}: LegOutcome): BetLeg {
  // left out rather than undefined, which the database refuses
  return {...leg, result, ...(statValue === undefined ? {} : {statValue})};
}

/** the bet with these outcomes: a pushed or voided leg drops out of a parlay's price (`pricesOf`) */
function withOutcomes(bet: Bet, outcomes: readonly LegOutcome[], at: number): Bet {
  const isSame = ({result, statValue}: LegOutcome, index: number) =>
    result === bet.legs[index].result && statValue === bet.legs[index].statValue;
  if (outcomes.every(isSame)) return bet;
  const legs = bet.legs.map((leg, index) => withOutcome(leg, outcomes[index]));
  const status = statusFrom(legs);
  const counted = legs.filter((leg) => leg.result !== 'push' && leg.result !== 'void');
  return {
    ...bet,
    legs,
    status,
    payout: payoutOf(bet.stake, pricesOf(bet, counted), bet.boostPercent),
    settledAt: status === 'open' ? null : status === bet.status ? bet.settledAt : at,
  };
}

/** accepted and not called off. A void is final: nothing learned later brings the bet back. */
const canSettle = (bet: Bet) => ['open', 'won', 'lost', 'push'].includes(bet.status);

/** Grades a bet with whatever is known now. Returns the same object when nothing changed; a corrected score regrades. */
export function settleBet(bet: Bet, facts: readonly GameFacts[], at: number): Bet {
  if (!canSettle(bet)) return bet;
  const outcomes = bet.legs.map((leg): LegOutcome => {
    const game = facts.find((candidate) => candidate.id === leg.gameId);
    if (!game || leg.result === 'void') return leg;
    const result = gradeLeg(leg, game);
    if (result === 'open') return leg;
    if (result === 'void') return {result};
    const value = leg.marketKind === 'playerProp' && leg.prop ? propValue(leg.prop, leg.phase, game) : null;
    return typeof value === 'number' ? {result, statValue: value} : {result};
  });
  return withOutcomes(bet, outcomes, at);
}

function voidWhere(bet: Bet, isOut: (leg: BetLeg) => boolean, at: number): Bet {
  if (!canSettle(bet)) return bet;
  const outcomes = bet.legs.map((leg): LegOutcome => (isOut(leg) ? {result: 'void'} : leg));
  return withOutcomes(bet, outcomes, at);
}
/** takes legs out of a bet, by game. The rest of a parlay stands. */
export const voidLegs = (bet: Bet, gameIds: readonly string[], at: number): Bet =>
  voidWhere(bet, (leg) => gameIds.includes(leg.gameId), at);

/** Takes out live legs placed after a score, and says so on them: such a void never helps a week count. */
export function voidPastPostedLegs(bet: Bet, gameIds: readonly string[], at: number): Bet {
  const isLate = (leg: BetLeg) => gameIds.includes(leg.gameId) && !leg.isPastPosted;
  if (!canSettle(bet) || !bet.legs.some(isLate)) return bet;
  const legs = bet.legs.map((leg): BetLeg => (isLate(leg) ? {...leg, isPastPosted: true} : leg));
  return voidLegs({...bet, legs}, gameIds, at);
}

/** at Tuesday 6:00: a game that never finished gives its stake back, and a bet still in its hold was never made */
export function closeOutBet(bet: Bet, at: number): Bet {
  if (bet.status === 'pending' || bet.status === 'oddsChanged')
    return {...bet, status: 'rejected', offer: null, settledAt: at};
  // by leg, not by game: the other pick of a same game parlay may be graded already
  return voidWhere(bet, (leg) => leg.result === 'open', at);
}

// ---- the ledger

export function weeklyBankrollEntry(memberId: string, weekId: string, at: number): LedgerEntry {
  const id = `${weekId}.${memberId}:weeklyBankroll`;
  return {id, memberId, weekId, betId: null, kind: 'weeklyBankroll', chips: WEEKLY_BANKROLL, at};
}

/** what a settled bet puts back in the bankroll */
export function chipsReturned(bet: Bet): number {
  if (bet.status === 'won') return bet.payout;
  return bet.status === 'push' || bet.status === 'void' || bet.status === 'rejected' ? bet.stake : 0;
}

const sumOnce = (entries: readonly LedgerEntry[]) =>
  [...new Map(entries.map((entry) => [entry.id, entry])).values()].reduce((sum, entry) => sum + entry.chips, 0);

/**
 * The entries still missing for the ledger to say what the bet says. Run it in one transaction with the bet's change,
 * giving every entry the bet already has; none are ever edited, so a changed result adds a correction.
 */
export function ledgerFor(bet: Bet, existing: readonly LedgerEntry[], at: number): LedgerEntry[] {
  if (bet.isPractice) return [];
  const own = existing.filter((entry) => entry.betId === bet.id);
  const {memberId, weekId} = bet;
  const entry = (suffix: string, kind: LedgerEntry['kind'], chips: number): LedgerEntry => ({
    id: `${bet.id}:${suffix}`,
    memberId,
    weekId,
    betId: bet.id,
    kind,
    chips,
    at,
  });
  const added: LedgerEntry[] = [];
  if (!own.some((candidate) => candidate.kind === 'stake')) added.push(entry('stake', 'stake', -bet.stake));
  const returned = chipsReturned(bet);
  const missing = returned - bet.stake - sumOnce([...own, ...added]);
  if (missing === 0) return added;
  const corrections = new Set(own.filter((candidate) => candidate.kind === 'correction').map(({id}) => id)).size;
  const isFirstReturn = corrections === 0 && !own.some(({kind}) => kind === 'payout' || kind === 'refund');
  if (isFirstReturn) added.push(entry('payout', bet.status === 'won' ? 'payout' : 'refund', missing));
  else added.push(entry(`correction:${corrections + 1}`, 'correction', missing));
  return added;
}

/** Chips left. An entry given twice counts once. A correction can take it below zero: chips already bet were not there. */
export function bankrollOf(ledger: readonly LedgerEntry[], memberId: string, weekId: string): number {
  return sumOnce(ledger.filter((entry) => entry.memberId === memberId && entry.weekId === weekId));
}

export interface WeekSummary {
  memberId: string;
  profit: number;
  /** the bets that count towards the five (`countedOn` in limits.ts) */
  settledBets: number;
  /** what those bets add to the chips a week needs, never what was staked */
  countingChips: number;
}
/** a member's week in numbers. Chips on unsettled bets count as gone, so close the bets out before the final one. */
export function summarizeWeek(
  memberId: string,
  weekId: string,
  bettingClosesAt: number,
  bets: readonly Bet[],
  ledger: readonly LedgerEntry[],
): WeekSummary {
  const own = bets.filter((bet) => bet.memberId === memberId && bet.weekId === weekId);
  const betEntries = ledger.filter((entry) => entry.kind !== 'weeklyBankroll');
  return {
    memberId,
    profit: bankrollOf(betEntries, memberId, weekId),
    ...countedOn(own, bettingClosesAt),
  };
}
