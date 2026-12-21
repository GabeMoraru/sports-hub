/* What the slip shows, worked out from the slip and the club. Every number and refusal comes from src/model/: this only
   asks. */
import {decideBet, marketRefusal} from '../model/betting.ts';
import {gameLabel, selectionLabel} from '../model/labels.ts';
import {allInsLeft, areOpposite, boostsLeft} from '../model/limits.ts';
import {isBoostable, isSameOrBetterPrice, parlayPrice, payoutOf, BOOST_PERCENT} from '../model/odds.ts';
import type {Bet, Game, Market} from '../model/types.ts';
import type {PlaceBetInput} from './clubSource.ts';
import type {ClubState} from './clubState.ts';
import {CALL_MESSAGES} from './messages.ts';
import type {PickView, Slip, SlipPhase, SlipPick, SlipView} from './slipTypes.ts';

export interface SlipContext {
  club: ClubState;
  marketById: (id: string) => Market | null;
  now: number;
}

const gameOf = (club: ClubState, marketId: string): Game | null => club.games[marketId.split(':')[0]!] ?? null;

/** the line and price a pick takes right now */
export function currentNumbers(pick: SlipPick, market: Market | null) {
  const selection = market?.selections.find((one) => one.side === pick.side);
  if (pick.offered && (!market || market.checkedAt <= pick.offered.seenAt)) return pick.offered;
  return selection ? {line: selection.line, price: selection.price} : {line: pick.seenLine, price: pick.seenPrice};
}

function pickView(pick: SlipPick, {club, marketById, now}: SlipContext): PickView {
  const market = marketById(pick.marketId);
  const game = gameOf(club, pick.marketId);
  const {line, price} = currentNumbers(pick, market);
  const moved = line !== pick.seenLine || price !== pick.seenPrice;
  const better = moved && line === pick.seenLine && isSameOrBetterPrice(price, pick.seenPrice);
  const refusal = club.week ? marketRefusal(market ?? undefined, game ?? undefined, club.week, now) : null;
  return {
    key: pick.key,
    marketId: pick.marketId,
    side: pick.side,
    label: market && game ? selectionLabel({kind: market.kind, side: pick.side, line, prop: market.prop}, game) : 'Line closed',
    gameLabel: game ? gameLabel(game) : '',
    isLive: market?.phase === 'live',
    line,
    price,
    change: moved ? {line: pick.seenLine, price: pick.seenPrice, better, needsAccept: !better} : null,
    problem: refusal ? CALL_MESSAGES[refusal] : null,
    stake: null,
    payout: 0,
    toWin: 0,
    canBoost: isBoostable([price]),
    isBoosted: false,
  };
}

/** one bet the slip would place */
export interface Unit {
  key: string;
  picks: SlipPick[];
  stake: number | null;
  useBoost: boolean;
}

export function unitsOf(slip: Slip): Unit[] {
  if (!slip.picks.length) return [];
  if (slip.mode === 'parlay' && slip.picks.length > 1)
    return [{key: 'parlay', picks: slip.picks, stake: slip.stake, useBoost: false}];
  return slip.picks.map((pick) => ({
    key: pick.key,
    picks: [pick],
    stake: pick.stake ?? slip.stake,
    useBoost: slip.boostOn === pick.key,
  }));
}

/** what placeBet is sent for a unit: the numbers on screen */
export function inputFor(slip: Slip, unit: Unit, requestId: string, context: SlipContext): PlaceBetInput {
  return {
    requestId,
    legs: unit.picks.map((pick) => {
      const {line, price} = currentNumbers(pick, context.marketById(pick.marketId));
      return {marketId: pick.marketId, side: pick.side, seenLine: line, seenPrice: price};
    }),
    stake: unit.stake!,
    useBoost: unit.useBoost,
    isAllIn: slip.isAllIn,
    isShared: slip.isShared,
    ...(slip.tailedBetId ? {tailedBetId: slip.tailedBetId} : {}),
    ...(slip.fadedBetId ? {fadedBetId: slip.fadedBetId} : {}),
  };
}

export const weekBetsOf = (club: ClubState): Bet[] =>
  (club.myBets ?? []).filter((bet) => bet.weekId === club.week?.id);

/** the first reason the rules would refuse the slip, in words; singles are judged one after another */
function refusalOf(slip: Slip, units: Unit[], context: SlipContext): string | null {
  const {club, marketById, now} = context;
  const {week, memberId, chips} = club;
  if (!week || !memberId || chips === null) return null;
  let bankroll = chips;
  const weekBets = weekBetsOf(club);
  for (const [index, unit] of units.entries()) {
    const markets = unit.picks.flatMap((pick) => marketById(pick.marketId) ?? []);
    const games = unit.picks.flatMap((pick) => gameOf(club, pick.marketId) ?? []);
    const decision = decideBet(inputFor(slip, unit, `preview-${index}`, context), {
      memberId,
      week,
      now,
      markets,
      games,
      weekBets,
      bankroll,
    });
    if (!decision.ok) return CALL_MESSAGES[decision.code];
    weekBets.push(decision.bet);
    bankroll -= decision.bet.stake;
  }
  return null;
}

function phaseOf(slip: Slip): SlipPhase {
  for (const phase of ['placing', 'oddsChanged', 'pending', 'rejected', 'accepted'] as const)
    if (slip.tickets.some((ticket) => ticket.phase === phase)) return phase;
  return 'editing';
}

export function viewOf(slip: Slip, context: SlipContext): SlipView {
  const {club} = context;
  const picks = slip.picks.map((pick) => pickView(pick, context));
  const gameIds = slip.picks.map((pick) => pick.marketId.split(':')[0]);
  const canParlay = slip.picks.length > 1 && new Set(gameIds).size === gameIds.length;
  const units = unitsOf(slip);
  const isParlay = units[0]?.key === 'parlay';
  let totalStake = 0;
  let payout = 0;
  for (const unit of units) {
    if (!unit.stake) continue;
    const views = picks.filter((view) => unit.picks.some((pick) => pick.key === view.key));
    const prices = views.map((view) => view.price);
    const boosted = unit.useBoost && isBoostable(prices);
    const unitPayout = payoutOf(unit.stake, prices, boosted ? BOOST_PERCENT : 0);
    totalStake += unit.stake;
    payout += unitPayout;
    if (!isParlay)
      Object.assign(views[0]!, {
        stake: unit.stake,
        payout: unitPayout,
        toWin: unitPayout - unit.stake,
        isBoosted: boosted,
      });
  }
  const weekBets = weekBetsOf(club);
  const boosts = boostsLeft(weekBets);
  const needsAccept = picks.some((pick) => pick.change?.needsAccept);
  const hasStakes = units.length > 0 && units.every((unit) => !!unit.stake);
  const phase = phaseOf(slip);
  const ticketCode = slip.tickets.find((ticket) => ticket.code)?.code;
  const legs = picks.map((pick) => context.marketById(pick.marketId));
  const opposite =
    isParlay &&
    legs.some((market, i) =>
      legs.some(
        (other, j) =>
          i < j &&
          !!market &&
          !!other &&
          areOpposite(
            {gameId: market.gameId, marketKind: market.kind, side: slip.picks[i]!.side, prop: market.prop},
            {gameId: other.gameId, marketKind: other.kind, side: slip.picks[j]!.side, prop: other.prop},
          ),
      ),
    );
  // what stands in the way of placing, whatever happened last time
  const blocker = needsAccept
    ? CALL_MESSAGES.oddsChanged
    : (picks.find((pick) => pick.problem)?.problem ??
      (opposite ? CALL_MESSAGES.bothSides : null) ??
      (slip.mode === 'parlay' && slip.picks.length > 1 && !canParlay ? CALL_MESSAGES.sameGameParlay : null) ??
      (hasStakes ? refusalOf(slip, units, context) : null));
  const isOpen = phase === 'editing' || phase === 'rejected';
  const message = ticketCode ? CALL_MESSAGES[ticketCode] : isOpen ? blocker : null;
  return {
    picks,
    phase,
    mode: isParlay ? 'parlay' : 'singles',
    canParlay,
    parlayPrice: isParlay ? parlayPrice(picks.map((pick) => pick.price)) : null,
    totalStake,
    payout,
    toWin: payout - totalStake,
    canBoost: units.length > 0 && !isParlay && picks.some((pick) => pick.canBoost) && boosts > 0,
    boostsLeft: boosts,
    canAllIn: units.length === 1 && (club.chips ?? 0) > 0 && allInsLeft(weekBets) > 0,
    message,
    canPlace: isOpen && hasStakes && blocker === null && club.status === 'ready',
    needsAccept,
  };
}
