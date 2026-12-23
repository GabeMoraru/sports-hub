/* What the slip shows, worked out from the slip and the hub. Every number and refusal comes from src/model/: this only
   asks. */
import {decideBet, marketRefusal} from '../model/betting.ts';
import {groupInWords, parlayInWords, pickInWords, sameGameInWords} from '../model/betWords.ts';
import {gameLabel, selectionLabel} from '../model/labels.ts';
import {
  allInsLeft,
  boostsLeft,
  boostsLeftOn,
  CHIPS_FOR_A_COUNTED_WEEK,
  countingChips,
  countingChipsOf,
  isGameBoostLeft,
  isStanding,
  MIN_STAKE,
  roomOnGame,
} from '../model/limits.ts';
import {isBoostable, isSameOrBetterPrice, payoutOf, priceOf, pricesOf, BOOST_PERCENT} from '../model/odds.ts';
import {priceSameGame, type SameGameAnswer} from '../model/sameGame.ts';
import type {Bet, Game, Market} from '../model/types.ts';
import type {PlaceBetInput} from './hubSource.ts';
import type {HubState} from './hubState.ts';
import {gameIdOf} from './marketIds.ts';
import {CALL_MESSAGES, LIVE_PRICES_QUIET, ODDS_MOVED, OFFLINE_SLIP} from './messages.ts';
import {isOutOfChips, myWeekBets} from './mySeason.ts';
import type {PickView, Slip, SlipPhase, SlipPick, SlipView} from './slipTypes.ts';

export interface SlipContext {
  hub: HubState;
  marketById: (id: string) => Market | null;
  now: number;
}

const gameOf = (hub: HubState, marketId: string): Game | null => hub.games[gameIdOf(marketId)] ?? null;

/** the line and price a pick takes right now, or took when it was placed */
export function currentNumbers(pick: SlipPick, market: Market | null) {
  if (pick.placed) return {line: pick.placed.line, price: pick.placed.price};
  const selection = market?.selections.find((one) => one.side === pick.side);
  if (pick.offered && (!market || market.checkedAt <= pick.offered.seenAt)) return pick.offered;
  return selection ? {line: selection.line, price: selection.price} : {line: pick.seenLine, price: pick.seenPrice};
}

/** Two or more picks from one game: their one price, or why they have none. Null when every pick is on its own game. */
export function sameGameOf(picks: readonly SlipPick[], {hub, marketById}: SlipContext): SameGameAnswer | null {
  const gameIds = new Set(picks.map((pick) => gameIdOf(pick.marketId)));
  if (gameIds.size === picks.length) return null;
  const found = picks.flatMap((pick) => {
    const market = marketById(pick.marketId);
    if (!market) return [];
    const numbers = currentNumbers(pick, market);
    const otherPrice = numbers === pick.offered ? pick.offered.otherPrice : undefined;
    return [{market, side: pick.side, price: numbers.price, otherPrice}];
  });
  const game = hub.games[[...gameIds][0]];
  if (gameIds.size > 1 || !game || found.length < picks.length) return {ok: false, code: 'sameGameParlay'};
  return priceSameGame(found, game);
}

function pickView(pick: SlipPick, context: SlipContext, weekBets: readonly Bet[]): PickView {
  const {hub, marketById, now} = context;
  const market = marketById(pick.marketId);
  const game = gameOf(hub, pick.marketId);
  const {line, price} = currentNumbers(pick, market);
  const moved = line !== pick.seenLine || price !== pick.seenPrice;
  const better = moved && line === pick.seenLine && isSameOrBetterPrice(price, pick.seenPrice);
  const boostedGameId = hub.week?.boostedGameId ?? null;
  const gameId = gameIdOf(pick.marketId);
  const refusal =
    hub.week && !pick.placed ? marketRefusal(market ?? undefined, game ?? undefined, hub.week, now) : null;
  const isQuiet = refusal === 'marketSuspended' && market?.phase === 'live' && !!hub.quietLive[gameId];
  const {marketKind, prop} = pick.placed ?? {marketKind: market?.kind, prop: market?.prop ?? null};
  const isKnown = marketKind !== undefined && !!game;
  const label = isKnown ? selectionLabel({kind: marketKind, side: pick.side, line, prop}, game) : 'Line closed';
  return {
    key: pick.key,
    marketId: pick.marketId,
    side: pick.side,
    label,
    words: isKnown ? pickInWords({marketKind, side: pick.side, line, prop, league: game.league, label}) : null,
    gameLabel: game ? gameLabel(game) : '',
    isLive: (pick.placed ?? market)?.phase === 'live',
    line,
    price,
    change: moved ? {line: pick.seenLine, price: pick.seenPrice, better, needsAccept: !better && !pick.placed} : null,
    problem: refusal
      ? isQuiet
        ? LIVE_PRICES_QUIET
        : CALL_MESSAGES[refusal]
      : isAgainstMyBet(pick, context, weekBets)
        ? CALL_MESSAGES.bothSides
        : null,
    stake: null,
    payout: 0,
    toWin: 0,
    canBoost: isBoostable([price]) && boostsLeftOn(gameId, weekBets, boostedGameId) > 0,
    hasGameBoost: isBoostable([price]) && gameId === boostedGameId && isGameBoostLeft(weekBets, boostedGameId),
    isBoosted: false,
  };
}

/** Would the smallest bet on it be refused for a bet I hold on the other side? No stake changes that, so it is said before
    there is one. */
function isAgainstMyBet(pick: SlipPick, context: SlipContext, weekBets: readonly Bet[]): boolean {
  const {hub, marketById, now} = context;
  const [market, game] = [marketById(pick.marketId), gameOf(hub, pick.marketId)];
  if (pick.placed || !market || !game || !hub.week || !hub.memberId || hub.chips === null) return false;
  const {line, price} = currentNumbers(pick, market);
  const smallestBet = {
    requestId: 'preview-side',
    legs: [{marketId: pick.marketId, side: pick.side, seenLine: line, seenPrice: price}],
    stake: MIN_STAKE,
    useBoost: false,
    isAllIn: false,
    isShared: false,
  };
  const {memberId, week, chips: bankroll} = hub;
  const decision = decideBet(smallestBet, {memberId, week, now, markets: [market], games: [game], weekBets, bankroll});
  return !decision.ok && decision.code === 'bothSides';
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
  const sameGame = sameGameOf(unit.picks, context);
  return {
    requestId,
    legs: unit.picks.map((pick) => {
      const {line, price} = currentNumbers(pick, context.marketById(pick.marketId));
      return {marketId: pick.marketId, side: pick.side, seenLine: line, seenPrice: price};
    }),
    ...(sameGame?.ok ? {seenSameGamePrice: sameGame.price} : {}),
    stake: unit.stake!,
    useBoost: unit.useBoost,
    isAllIn: slip.isAllIn,
    isShared: slip.isShared,
    pickReason: slip.pickReason,
    ...(slip.tailedBetId ? {tailedBetId: slip.tailedBetId} : {}),
    ...(slip.fadedBetId ? {fadedBetId: slip.fadedBetId} : {}),
    ...(slip.groupParlayId && unit.key === 'parlay' ? {groupParlayId: slip.groupParlayId} : {}),
  };
}

/** the first reason the rules would refuse the slip, in words; singles are judged one after another */
function refusalOf(slip: Slip, units: Unit[], context: SlipContext): string | null {
  const {hub, marketById, now} = context;
  const {week, memberId, chips} = hub;
  if (!week || !memberId || chips === null) return null;
  let bankroll = chips;
  const weekBets = myWeekBets();
  for (const [index, unit] of units.entries()) {
    const markets = unit.picks.flatMap((pick) => marketById(pick.marketId) ?? []);
    const games = unit.picks.flatMap((pick) => gameOf(hub, pick.marketId) ?? []);
    const decision = decideBet(inputFor(slip, unit, `preview-${index}`, context), {
      memberId,
      week,
      now,
      markets,
      games,
      weekBets,
      bankroll,
      groupParlay: hub.groupParlays?.find(({id}) => id === slip.groupParlayId),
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
  const {hub} = context;
  const weekBets = myWeekBets();
  const picks = slip.picks.map((pick) => pickView(pick, context, weekBets));
  const sameGame = sameGameOf(slip.picks, context);
  const apartBecause = sameGame?.ok === false ? CALL_MESSAGES[sameGame.code] : null;
  const units = unitsOf(slip);
  const isParlay = units[0]?.key === 'parlay';
  const isGroupParlay = isParlay && !!slip.groupParlayId;
  // once placed it stands at the price it was taken at
  const sameGamePrice = slip.tickets[0]?.sameGamePrice ?? (sameGame?.ok ? sameGame.price : undefined);
  const priced = (legs: {price: number}[]) => ({legs, ...(isParlay && {sameGamePrice})});
  let totalStake = 0;
  let payout = 0;
  let counting = 0;
  for (const unit of units) {
    if (!unit.stake) continue;
    const views = picks.filter((view) => unit.picks.some((pick) => pick.key === view.key));
    const boosted = unit.useBoost && isBoostable(views.map((view) => view.price));
    const unitPayout = payoutOf(unit.stake, pricesOf(priced(views)), boosted ? BOOST_PERCENT : 0);
    totalStake += unit.stake;
    payout += unitPayout;
    counting += countingChips({stake: unit.stake, ...priced(views)});
    if (!isParlay)
      Object.assign(views[0], {
        stake: unit.stake,
        payout: unitPayout,
        toWin: unitPayout - unit.stake,
        isBoosted: boosted,
      });
  }
  const needsAccept = picks.some((pick) => pick.change?.needsAccept);
  const hasStakes = units.length > 0 && units.every((unit) => !!unit.stake);
  const phase = phaseOf(slip);
  const ticketCode = slip.tickets.find((ticket) => ticket.code)?.code;
  // what stands in the way of placing, whatever happened last time
  const blocker = needsAccept
    ? ODDS_MOVED
    : (picks.find((pick) => pick.problem)?.problem ??
      (isParlay ? apartBecause : null) ??
      (hasStakes ? refusalOf(slip, units, context) : null));
  const isPractice = isOutOfChips();
  const sameKindBets = weekBets.filter((bet) => bet.isPractice === isPractice);
  const rooms = picks.map(({marketId, isLive}) => ({
    chips: roomOnGame(sameKindBets, gameIdOf(marketId), isLive),
    isLive,
  }));
  const weekHas = countingChipsOf(weekBets.filter((bet) => !bet.isPractice && isStanding(bet)));
  const isWorthSaying = !isPractice && weekHas < CHIPS_FOR_A_COUNTED_WEEK && counting < totalStake / 2;
  const isOpen = phase === 'editing' || phase === 'rejected';
  const isOut = hub.isOffline && isOpen;
  const message = isOut ? OFFLINE_SLIP : ticketCode ? CALL_MESSAGES[ticketCode] : isOpen ? blocker : null;
  return {
    picks,
    phase,
    mode: isParlay ? 'parlay' : 'singles',
    canParlay: slip.picks.length > 1 && !apartBecause,
    apartBecause,
    isSameGame: isParlay && !!sameGame?.ok,
    isGroupParlay,
    parlayPrice: isParlay ? priceOf(priced(picks)) : null,
    totalStake,
    payout,
    toWin: payout - totalStake,
    canBoost: units.length > 0 && !isParlay && picks.some((pick) => pick.canBoost),
    boostsLeft: boostsLeft(weekBets, hub.week?.boostedGameId ?? null),
    canAllIn: units.length === 1 && (hub.chips ?? 0) > 0 && allInsLeft(weekBets) > 0,
    words:
      units.length > 1
        ? (apartBecause ?? 'Each pick is a bet of its own.')
        : !units.length
          ? null
          : !isParlay
            ? picks[0].words
            : sameGame?.ok
              ? sameGameInWords(sameGame.link)
              : isGroupParlay
                ? groupInWords(picks.length)
                : parlayInWords(picks.length),
    room: units.length === 1 ? rooms.reduce((least, room) => (room.chips < least.chips ? room : least)) : null,
    countingChips: isWorthSaying ? counting : null,
    message,
    canPlace: isOpen && hasStakes && blocker === null && !isOut && hub.status === 'ready',
    needsAccept,
  };
}
