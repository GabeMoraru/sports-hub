/* THE BET SLIP. An odds button calls `toggleSelection(marketId, side)` and lights up when `isOnSlip(marketId, side)`.
   The sheet draws `slipView()` (use it in `$derived`): picks with their current price, `change` (the old line and price)
   when it moved, `problem` when suspended or closed, to-win amounts, `message` (one sentence, or null) and `canPlace`.
     setStake(chips, key?)   the slip's stake; with a pick's key, that single's own
     setMode('singles' | 'parlay'), setBoost(on, key?), setAllIn(on), setShared(on), setPickReason(reason), removePick(key), clearSlip()
     acceptChanges()         agrees to the new numbers (then Place again); declineChanges() takes those picks off
     placeSlip()             sends it. `slipView().phase`: 'placing' → 'accepted' | 'pending' (live hold) |
                             'oddsChanged' | 'rejected'. `slip.tickets` says how each single went.
     answerOffer(accept)     a live bet held on a worse price (phase 'oddsChanged', ticket has a betId)
     takeGroupParlay(parlay) the same from a locked group parlay (groupParlays.ts)
     tail(bet) / fade(bet)   fill the slip from another member's bet (false when its lines are gone, or while `isSending()`);
                             following.ts says when to offer them
   A bet the book has leaves with the next change to the slip; call dropSentBets() on the way out of its screen. */
import {haptic} from '../kit/haptics.ts';
import {addReloadGuard} from '../kit/update.ts';
import {betIdOf, canFade, oppositeSelection} from '../model/betting.ts';
import {serverNow} from './clock.svelte.ts';
import type {PublicBet} from './hubSource.ts';
import {CallError} from './hubSource.ts';
import {hub, loadedSource, marketById, showLive} from './hub.svelte.ts';
import {marketForLeg, pregameMarketFor} from './following.ts';
import {gameIdOf, isLiveMarket} from './marketIds.ts';
import type {GroupParlay} from '../model/groupParlay.ts';
import type {Bet, BetLeg, Market, PickReason, SelectionSide} from '../model/types.ts';
import type {Slip, SlipPick, SlipView, Ticket} from './slipTypes.ts';
import {currentNumbers, inputFor, sameGameOf, unitsOf, viewOf, type Unit} from './slipView.ts';

export type {PickView, Slip, SlipPhase, SlipPick, SlipView, Ticket, TicketPhase} from './slipTypes.ts';

const emptySlip = (): Slip => ({
  picks: [],
  mode: 'singles',
  stake: null,
  boostOn: null,
  isAllIn: false,
  isShared: false,
  pickReason: null,
  tailedBetId: null,
  fadedBetId: null,
  groupParlayId: null,
  tickets: [],
});

export const slip: Slip = $state(emptySlip());
/** Bets sent and not yet known to be placed: request ids by the picks they are on, and only by those, so a retry is the
    same bet though its price or stake moved meanwhile. One is dropped when its bet is seen, never on a refusal: an earlier
    try may still be on its way, and a refused bet is kept nowhere, so its id is free to use again. */
const awaited: Record<string, string> = $state({});
const picksOf = (unit: Unit) =>
  unit.picks
    .map((pick) => pick.key)
    .sort()
    .join('+');

addReloadGuard(() => slip.picks.length > 0);

const context = () => ({hub, marketById, now: serverNow()});
export const slipView = (): SlipView => viewOf(slip, context());
export const isOnSlip = (marketId: string, side: SelectionSide) =>
  slip.picks.some((pick) => pick.key === `${marketId}:${side}`);

/** a bet is in the air: nothing about the slip changes until the server has answered */
export const isSending = () => slip.tickets.some((ticket) => ticket.phase === 'placing');
/** the book has this bet, placed or held: it is followed in My bets, and sent again it would be a second one */
const isWithTheBook = ({phase, betId}: Ticket) =>
  phase === 'accepted' || phase === 'pending' || (phase === 'oddsChanged' && !!betId);

/** what the book has leaves the slip; what is still to be placed stays */
export function dropSentBets() {
  const sent = slip.tickets.filter(isWithTheBook).map((ticket) => ticket.key);
  if (!sent.length || isSending()) return;
  const left = sent.includes('parlay') ? [] : slip.picks.filter((pick) => !sent.includes(pick.key));
  if (!left.length) return clearSlip();
  slip.picks = left;
  slip.tickets = slip.tickets.filter((ticket) => !sent.includes(ticket.key));
  if (slip.boostOn && sent.includes(slip.boostOn)) slip.boostOn = null;
}

/** any change after an answer starts over; nothing changes while a bet is in the air */
function editing(): boolean {
  if (isSending()) return false;
  dropSentBets();
  slip.tickets = [];
  for (const pick of slip.picks) pick.placed = null;
  return true;
}

export function clearSlip() {
  Object.assign(slip, emptySlip());
}

/** The slip as it can be taken up again after the page was loaded anew under it: a tapped notification does that on an
    iPhone (push/leftOff.ts). A bet still in the air goes back to being looked for among mine. */
export const slipToKeep = () => $state.snapshot({slip, awaited});
export function takeUpSlip(kept: ReturnType<typeof slipToKeep>) {
  if (slip.picks.length) return;
  Object.assign(slip, emptySlip(), kept.slip);
  if (slip.tickets.some((ticket) => ticket.phase === 'placing')) slip.tickets = [];
  Object.assign(awaited, kept.awaited);
}

const canShareTicket = () => sameGameOf(slip.picks, context())?.ok !== false;

function pickFor(market: Market, side: SelectionSide): SlipPick | null {
  const selection = market.selections.find((one) => one.side === side);
  if (!selection) return null;
  return {
    key: `${market.id}:${side}`,
    marketId: market.id,
    side,
    seenLine: selection.line,
    seenPrice: selection.price,
    stake: null,
    offered: null,
    placed: null,
  };
}

export function removePick(key: string) {
  if (!editing()) return;
  slip.picks = slip.picks.filter((pick) => pick.key !== key);
  slip.groupParlayId = null;
  if (slip.boostOn === key) slip.boostOn = null;
  if (slip.picks.length < 2) slip.mode = 'singles';
  if (!slip.picks.length) clearSlip();
}

export function toggleSelection(marketId: string, side: SelectionSide) {
  const market = marketById(marketId);
  if (!market) return;
  haptic();
  if (isOnSlip(marketId, side)) return removePick(`${marketId}:${side}`);
  const pick = pickFor(market, side);
  if (!pick || market.status !== 'open' || !editing()) return;
  const couldParlay = slip.picks.length > 0 && canShareTicket();
  // the other side of the same market replaces this one
  slip.picks = [...slip.picks.filter((one) => one.marketId !== marketId), pick];
  slip.tailedBetId = slip.fadedBetId = slip.groupParlayId = null;
  // like a sportsbook: a second pick makes it a parlay, unless the two can't share a ticket
  if (!canShareTicket()) slip.mode = 'singles';
  else if (slip.picks.length === 2 && couldParlay) slip.mode = 'parlay';
  syncAllIn();
}

/** All In means all of it, on one bet */
function syncAllIn() {
  if (!slip.isAllIn) return;
  if (unitsOf(slip).length !== 1) slip.isAllIn = false;
  else {
    slip.stake = hub.chips;
    for (const pick of slip.picks) pick.stake = null;
  }
}

export function setStake(chips: number | null, key?: string) {
  if (!editing()) return;
  const stake = chips === null || !Number.isFinite(chips) || chips <= 0 ? null : Math.floor(chips);
  const pick = key ? slip.picks.find((one) => one.key === key) : null;
  if (pick) pick.stake = stake;
  else slip.stake = stake;
  slip.isAllIn = false;
}

export function setMode(mode: Slip['mode']) {
  if (!editing()) return;
  slip.mode = mode;
  if (mode === 'parlay') slip.boostOn = null;
  syncAllIn();
}

export function setBoost(on: boolean, key = slip.picks[0]?.key) {
  if (!editing()) return;
  haptic();
  slip.boostOn = on ? (key ?? null) : null;
}

export function setAllIn(on: boolean) {
  if (!editing()) return;
  haptic();
  slip.isAllIn = on && unitsOf(slip).length === 1;
  if (slip.isAllIn) syncAllIn();
  else slip.stake = null;
}

export function setShared(on: boolean) {
  if (!editing()) return;
  haptic();
  slip.isShared = on;
  if (!on) slip.pickReason = null;
}

/** null: none, as at first */
export function setPickReason(reason: PickReason | null) {
  if (!editing()) return;
  haptic();
  slip.pickReason = reason;
}

export function acceptChanges() {
  if (!editing()) return;
  for (const pick of slip.picks) {
    const {line, price} = currentNumbers(pick, marketById(pick.marketId));
    pick.seenLine = line;
    pick.seenPrice = price;
  }
}

/** no to the new numbers: the picks they are on leave the slip */
export function declineChanges() {
  for (const {key, change} of slipView().picks) if (change?.needsAccept) removePick(key);
}

/** fills the slip with these picks as they can be taken now; false when one can't, or while a bet is sent */
function takeLegs(
  legs: readonly BetLeg[],
  marketFor: (leg: BetLeg) => Market | null,
  link: Pick<Partial<Slip>, 'tailedBetId' | 'groupParlayId'>,
): boolean {
  if (isSending()) return false;
  const picks = legs.map((leg) => {
    const market = marketFor(leg);
    return market && pickFor(market, leg.side);
  });
  if (picks.some((pick) => !pick)) return false;
  clearSlip();
  slip.picks = picks as SlipPick[];
  slip.mode = picks.length > 1 ? 'parlay' : 'singles';
  Object.assign(slip, link);
  haptic();
  return true;
}
export const tail = (bet: Bet | PublicBet) => takeLegs(bet.legs, marketForLeg, {tailedBetId: bet.id});
/** a locked group parlay, for someone with a pick on it */
export const takeGroupParlay = ({id, legs}: GroupParlay) => takeLegs(legs, pregameMarketFor, {groupParlayId: id});

export function fade(bet: Bet | PublicBet): boolean {
  if (isSending()) return false;
  const leg = bet.legs[0];
  const market = leg && marketForLeg(leg);
  if (!market || !canFade(bet as Bet, market)) return false;
  const other = oppositeSelection(market, leg.side);
  const pick = other && pickFor(market, other.side);
  if (!pick) return false;
  clearSlip();
  slip.picks = [pick];
  slip.fadedBetId = bet.id;
  haptic();
  return true;
}

/** what the server has of a sent bet: how it went and, while it stands, the numbers it stands at */
function showBet(key: string, bet: Bet) {
  setTicket(ticketFor(key, bet));
  const isStanding = bet.status !== 'rejected' && bet.status !== 'oddsChanged';
  for (const leg of bet.legs) {
    const pick = slip.picks.find((one) => one.key === `${leg.marketId}:${leg.side}`);
    if (pick) pick.placed = isStanding ? leg : null;
  }
}

function setTicket(ticket: Ticket) {
  const index = slip.tickets.findIndex((one) => one.key === ticket.key);
  if (index < 0) slip.tickets.push(ticket);
  else slip.tickets[index] = ticket;
}

const ticketFor = (key: string, bet: Bet): Ticket => ({
  key,
  betId: bet.id,
  phase:
    bet.status === 'pending' || bet.status === 'oddsChanged'
      ? bet.status
      : bet.status === 'rejected'
        ? 'rejected'
        : 'accepted',
  code: bet.status === 'rejected' ? 'marketSuspended' : null,
  sameGamePrice: bet.sameGamePrice,
  placedAt: bet.placedAt,
});

/** singles that went through leave the slip once the rest need another look */
function dropPlaced() {
  const isPlaced = ({phase}: Ticket) => phase === 'accepted' || phase === 'pending';
  if (slip.tickets.every(isPlaced)) return;
  const placed = slip.tickets.filter(isPlaced).map((ticket) => ticket.key);
  slip.picks = slip.picks.filter((pick) => !placed.includes(pick.key));
}

/** the bet is placed: the slip shows the one the server has, which a first try may have sent with another stake */
function showPlaced(unit: Unit, bet: Bet) {
  delete awaited[picksOf(unit)];
  if (unit.stake !== bet.stake) {
    if (unit.key === 'parlay') slip.stake = bet.stake;
    else unit.picks[0].stake = bet.stake;
  }
  showBet(unit.key, bet);
}

/** a bet whose answer was lost turned up among mine: it is not offered again */
function settleAwaited(bets: readonly Bet[]) {
  if (!hub.memberId || isSending()) return;
  for (const [picks, requestId] of Object.entries(awaited)) {
    const betId = betIdOf(hub.memberId, requestId);
    const bet = bets.find((one) => one.id === betId);
    if (!bet) continue;
    const unit = unitsOf(slip).find((one) => picksOf(one) === picks);
    if (!unit) delete awaited[picks];
    else if (slip.tickets.length || unitsOf(slip).length === 1) {
      showPlaced(unit, bet);
      dropPlaced();
    } else {
      // changed since: the rest of the slip is still being written
      delete awaited[picks];
      removePick(unit.key);
    }
  }
}

/** follows sent bets to their answer (the server writes it on the bet), and the live prices of what is picked */
$effect.root(() => {
  // A live price is only heard while its game is followed. The board that offered it lets go as it leaves the screen, so
  // from the tap on the slip follows it: else the pick reads as closed the moment the slip opens
  const liveGameIds = $derived(
    [
      ...new Set(
        slip.picks
          .map((pick) => pick.marketId)
          .filter(isLiveMarket)
          .map(gameIdOf),
      ),
    ]
      .sort()
      .join(' '),
  );
  $effect(() => {
    const releases = liveGameIds ? liveGameIds.split(' ').map(showLive) : [];
    return () => releases.forEach((release) => release());
  });
  // an All In stays all of it when another bet settles meanwhile, also after being refused for the old amount
  $effect(() => {
    const canFollow = slip.tickets.every((ticket) => ticket.phase === 'rejected');
    if (!slip.isAllIn || !canFollow || hub.chips === null || slip.stake === hub.chips) return;
    slip.tickets = [];
    slip.stake = hub.chips;
  });
  $effect(() => {
    for (const ticket of slip.tickets) {
      if (!ticket.betId || (ticket.phase !== 'pending' && ticket.phase !== 'oddsChanged')) continue;
      const bet = hub.myBets?.find((one) => one.id === ticket.betId);
      if (bet && bet.status !== ticket.phase && bet.placedAt >= (ticket.placedAt ?? 0)) showBet(ticket.key, bet);
    }
  });
  $effect(() => settleAwaited(hub.myBets ?? []));
});

export async function placeSlip() {
  if (!slipView().canPlace) return;
  haptic();
  const now = context();
  const sends = unitsOf(slip).map((unit) => {
    const requestId = (awaited[picksOf(unit)] ??= crypto.randomUUID());
    return {unit, input: inputFor(slip, unit, requestId, now)};
  });
  slip.tickets = sends.map(({unit}) => ({key: unit.key, phase: 'placing', betId: null, code: null}));
  const source = await loadedSource();
  let isCutOff = false;
  for (const {unit, input} of sends) {
    try {
      // the rest would only wait as long for the same silence
      if (isCutOff) throw new CallError('offline');
      showPlaced(unit, await source.placeBet(input));
    } catch (error) {
      const {code, legs} = error instanceof CallError ? error : new CallError('unknown', {cause: error});
      isCutOff ||= code === 'offline';
      if (!(error instanceof CallError)) console.error('Placing a bet failed', error);
      for (const {marketId, side, line, price, otherPrice} of legs) {
        const pick = slip.picks.find((one) => one.key === `${marketId}:${side}`);
        if (pick) pick.offered = {line, price, otherPrice, seenAt: serverNow()};
      }
      setTicket({key: unit.key, betId: null, phase: code === 'oddsChanged' ? 'oddsChanged' : 'rejected', code});
    }
  }
  dropPlaced();
}

export async function answerOffer(accept: boolean) {
  const ticket = slip.tickets.find((one) => one.phase === 'oddsChanged' && one.betId);
  if (!ticket?.betId) return;
  setTicket({...ticket, phase: 'placing'});
  try {
    const bet = await (await loadedSource()).answerOddsChange(ticket.betId, accept);
    if (accept) showBet(ticket.key, bet);
    else clearSlip();
  } catch (error) {
    const code = error instanceof CallError ? error.code : 'unknown';
    setTicket({...ticket, code});
  }
}
