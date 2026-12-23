/* From a bet slip to a Bet, or the reason it is refused. The server runs this inside the transaction that takes the
   stake; the phone runs it to grey out a slip before asking. */
import {gameLabel, selectionLabel} from './labels.ts';
import {
  allInsLeft,
  areOpposite,
  boostsLeftOn,
  chipsOnGame,
  GAME_LIMIT,
  isBroke,
  isStanding,
  LIVE_GAME_LIMIT,
  MAX_LEGS,
  MIN_STAKE,
} from './limits.ts';
import {BOOST_PERCENT, isBoostable, isSameOrBetterPrice, isValidPrice, payoutOf, pricesOf} from './odds.ts';
import type {GroupParlay} from './groupParlay.ts';
import {priceSameGame} from './sameGame.ts';
import type {Bet, BetLeg, Game, Market, PickReason, Selection, SelectionSide, Week} from './types.ts';
import {betVisibility} from './visibility.ts';

export const REFUSAL_CODES = [
  'marketSuspended',
  'marketClosed',
  'oddsChanged',
  'notEnoughChips',
  'stakeTooSmall',
  'gameLimit',
  'liveGameLimit',
  'bothSides',
  'sameGameParlay',
  'sameGameTied',
  'sameGameUnpriced',
  'tooManyLegs',
  'noBoostsLeft',
  'allInUsed',
  'bettingClosed',
  'notAMember',
  'noOtherSide',
  'groupParlayGone',
  'groupNotOn',
] as const;
export type RefusalCode = (typeof REFUSAL_CODES)[number];

export interface SlipLeg {
  marketId: string;
  side: SelectionSide;
  /** what the bettor was looking at */
  seenLine: number | null;
  seenPrice: number;
}
/** `placeBet`'s input */
export interface BetSlip {
  requestId: string;
  legs: SlipLeg[];
  /** a same game parlay's price on screen: it also moves with the sides not picked */
  seenSameGamePrice?: number | null;
  stake: number;
  useBoost: boolean;
  isAllIn: boolean;
  isShared: boolean;
  pickReason?: PickReason | null;
  tailedBetId?: string | null;
  fadedBetId?: string | null;
  /** the locked group parlay these legs are */
  groupParlayId?: string | null;
}
export interface BettingContext {
  memberId: string;
  week: Week;
  now: number;
  /** the slip's markets and their games, as the server just read them */
  markets: readonly Market[];
  games: readonly Game[];
  /** every bet this member made this week, whatever its status */
  weekBets: readonly Bet[];
  /** chips left, from the ledger (`bankrollOf`) */
  bankroll: number;
  /** the bet named by `tailedBetId` or `fadedBetId`, and the games it touches. Without it the link is dropped. */
  followed?: {bet: Bet; games: readonly Game[]} | null;
  /** the one named by `groupParlayId`. Without it the bet is refused: it would be shared for nothing. */
  groupParlay?: GroupParlay | null;
}
/** `marketId` says which leg, when it is one leg's fault */
export type BetDecision = {ok: true; bet: Bet} | {ok: false; code: RefusalCode; marketId: string | null};

const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
/** the same request is always the same bet, so a retry finds the first one. Throws on a malformed id. */
export function betIdOf(memberId: string, requestId: string): string {
  if (!REQUEST_ID.test(requestId)) throw new Error('requestId must be 8 to 64 letters, digits, _ or -');
  return `${memberId}.${requestId}`;
}

const refuse = (code: RefusalCode, marketId: string | null = null): BetDecision & {ok: false} => ({
  ok: false,
  code,
  marketId,
});

/** can this market take a bet right now? Null when it can. A game called off may yet be back on: suspended, not closed. */
export function marketRefusal(
  market: Market | undefined,
  game: Game | undefined,
  week: Pick<Week, 'finalizesAt'>,
  now: number,
): 'marketSuspended' | 'marketClosed' | null {
  if (game?.state === 'postponed' || game?.state === 'canceled') return 'marketSuspended';
  if (!market || !game || market.gameId !== game.id || market.status === 'closed') return 'marketClosed';
  // a game that ends in another week would carry chips out of this one
  if (game.startsAt >= week.finalizesAt) return 'marketClosed';
  if (market.phase === 'pregame' && (game.state !== 'scheduled' || now >= game.startsAt)) return 'marketClosed';
  if (market.phase === 'live' && game.state !== 'live') return 'marketClosed';
  return market.status === 'suspended' ? 'marketSuspended' : null;
}

export function legFrom(slipLeg: SlipLeg, market: Market, game: Game, selection: Selection): BetLeg {
  const isLive = market.phase === 'live';
  // a live leg keeps what the bettor saw until its hold ends (liveHold.ts); a pregame one takes the price just read
  const line = isLive ? slipLeg.seenLine : selection.line;
  const price = isLive ? slipLeg.seenPrice : selection.price;
  const {kind, prop} = market;
  const {side} = selection;
  return {
    gameId: game.id,
    league: game.league,
    marketId: market.id,
    marketKind: kind,
    phase: market.phase,
    side,
    line,
    price,
    prop,
    label: selectionLabel({kind, side, line, prop}, game),
    gameLabel: gameLabel(game),
    gameStartsAt: game.startsAt,
    result: 'open',
  };
}

function legsOf(slip: BetSlip, {markets, games, week, now}: BettingContext): BetLeg[] | (BetDecision & {ok: false}) {
  const legs: BetLeg[] = [];
  for (const slipLeg of slip.legs) {
    const market = markets.find((candidate) => candidate.id === slipLeg.marketId);
    const game = games.find((candidate) => candidate.id === market?.gameId);
    const refusal = marketRefusal(market, game, week, now);
    if (refusal || !market || !game) return refuse(refusal ?? 'marketClosed', slipLeg.marketId);
    const selection = market.selections.find((candidate) => candidate.side === slipLeg.side);
    // a prop priced one way only has no other side to bet; on any other market a missing side is a locked one
    if (!selection && market.kind === 'playerProp' && market.selections.length === 1)
      return refuse('noOtherSide', market.id);
    if (!selection || !isValidPrice(selection.price)) return refuse('marketSuspended', market.id);
    const {seenLine, seenPrice} = slipLeg;
    const isSeenSane = isValidPrice(seenPrice) && (seenLine === null) === (selection.line === null);
    if (!isSeenSane || (seenLine !== null && !Number.isFinite(seenLine))) return refuse('oddsChanged', market.id);
    const isWorse = seenLine !== selection.line || !isSameOrBetterPrice(selection.price, seenPrice);
    if (market.phase === 'pregame' && isWorse) return refuse('oddsChanged', market.id);
    legs.push(legFrom(slipLeg, market, game, selection));
  }
  return legs;
}

/** the one price of a slip with two picks from one game; undefined for any other */
function sameGamePriceOf(
  slip: BetSlip,
  legs: BetLeg[],
  {markets, games}: BettingContext,
): number | undefined | (BetDecision & {ok: false}) {
  const [{gameId}] = legs;
  if (new Set(legs.map((leg) => leg.gameId)).size === legs.length) return undefined;
  const game = games.find(({id}) => id === gameId);
  // with a pick from another game beside them the ticket would need two kinds of price
  if (!game || legs.some((leg) => leg.gameId !== gameId)) return refuse('sameGameParlay');
  const picks = legs.map(({marketId, side, price}) => ({
    market: markets.find(({id}) => id === marketId)!,
    side,
    price,
  }));
  const answer = priceSameGame(picks, game);
  if (!answer.ok) return refuse(answer.code);
  const seen = slip.seenSameGamePrice;
  return isValidPrice(seen) && isSameOrBetterPrice(answer.price, seen) ? answer.price : refuse('oddsChanged');
}

function limitRefusal(slip: BetSlip, legs: BetLeg[], sameKindBets: readonly Bet[]): (BetDecision & {ok: false}) | null {
  for (const leg of legs) {
    const isBothSides = sameKindBets.some(
      (bet) => isStanding(bet) && bet.legs.some((other) => other.result !== 'void' && areOpposite(leg, other)),
    );
    if (isBothSides) return refuse('bothSides', leg.marketId);
    const already = chipsOnGame(sameKindBets, leg.gameId);
    if (leg.phase === 'live' && already.live + slip.stake > LIVE_GAME_LIMIT)
      return refuse('liveGameLimit', leg.marketId);
    if (!slip.isAllIn && already.all + slip.stake > GAME_LIMIT) return refuse('gameLimit', leg.marketId);
  }
  return null;
}

/** Decides a slip. On `ok` the bet is ready to store with `ledgerFor(bet, …)`: `open`, or `pending` with a live leg. */
export function decideBet(slip: BetSlip, context: BettingContext): BetDecision {
  const {memberId, week, now, bankroll} = context;
  const id = betIdOf(memberId, slip.requestId);
  if (week.status !== 'open' || now < week.opensAt || now >= week.bettingClosesAt) return refuse('bettingClosed');
  if (slip.legs.length < 1 || slip.legs.length > MAX_LEGS) return refuse('tooManyLegs');
  if (!Number.isSafeInteger(slip.stake) || slip.stake < MIN_STAKE) return refuse('stakeTooSmall');

  const weekBets = context.weekBets.filter((bet) => bet.memberId === memberId && bet.weekId === week.id);
  const isPractice = isBroke(bankroll, weekBets);
  if (!isPractice && slip.stake > bankroll) return refuse('notEnoughChips');
  if (slip.isAllIn) {
    if (isPractice || allInsLeft(weekBets) === 0) return refuse('allInUsed');
    // all of it or it is not an All In: otherwise the flag would be a way around the per-game limit
    if (slip.stake !== bankroll) return refuse('notEnoughChips');
  }

  const legs = legsOf(slip, context);
  if (!Array.isArray(legs)) return legs;
  const sameGamePrice = sameGamePriceOf(slip, legs, context);
  if (typeof sameGamePrice === 'object') return sameGamePrice;
  const groupParlay = groupLinkOf(slip, legs, context);
  if (typeof groupParlay === 'string') return refuse(groupParlay);
  const priced = {legs, ...(sameGamePrice === undefined ? {} : {sameGamePrice})};
  const canBoost =
    isBoostable(legs.map((leg) => leg.price)) && boostsLeftOn(legs[0].gameId, weekBets, week.boostedGameId ?? null) > 0;
  if (slip.useBoost && (isPractice || !canBoost)) return refuse('noBoostsLeft');
  // practice bets and counted ones never share a limit
  const refusal = limitRefusal(
    slip,
    legs,
    weekBets.filter((bet) => bet.isPractice === isPractice),
  );
  if (refusal) return refusal;

  const boostPercent = slip.useBoost ? BOOST_PERCENT : 0;
  const isLive = legs.some((leg) => leg.phase === 'live');
  const {tailedBetId, fadedBetId} = followedIds(slip, legs, context);
  const bet: Bet = {
    id,
    memberId,
    weekId: week.id,
    ...priced,
    stake: slip.stake,
    payout: payoutOf(slip.stake, pricesOf(priced), boostPercent),
    boostPercent,
    isAllIn: slip.isAllIn,
    isPractice,
    status: isLive ? 'pending' : 'open',
    offeredPrice: null,
    offer: null,
    // a group parlay is everyone's to see
    isShared: slip.isShared || !!groupParlay,
    pickReason: slip.isShared ? (slip.pickReason ?? null) : null,
    tailedBetId,
    fadedBetId,
    ...(groupParlay && {groupParlay}),
    placedAt: now,
    acceptedAt: isLive ? null : now,
    settledAt: null,
  };
  return {ok: true, bet};
}

export interface FreshNumbers {
  marketId: string;
  side: SelectionSide;
  line: number | null;
  price: number;
  /** the other side's price, which a same game parlay's own price rests on too */
  otherPrice?: number;
}
/** what a slip's legs stand at now, for the phone to show and offer again */
export const freshNumbers = ({legs}: Pick<BetSlip, 'legs'>, markets: readonly Market[]): FreshNumbers[] =>
  legs.flatMap(({marketId, side}) => {
    const selections = markets.find(({id}) => id === marketId)?.selections ?? [];
    const [own, other] = [true, false].map((isOwn) => selections.find((one) => (one.side === side) === isOwn));
    return own ? [{marketId, side, line: own.line, price: own.price, ...(other && {otherPrice: other.price})}] : [];
  });

// ---- tails and fades

const OPPOSITE: Record<SelectionSide, SelectionSide | null> = {
  home: 'away',
  away: 'home',
  over: 'under',
  under: 'over',
  yes: null,
};

/** what to bet to fade a pick; null when the market is only offered one way */
export function oppositeSelection(market: Market, side: SelectionSide): Selection | null {
  return market.selections.find((selection) => selection.side === OPPOSITE[side]) ?? null;
}

/** a parlay has no opposite bet, so only singles can be faded */
export function canFade(bet: Bet, market: Market | undefined): boolean {
  return bet.legs.length === 1 && !!market && oppositeSelection(market, bet.legs[0].side) !== null;
}

const isSameQuestion = (a: BetLeg, b: BetLeg) =>
  a.gameId === b.gameId &&
  a.marketKind === b.marketKind &&
  a.prop?.playerId === b.prop?.playerId &&
  a.prop?.stat === b.prop?.stat;

/** The group parlay a slip says it is, with whose pick each leg is: only for someone on it, once it is locked, on the same
    picks (at today's lines), and before any of its games starts. */
function groupLinkOf(
  {groupParlayId}: BetSlip,
  legs: readonly BetLeg[],
  {groupParlay, memberId}: BettingContext,
): Bet['groupParlay'] | 'groupParlayGone' | 'groupNotOn' {
  if (!groupParlayId) return undefined;
  if (groupParlay?.id !== groupParlayId || groupParlay.lockedAt === null) return 'groupParlayGone';
  if (!groupParlay.legs.some((leg) => leg.memberId === memberId)) return 'groupNotOn';
  const pickedBy = legs.flatMap(
    (leg) =>
      groupParlay.legs.find((other) => leg.phase === 'pregame' && isSameQuestion(leg, other) && leg.side === other.side)
        ?.memberId ?? [],
  );
  const isWhole = pickedBy.length === legs.length && legs.length === groupParlay.legs.length;
  return isWhole ? {id: groupParlayId, pickedBy} : 'groupParlayGone';
}

/** Keeps a tail or fade link only when it is true and the followed bet was the bettor's to see: a link is a claim. */
function followedIds(slip: BetSlip, legs: BetLeg[], {followed, week, now, memberId}: BettingContext) {
  const none = {tailedBetId: null, fadedBetId: null};
  if (!followed || followed.bet.memberId === memberId || followed.bet.weekId !== week.id) return none;
  const {bet, games} = followed;
  if (betVisibility(bet, week, games, now) === 'hidden') return none;
  const isTail =
    slip.tailedBetId === bet.id &&
    legs.length === bet.legs.length &&
    legs.every((leg) => bet.legs.some((other) => isSameQuestion(leg, other) && leg.side === other.side));
  if (isTail) return {tailedBetId: bet.id, fadedBetId: null};
  const isFade =
    slip.fadedBetId === bet.id &&
    legs.length === 1 &&
    bet.legs.length === 1 &&
    isSameQuestion(legs[0], bet.legs[0]) &&
    legs[0].side === OPPOSITE[bet.legs[0].side];
  return isFade ? {tailedBetId: null, fadedBetId: bet.id} : none;
}
