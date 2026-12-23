/* My week and my season as the screens show them, read from the hub and worked out by src/model/. Call inside $derived. */
import {betRecord, pastSeasons, playoffHonours, seasonHonours, seasonWeeks, settledWeek} from '../model/honours.ts';
import {allInsLeft, boostsLeft, countedOn, isBroke, isGameBoostLeft, isUnsettled} from '../model/limits.ts';
import {isBetLive, nextStart} from '../model/progress.ts';
import {isCountedWeek} from '../model/season.ts';
import type {Game} from '../model/types.ts';
import {crownHidden} from './crowning.ts';
import {gameById, hub} from './hub.svelte.ts';
import {MY_BETS_LIMIT} from './hubSource.ts';
import {KEPT_BETS} from './lastSeen.svelte.ts';
import {plateHidden} from './plate.ts';
import {isMyWeekHeld, unseenResults} from './unseenResults.svelte.ts';

/** the store holds the newest bets only: false when older ones of this season may be missing */
const hasEveryBet = () => (hub.myBets?.length ?? 0) < (hub.isStale ? KEPT_BETS : MY_BETS_LIMIT);

/** my bets of the week being played, whatever became of them */
export const myWeekBets = () => (hub.myBets ?? []).filter((bet) => bet.weekId === hub.week?.id);
/** nothing left to bet with and nothing riding: the truth, for what is offered. Say it only once `myWeek().isOut`. */
export const isOutOfChips = () => hub.chips !== null && isBroke(hub.chips, myWeekBets());

/** what I put on my last bet, to bet the same again; an All In is nobody's usual stake */
export const lastStake = (): number | null =>
  hub.myBets?.find((bet) => bet.status !== 'rejected' && !bet.isAllIn && bet.isPractice === isOutOfChips())?.stake ??
  null;

export type MyWeek = NonNullable<ReturnType<typeof myWeek>>;
/** null while it loads */
export function myWeek() {
  const {week, myBets, memberId} = hub;
  if (!week || !myBets || !memberId) return null;
  const weekBets = myWeekBets();
  const open = weekBets.filter((bet) => isUnsettled(bet) && !bet.isPractice);
  const summary = settledWeek(memberId, week.id, weekBets, week.bettingClosesAt);
  const isHeld = isMyWeekHeld();
  const isOut = !isHeld && isOutOfChips();
  const chipsInPlay = open.reduce((sum, bet) => sum + bet.stake, 0);
  const canBetMore = week.status === 'open' && !isOut;
  const willCount = isCountedWeek(countedOn(weekBets, week.bettingClosesAt, {isLookingAhead: true}));
  const boostedGameId = week.boostedGameId ?? null;
  return {
    ...summary,
    /** null while results wait to be seen */
    profit: isHeld ? null : summary.profit,
    isHeld,
    isCounted: isCountedWeek(summary),
    /** false once nothing can bring the week to both: every bet still running settles, and no more can be placed */
    canCount: canBetMore || willCount,
    /** my open bets are enough, once they settle */
    willCount,
    openBets: open.length,
    chipsInPlay,
    boostsLeft: boostsLeft(weekBets, boostedGameId),
    isGameBoostLeft: isGameBoostLeft(weekBets, boostedGameId),
    allInsLeft: allInsLeft(weekBets),
    isOut,
  };
}

/** the game that takes a boost of its own, while it can be bet; null: none */
export function boostedGame(): Game | null {
  const {week} = hub;
  const game = week?.boostedGameId ? gameById(week.boostedGameId) : null;
  const isOn = game?.state === 'scheduled' || game?.state === 'live';
  return week?.status === 'open' && isOn ? game : null;
}
/** can I still put the boosted game's own boost on this game? */
export const hasOwnBoost = (gameId: string) =>
  boostedGame()?.id === gameId && !!myWeek()?.isGameBoostLeft && !isOutOfChips();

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

/** settled bets by week, newest week first, with what the week has made; those not seen yet are left out */
export function mySettledWeeks() {
  const {memberId, week} = hub;
  const waiting = unseenResults().map((bet) => bet.id);
  const settled = (hub.myBets ?? []).filter((bet) => !isUnsettled(bet) && !waiting.includes(bet.id));
  return [...new Set(settled.map((bet) => bet.weekId))].map((weekId) => {
    const bets = settled.filter((bet) => bet.weekId === weekId);
    const isHeld = (hub.myBets ?? []).some((bet) => bet.weekId === weekId && waiting.includes(bet.id));
    return {
      weekId,
      title: weekId === week?.id ? 'This week' : `Week ${weekId.slice(weekId.lastIndexOf('-w') + 2)}`,
      /** null while other results of that week wait to be seen */
      profit: isHeld ? null : settledWeek(memberId ?? '', weekId, bets).profit,
      bets,
    };
  });
}

/** a member's season and the ones before it; hold `showHistory(memberId)` while it shows. Null while loading. */
export function seasonOf(memberId: string | null) {
  const {week, myBets, bracket, plate} = hub;
  if (!week || !myBets || !memberId) return null;
  const history = hub.history[memberId] ?? null;
  const isMe = memberId === hub.memberId;
  const weeks = seasonWeeks({
    memberId,
    week,
    bets: isMe ? myBets.filter((bet) => bet.weekId.startsWith(week.seasonId + '-')) : [],
    isWhole: isMe && hasEveryBet(),
    stored: history?.seasons[week.seasonId]?.weeks,
    unseenIds: isMe ? unseenResults().map((bet) => bet.id) : [],
  });
  // a cup or a Plate I have not seen won yet is not on anyone's shelf
  const crown = crownHidden();
  const waiting = plateHidden();
  const known = playoffHonours(memberId, bracket ?? [], plate ?? []);
  const playoffs = {
    ...known,
    isChampion: known.isChampion && crown !== week.seasonId,
    plate: known.plate && waiting === week.seasonId ? ('contends' as const) : known.plate,
  };
  return {
    /** false: a week behind us is not known */
    isWhole: weeks.every(({when, profit, isHeld}) => when !== 'past' || profit !== null || isHeld),
    isHeld: weeks.some((one) => one.isHeld),
    weeks,
    bets: betRecord(weeks),
    honours: seasonHonours(weeks, playoffs),
    past: pastSeasons(history, week.seasonId).filter((one) => one.seasonId !== waiting),
  };
}
export const mySeason = () => seasonOf(hub.memberId);

export const standingOf = (memberId: string | null) =>
  hub.standings?.find((standing) => standing.memberId === memberId) ?? null;
