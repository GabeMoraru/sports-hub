/* Group parlays as the screens show them, and what may be done with one. Read inside `$derived`; `now` from a ticker, since
   one lapses by the clock. The rules are in src/model/groupParlay.ts, betting one is betSlip.svelte.ts `takeGroupParlay`. */
import {
  contributorsOf,
  groupEndsAt,
  groupStage,
  pickOfMember,
  standingParlays,
  starterOf,
  type GroupLeg,
  type GroupMoment,
  type GroupParlay,
  type GroupStage,
} from '../model/groupParlay.ts';
import {holdersOf} from '../model/follows.ts';
import {marketRefusal} from '../model/betting.ts';
import {relabel, selectionLabel} from '../model/labels.ts';
import {parlayPrice, priceOf} from '../model/odds.ts';
import type {Bet, SelectionSide} from '../model/types.ts';
import {slip} from './betSlip.svelte.ts';
import {serverNow} from './clock.svelte.ts';
import {pregameMarketFor} from './following.ts';
import {gameById, hub, loadedSource, marketById} from './hub.svelte.ts';
import type {PublicBet} from './hubSource.ts';
import {gameIdOf, isLiveMarket} from './marketIds.ts';

export interface GroupLegView {
  leg: GroupLeg;
  /** at today's line, or as it was picked when it has none now */
  label: string;
  price: number;
  /** its line is up: the ticket can be bet only while every one is */
  isOffered: boolean;
}
export interface GroupView {
  id: string;
  stage: GroupStage;
  isLocked: boolean;
  lockedAt: number | null;
  legs: GroupLegView[];
  /** all of them together: at today's prices, or as I took it */
  price: number;
  /** when it lapses or can no longer be bet, and the game that does it; null: betting closes first */
  endsAt: number;
  endedBy: string | null;
  starterId: string;
  contributorIds: string[];
  myLeg: GroupLeg | null;
  /** of those with a pick on it, how many have bet it */
  holders: number;
  myBet: Bet | null;
  /** one of theirs that anyone may tail */
  shownBet: PublicBet | null;
}

const gamesOf = (parlays: readonly GroupParlay[]) =>
  parlays.flatMap(({legs}) => legs.flatMap(({gameId}) => gameById(gameId) ?? []));
const momentOf = (parlays: readonly GroupParlay[], now: number): GroupMoment | null =>
  hub.week ? {week: hub.week, games: gamesOf(parlays), now} : null;

function legView(leg: GroupLeg): GroupLegView {
  const selection = pregameMarketFor(leg)?.selections.find(({side}) => side === leg.side);
  if (!selection) return {leg, label: leg.label, price: leg.price, isOffered: false};
  return {leg, label: relabel(leg, selection.line), price: selection.price, isOffered: true};
}

function viewOf(parlay: GroupParlay, moment: GroupMoment): GroupView {
  const legs = parlay.legs.map(legView);
  const myBet = hub.myBets?.find((bet) => bet.groupParlay?.id === parlay.id && bet.status !== 'rejected') ?? null;
  const contributorIds = contributorsOf(parlay);
  const endsAt = groupEndsAt(parlay, moment);
  const startOf = ({gameId, gameStartsAt}: GroupLeg) => gameById(gameId)?.startsAt ?? gameStartsAt;
  return {
    id: parlay.id,
    stage: groupStage(parlay, moment),
    isLocked: parlay.lockedAt !== null,
    lockedAt: parlay.lockedAt,
    legs,
    price: myBet ? priceOf(myBet) : parlayPrice(legs.map(({price}) => price)),
    endsAt,
    endedBy: parlay.legs.find((leg) => startOf(leg) <= endsAt)?.gameLabel ?? null,
    starterId: starterOf(parlay),
    contributorIds,
    myLeg: pickOfMember(parlay, hub.memberId),
    holders: holdersOf(parlay.id, [...(hub.myBets ?? []), ...(hub.otherBets ?? [])]).filter((id) =>
      contributorIds.includes(id),
    ).length,
    myBet,
    shownBet: hub.otherBets?.find((bet) => bet.groupParlay?.id === parlay.id && bet.status === 'open') ?? null,
  };
}

/** The ones being built or still to be bet: mine first, then the one that ends soonest. */
export function currentGroupParlays(now: number): GroupView[] {
  const all = hub.groupParlays ?? [];
  const moment = momentOf(all, now);
  if (!moment || hub.week?.status !== 'open') return [];
  return standingParlays(all, moment)
    .map((parlay) => viewOf(parlay, moment))
    .filter(({stage}) => stage === 'open' || stage === 'locked')
    .sort((a, b) => Number(!!b.myLeg) - Number(!!a.myLeg) || a.endsAt - b.endsAt);
}

/** one by its id, also once it is over; null when it is gone, undefined while loading */
export function groupParlayById(id: string, now: number): GroupView | null | undefined {
  if (!hub.groupParlays || !hub.week) return undefined;
  const parlay = hub.groupParlays.find((one) => one.id === id);
  const moment = parlay && momentOf([parlay], now);
  if (!parlay || !moment) return null;
  // over, it stays readable as it was
  const [standing] = standingParlays([parlay], moment);
  return standing || groupStage(parlay, moment) === 'lapsed' ? viewOf(standing ?? parlay, moment) : null;
}

export interface GroupCandidate {
  marketId: string;
  side: SelectionSide;
  label: string;
  gameId: string;
}
/** the picks on my slip that a group parlay could take: before the start, and on offer */
export function groupCandidates(now: number): GroupCandidate[] {
  const {week} = hub;
  if (week?.status !== 'open' || slip.groupParlayId) return [];
  return slip.picks.flatMap(({marketId, side}) => {
    const market = marketById(marketId);
    const game = gameById(gameIdOf(marketId));
    const selection = market?.selections.find((one) => one.side === side);
    if (!market || !game || !selection || isLiveMarket(marketId) || marketRefusal(market, game, week, now)) return [];
    const {line} = selection;
    return [
      {
        marketId,
        side,
        gameId: game.id,
        label: selectionLabel({kind: market.kind, side, line, prop: market.prop}, game),
      },
    ];
  });
}
/** can this pick go on it, or take the place of mine? */
export const canTakePick = ({stage, legs}: GroupView, {gameId}: GroupCandidate) =>
  stage === 'open' && !legs.some(({leg}) => leg.gameId === gameId && leg.memberId !== hub.memberId);

/** Null id: starts one. What comes back is what the watch will say too: it is put in at once, so a screen opened for it finds it. */
export async function addToGroupParlay(groupParlayId: string | null, {marketId, side}: GroupCandidate) {
  return showAnswer(await (await loadedSource()).addToGroupParlay({groupParlayId, marketId, side}));
}
export const takeBackGroupPick = async (id: string) => (await loadedSource()).takeBackGroupPick(id);
export const lockGroupParlay = async (id: string) => showAnswer(await (await loadedSource()).lockGroupParlay(id));

function showAnswer(parlay: GroupParlay | null) {
  if (parlay && !hub.groupParlays?.some(({id}) => id === parlay.id))
    hub.groupParlays = [...(hub.groupParlays ?? []), parlay];
  return parlay;
}
/** my own part of it is this fresh: shown happening, not as if it always stood there */
const FRESH_MS = 8000;
export const isFresh = (at: number | null) => at !== null && serverNow() - at < FRESH_MS;
