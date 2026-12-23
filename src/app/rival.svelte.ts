/* My rival of the week as I may see it now: who it is, our series, and the two weeks side by side. Two things about it are
   told once, on Home: how last week between us came out (`verdict`), and then this week's draw. Both wait for my own
   results and for whatever the season's end has to say, since who I am drawn against tells whether I am out of the bracket.
   Until the draw has been watched no other screen names the rival either. The rules are src/model/rival.ts. */
import {
  isSeriesTurned,
  rivalMeetings,
  rivalOutcome,
  rivalsOf,
  seriesBefore,
  type RivalMeeting,
  type RivalOutcome,
} from '../model/rival.ts';
import {newestWeek} from '../model/keptRecap.ts';
import type {HeadToHead} from '../model/types.ts';
import {serverNow} from './clock.svelte.ts';
import {crownHidden} from './crowning.ts';
import {hub, memberById, recordAgainst, showHistory} from './hub.svelte.ts';
import {plateHidden} from './plate.ts';
import {OFFERED_FOR_MS} from './recap.svelte.ts';
import {isStretchOn, stretchRunners} from './stretch.svelte.ts';
import {hasWatched, isBettingClosed, markWatched, profitIn, weekRows} from './table.svelte.ts';
import {isTurnoverWaiting} from './turnover.svelte.ts';
import {isMySeasonHeld, isMyWeekHeld, unseenResults} from './unseenResults.svelte.ts';

type Series = Pick<HeadToHead, 'wins' | 'losses' | 'ties'>;
const drawId = () => 'draw ' + hub.week?.id;
const verdictId = () => 'verdict ' + hub.week?.id;

/** this week's, still here; empty without one, and while the pairing would tell how my last week went */
const drawnRivals = () =>
  hub.week && hub.memberId && hub.myBets && !isMySeasonHeld()
    ? rivalsOf(hub.week.pairings, hub.memberId).filter((id) => memberById(id))
    : [];
const isDrawWatched = () => isBettingClosed() || hasWatched(drawId());
/** my rivals of this week, by id; empty until the draw has been watched */
export const rivalIds = (): string[] => (isDrawWatched() ? drawnRivals() : []);

// ---- told once

export interface RivalDraw {
  kind: 'draw';
  weekNumber: number;
  rivals: {memberId: string; series: Series}[];
}
export interface RivalVerdict {
  kind: 'verdict';
  weekNumber: number;
  mine: RivalMeeting['mine'];
  rivals: {
    memberId: string;
    theirs: RivalMeeting['theirs'];
    outcome: RivalOutcome;
    before: Series;
    after: Series;
    /** it put me ahead in a series I was not leading */
    isTurned: boolean;
  }[];
}
export type RivalShow = RivalDraw | RivalVerdict;

const mayTellVerdict = () =>
  !!hub.week &&
  !!hub.memberId &&
  !hub.isOffline &&
  serverNow() - hub.week.opensAt < OFFERED_FOR_MS &&
  !hasWatched(verdictId()) &&
  !isMySeasonHeld();

/** last week between us; null: there was none; undefined: my history has not come yet */
function lastVerdict(): RivalVerdict | null | undefined {
  const {week, memberId, headToHead} = hub;
  const history = memberId ? hub.history[memberId] : null;
  if (!week || history === undefined || !headToHead) return undefined;
  const last = history && newestWeek(history.seasons, week.seasonId)?.week;
  const rivals = (last?.rivals ?? []).filter((one) => memberById(one.memberId));
  if (!last || !rivals.length) return null;
  const mine = {profit: last.profit, isCounted: last.isCounted};
  return {
    kind: 'verdict',
    weekNumber: last.number,
    mine,
    rivals: rivals.map((theirs) => {
      const after = recordAgainst(theirs.memberId);
      const before = seriesBefore(after, mine, theirs);
      const outcome = rivalOutcome(mine, theirs);
      return {memberId: theirs.memberId, theirs, outcome, before, after, isTurned: isSeriesTurned(before, after)};
    }),
  };
}
/** Holds my history while last week's verdict may be in it: run in an $effect by Home. */
export const watchForVerdict = (): (() => void) | undefined =>
  mayTellVerdict() ? showHistory(hub.memberId!) : undefined;
/** A history without one is read no more: the same, in an $effect of its own, or it would let go of what it reads. */
export function settleVerdict() {
  // null may only be the phone's own copy
  if (mayTellVerdict() && hub.history[hub.memberId!] && lastVerdict() === null) markWatched(verdictId());
}

/** What waits to be told, the verdict first. Null: nothing; undefined: not known yet, or something else is told first. */
export function rivalShowWaiting(): RivalShow | null | undefined {
  // the saved copy may be of a week gone by
  if (hub.status !== 'ready' || (hub.isStale && !hub.isOffline) || !hub.week || !hub.members || !hub.myBets)
    return undefined;
  const verdict = mayTellVerdict() ? lastVerdict() : null;
  const isDrawWaiting = !isDrawWatched() && drawnRivals().length > 0;
  if (verdict === null && !isDrawWaiting) return null;
  if (unseenResults().length || crownHidden() || plateHidden()) return undefined;
  if (verdict === undefined || !hub.headToHead) return undefined;
  return (
    verdict ?? {
      kind: 'draw',
      weekNumber: hub.week.number,
      rivals: drawnRivals().map((memberId) => ({memberId, series: {...recordAgainst(memberId)}})),
    }
  );
}
export const markRivalShowWatched = (kind: RivalShow['kind']) =>
  hub.week && markWatched(kind === 'draw' ? drawId() : verdictId());

// ---- the week between us

export interface RivalSide {
  memberId: string;
  username: string;
  /** settled bets that may be seen */
  won: number;
  lost: number;
  pushed: number;
  /** null: hidden until betting closes, held back until I have seen my results, or not known */
  profit: number | null;
}
export interface RivalBoard {
  me: RivalSide;
  rivals: (RivalSide & {
    series: Series;
    /** what they are on that anyone may see: the newest pick, and how many more */
    pick: string | null;
    morePicks: number;
  })[];
  /** the profits are what they would be if the games ended now */
  isLive: boolean;
}

/** Me and whoever I am drawn against; null without a rival, or before the draw is watched. */
export function rivalBoard(): RivalBoard | null {
  const {memberId, week} = hub;
  const ids = rivalIds();
  if (!ids.length || !memberId || !week) return null;
  // everyone's bets turn over first, and tell it
  const areProfitsOut = isBettingClosed() && !isTurnoverWaiting();
  const rows = weekRows();
  const runners = isStretchOn() ? stretchRunners() : [];
  const nowOf = (id: string) => runners.find((one) => one.memberId === id);
  const sideOf = (id: string): RivalSide => {
    const {won = 0, lost = 0, pushed = 0} = rows.find((row) => row.memberId === id) ?? {};
    const isHeld = id === memberId && isMyWeekHeld();
    // the same for me and for them: before betting closes neither week is told here
    const profit = !areProfitsOut || isHeld ? null : (nowOf(id)?.now ?? profitIn(rows, id));
    return {memberId: id, username: memberById(id)?.username ?? 'Someone', won, lost, pushed, profit};
  };
  return {
    me: sideOf(memberId),
    rivals: ids.map((id) => {
      const open = (hub.otherBets ?? []).filter(
        (bet) => bet.memberId === id && bet.weekId === week.id && bet.status === 'open' && !bet.isPractice,
      );
      const [newest] = open.toSorted((a, b) => b.placedAt - a.placedAt);
      const pick = !newest
        ? null
        : newest.legs.length > 1
          ? `a ${newest.legs.length}-leg parlay`
          : newest.legs[0].label;
      return {...sideOf(id), series: recordAgainst(id), pick, morePicks: Math.max(0, open.length - 1)};
    }),
    isLive: areProfitsOut && [memberId, ...ids].some((id) => !!nowOf(id)?.bets.length),
  };
}

/** The weeks this member and I were rivals, newest first; hold `showHistory(memberId)` while it shows. */
export function meetingsWith(memberId: string): (RivalMeeting & {outcome: RivalOutcome})[] {
  const history = hub.history[memberId];
  if (!history || !hub.memberId || !hub.week || isMySeasonHeld()) return [];
  const seasonAge = (seasonId: string) =>
    seasonId === hub.week?.seasonId ? Infinity : Number(seasonId.replace(/\D/g, ''));
  return (
    rivalMeetings(history, hub.memberId)
      // told from their side of it: turned around
      .map(({seasonId, number, mine: theirWeek, theirs: myWeek}) => {
        const [mine, theirs] = [myWeek, {...theirWeek, memberId}];
        return {seasonId, number, mine, theirs, outcome: rivalOutcome(mine, theirs)};
      })
      .sort((a, b) => (a.seasonId === b.seasonId ? b.number - a.number : seasonAge(b.seasonId) - seasonAge(a.seasonId)))
  );
}
