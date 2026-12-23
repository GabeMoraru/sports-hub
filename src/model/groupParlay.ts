/* The group parlay: one ticket several members build together, a pick each from games not started, which each of them may
   then bet with their own chips. Pure, over the week's one document (groupParlays/{weekId}): the server stores what these
   return, the phone reads it the same way. Nothing runs by the clock: a ticket whose first game has started is over for
   whoever looks, and leaves the document with the next change. */
import {legFrom, marketRefusal, type RefusalCode} from './betting.ts';
import {MAX_LEGS} from './limits.ts';
import {isValidPrice} from './odds.ts';
import type {Bet, BetLeg, Game, Market, SelectionSide, Week} from './types.ts';

export const MIN_GROUP_LEGS = 3;
/** the ticket locks by itself with this many */
export const MAX_GROUP_LEGS = MAX_LEGS;
/** Being built or locked, everyone's together: it bounds the document. One that lapsed no longer counts. */
export const GROUP_PARLAYS_A_WEEK = 12;
/** of those, the ones one member may have started */
export const GROUP_STARTS_A_WEEK = 3;

export const GROUP_REFUSAL_CODES = [
  'groupParlayLocked',
  'groupGameTaken',
  'groupParlayOpen',
  'groupParlaysFull',
  'groupTooShort',
  'groupNotStarter',
] as const;
export type GroupRefusalCode = (typeof GROUP_REFUSAL_CODES)[number];

/** a pick and whose it is; line and price as they stood when it was picked */
export interface GroupLeg extends BetLeg {
  /** empty: someone who has left Sports Hub since it was locked */
  memberId: string;
  pickedAt: number;
}
export interface GroupParlay {
  id: string;
  /** in the order they were picked; never empty */
  legs: GroupLeg[];
  startedAt: number;
  lockedAt: number | null;
}
/** groupParlays/{weekId}: one document, so a phone reads one and hears every change */
export interface WeekOfGroupParlays {
  weekId: string;
  parlays: GroupParlay[];
}

export interface GroupMoment {
  week: Pick<Week, 'bettingClosesAt'>;
  /** the games of the picks, as far as they are known */
  games: readonly Pick<Game, 'id' | 'state' | 'startsAt'>[];
  now: number;
}

/** Who may lock it: whoever has been on it longest. That is who started it, until they take their pick back. */
export const starterOf = ({legs}: GroupParlay): string => legs[0].memberId;
export const contributorsOf = ({legs}: GroupParlay): string[] => legs.flatMap(({memberId}) => memberId || []);
export const pickOfMember = ({legs}: GroupParlay, memberId: string | null) =>
  legs.find((leg) => !!memberId && leg.memberId === memberId) ?? null;

/** when it lapses, or can no longer be bet: its first game starts, or betting closes */
export function groupEndsAt({legs}: GroupParlay, {week, games}: Omit<GroupMoment, 'now'>): number {
  const starts = legs.map(({gameId, gameStartsAt}) => {
    const game = games.find(({id}) => id === gameId);
    if (game?.state === 'live' || game?.state === 'final') return Math.min(game.startsAt, gameStartsAt);
    return game?.startsAt ?? gameStartsAt;
  });
  return Math.min(week.bettingClosesAt, ...starts);
}

/** open: being built. locked: may be bet. lapsed: never locked in time. played: its first game is under way */
export type GroupStage = 'open' | 'locked' | 'lapsed' | 'played';
export function groupStage(parlay: GroupParlay, moment: GroupMoment): GroupStage {
  const isUnderWay = moment.games.some(
    ({id, state}) => (state === 'live' || state === 'final') && parlay.legs.some((leg) => leg.gameId === id),
  );
  const isOver = isUnderWay || moment.now >= groupEndsAt(parlay, moment);
  if (parlay.lockedAt !== null) return isOver ? 'played' : 'locked';
  return isOver ? 'lapsed' : 'open';
}

/** The week's tickets as they stand: a pick on a game called off comes off while its ticket is open, and one that lapsed, or
    has no pick left, is gone. */
export function standingParlays(parlays: readonly GroupParlay[], moment: GroupMoment): GroupParlay[] {
  const calledOff = moment.games.filter(({state}) => state === 'postponed' || state === 'canceled').map(({id}) => id);
  return parlays
    .map((parlay) =>
      parlay.lockedAt !== null || !parlay.legs.some(({gameId}) => calledOff.includes(gameId))
        ? parlay
        : {...parlay, legs: parlay.legs.filter(({gameId}) => !calledOff.includes(gameId))},
    )
    .filter((parlay) => parlay.legs.length > 0 && groupStage(parlay, moment) !== 'lapsed');
}

type Refused = {ok: false; code: GroupRefusalCode | RefusalCode};
/** `parlay`: the one that was changed; null once its last pick is off */
export type GroupChange = {ok: true; parlays: GroupParlay[]; parlay: GroupParlay | null} | Refused;
const refuse = (code: Refused['code']): Refused => ({ok: false, code});

/** a pick as it goes on the ticket, from the market as the server has it */
export function groupLegOf(
  {marketId, side}: {marketId: string; side: SelectionSide},
  {
    memberId,
    market,
    game,
    week,
    now,
  }: {memberId: string; market: Market | undefined; game: Game | undefined; week: Week; now: number},
): {ok: true; leg: GroupLeg} | Refused {
  if (week.status !== 'open' || now >= week.bettingClosesAt) return refuse('bettingClosed');
  const refusal = marketRefusal(market, game, week, now);
  if (refusal || !market || !game || market.phase !== 'pregame') return refuse(refusal ?? 'marketClosed');
  const selection = market.selections.find((one) => one.side === side);
  if (!selection || !isValidPrice(selection.price)) return refuse('marketSuspended');
  const leg = legFrom({marketId, side, seenLine: selection.line, seenPrice: selection.price}, market, game, selection);
  return {ok: true, leg: {...leg, memberId, pickedAt: now}};
}

/** the open ticket with this id, or why it cannot be changed */
function openParlay(parlays: readonly GroupParlay[], id: string): {ok: true; parlay: GroupParlay} | Refused {
  const parlay = parlays.find((one) => one.id === id);
  if (!parlay) return refuse('groupParlayGone');
  return parlay.lockedAt === null ? {ok: true, parlay} : refuse('groupParlayLocked');
}
const changed = (parlays: readonly GroupParlay[], parlay: GroupParlay): GroupChange => ({
  ok: true,
  parlays: parlays.map((one) => (one.id === parlay.id ? parlay : one)),
  parlay,
});

export function startGroupParlay(
  parlays: readonly GroupParlay[],
  {id, leg}: {id: string; leg: GroupLeg},
  moment: GroupMoment,
): GroupChange {
  const standing = standingParlays(parlays, moment);
  const own = standing.filter((parlay) => starterOf(parlay) === leg.memberId);
  if (own.some(({lockedAt}) => lockedAt === null)) return refuse('groupParlayOpen');
  if (standing.length >= GROUP_PARLAYS_A_WEEK || own.length >= GROUP_STARTS_A_WEEK) return refuse('groupParlaysFull');
  const parlay: GroupParlay = {id, legs: [leg], startedAt: moment.now, lockedAt: null};
  return {ok: true, parlays: [...standing, parlay], parlay};
}

/** adds a member's pick, or puts it in the place of the one they had */
export function addGroupPick(
  parlays: readonly GroupParlay[],
  {id, leg}: {id: string; leg: GroupLeg},
  moment: GroupMoment,
): GroupChange {
  const standing = standingParlays(parlays, moment);
  const before = standing.find((parlay) => parlay.id === id);
  const own = before && pickOfMember(before, leg.memberId);
  // a retry whose first try went through, and locked it perhaps
  if (own?.marketId === leg.marketId && own.side === leg.side) return {ok: true, parlays: standing, parlay: before!};
  const found = openParlay(standing, id);
  if (!found.ok) return found;
  const {parlay} = found;
  if (parlay.legs.some(({gameId, memberId}) => gameId === leg.gameId && memberId !== leg.memberId))
    return refuse('groupGameTaken');
  const legs = own ? parlay.legs.map((one) => (one === own ? leg : one)) : [...parlay.legs, leg];
  return changed(standing, {...parlay, legs, lockedAt: legs.length >= MAX_GROUP_LEGS ? moment.now : null});
}

export function takeBackGroupPick(
  parlays: readonly GroupParlay[],
  {id, memberId}: {id: string; memberId: string},
  moment: GroupMoment,
): GroupChange {
  const standing = standingParlays(parlays, moment);
  const found = openParlay(standing, id);
  if (!found.ok) return found;
  const legs = found.parlay.legs.filter((leg) => leg.memberId !== memberId);
  if (legs.length) return changed(standing, {...found.parlay, legs});
  return {ok: true, parlays: standing.filter((parlay) => parlay.id !== id), parlay: null};
}

export function lockGroupParlay(
  parlays: readonly GroupParlay[],
  {id, memberId}: {id: string; memberId: string},
  moment: GroupMoment,
): GroupChange {
  const standing = standingParlays(parlays, moment);
  const parlay = standing.find((one) => one.id === id);
  if (!parlay) return refuse('groupParlayGone');
  if (starterOf(parlay) !== memberId) return refuse('groupNotStarter');
  // locked already: a retry, or the sixth pick was faster
  if (parlay.lockedAt !== null) return {ok: true, parlays: standing, parlay};
  if (parlay.legs.length < MIN_GROUP_LEGS) return refuse('groupTooShort');
  return changed(standing, {...parlay, lockedAt: moment.now});
}

/** Someone's account is removed: their pick comes off an open ticket. A locked one never changes, but forgets whose it was. */
export const withoutMember = (parlays: readonly GroupParlay[], memberId: string): GroupParlay[] =>
  parlays
    .map((parlay) => ({
      ...parlay,
      legs:
        parlay.lockedAt === null
          ? parlay.legs.filter((leg) => leg.memberId !== memberId)
          : parlay.legs.map((leg) => (leg.memberId === memberId ? {...leg, memberId: ''} : leg)),
    }))
    .filter(({legs}) => legs.length > 0);

/** who had this group parlay, from the bets one may see. A held or refused bet never was one. */
export const holdersOf = (
  groupParlayId: string,
  bets: readonly Pick<Bet, 'memberId' | 'groupParlay' | 'status'>[],
): string[] => [
  ...new Set(
    bets
      .filter(({groupParlay, status}) => groupParlay?.id === groupParlayId && status !== 'rejected')
      .map(({memberId}) => memberId),
  ),
];
