/* The season that has just been decided, as the member may hear of it: whether the crowning still waits for them, who won
   it and how, and what the last round of the playoffs did to them. Each is told once. The next season opens in the same
   moment a final is settled, so the champion is looked for in the season before this one too. */
import {
  beatId,
  decidingBet,
  finishOf,
  lastBeat,
  runOf,
  seasonBefore,
  seasonNumberOf,
  seedOf,
  weekOfRound,
  type PlayoffBeat,
} from '../model/crowning.ts';
import {reducedMotion} from '../kit/motion.ts';
import {championOf} from '../model/season.ts';
import type {MemberHistory} from '../model/honours.ts';
import type {FeedItem} from '../model/types.ts';
import {hub, memberById} from './hub.svelte.ts';
import {areEveryonesProfitsOut, hasWatched, isBettingClosed, markWatched} from './table.svelte.ts';
import {isMySeasonHeld, shownFeed} from './unseenResults.svelte.ts';

/** the sample's seasons gone by are the first and the second */
const SAMPLE_SEASON = 3;
export const seasonNumber = (seasonId: string) => seasonNumberOf(seasonId) ?? SAMPLE_SEASON;

/** a season's table and bracket: this one's, or one gone by that is loaded */
export const seasonData = (seasonId: string) =>
  seasonId === hub.week?.seasonId && hub.standings && hub.bracket
    ? {standings: hub.standings, bracket: hub.bracket, plate: hub.plate ?? []}
    : (hub.finishedSeasons[seasonId] ?? null);

/** the newest season that may have a champion */
export function decidedSeasonId(): string | null {
  const {week, bracket} = hub;
  if (!week) return null;
  return championOf(bracket ?? []) ? week.seasonId : seasonBefore(week.seasonId);
}

export const championId = () => championOf(hub.bracket ?? []);
const crownId = (seasonId: string) => 'crown ' + seasonId;
export const markCrownWatched = (seasonId: string) => markWatched(crownId(seasonId));
export const hasWatchedCrown = (seasonId: string) => hasWatched(crownId(seasonId));

/** The season whose champion nothing may give away: decided and not watched, or not known yet. */
export function crownHidden(): string | null {
  const seasonId = decidedSeasonId();
  if (!seasonId || !hub.memberId || hasWatchedCrown(seasonId)) return null;
  const season = seasonData(seasonId);
  if (!season) return hub.isOffline ? null : seasonId;
  const {bracket, standings} = season;
  return championOf(bracket) && finishOf(bracket, standings, hub.memberId) ? seasonId : null;
}
/** The season whose crowning waits for me. My own results come first. */
export function crownWaiting(): string | null {
  const seasonId = crownHidden();
  return seasonId && seasonData(seasonId) && !isMySeasonHeld() ? seasonId : null;
}

/** everything the crowning says; null while it loads, or when nobody won */
export function crowningOf(seasonId: string) {
  const season = seasonData(seasonId);
  const winnerId = season && championOf(season.bracket);
  if (!winnerId || !hub.members) return null;
  const {bracket, standings} = season;
  const run = runOf(bracket, winnerId);
  const final = run.at(-1)!;
  const [history, rivalHistory] = [hub.history[winnerId], hub.history[final.rivalId]];
  const weekOf = (one: MemberHistory | null) => weekOfRound(one, seasonId, final.round);
  return {
    number: seasonNumber(seasonId),
    championId: winnerId,
    isMine: winnerId === hub.memberId,
    seed: seedOf(bracket, winnerId)!,
    members: standings.length,
    run,
    /** undefined: still loading */
    deciding:
      history === undefined || rivalHistory === undefined
        ? undefined
        : decidingBet(weekOf(history)?.kept ?? [], final, weekOf(rivalHistory)?.isCounted ?? false),
    finish: hub.memberId ? finishOf(bracket, standings, hub.memberId) : null,
  };
}
/** the run cut into the back of a cup a member has won; null for another's, or while the season is not loaded */
export function winningRun(seasonId: string, memberId: string) {
  const bracket = seasonData(seasonId)?.bracket;
  if (!bracket || championOf(bracket) !== memberId) return null;
  return {seed: seedOf(bracket, memberId)!, run: runOf(bracket, memberId)};
}
export type Crowning = NonNullable<ReturnType<typeof crowningOf>>;

export const usernameOf = (memberId: string) => memberById(memberId)?.username ?? 'Former member';

/** of this week's news, what says how the others' chips are doing */
const TELLS_CHIPS: readonly FeedItem['kind'][] = ['allIn', 'bust', 'weeklyWinner', 'rankChange'];
/** the news, less what gives away the champion before the crowning has, or the others' chips before they have turned over */
export function feedBeforeCrowning(): FeedItem[] | null {
  const {week, memberId} = hub;
  const isCrownHidden = !!crownHidden();
  const areChipsHidden = isBettingClosed() && !areEveryonesProfitsOut();
  const isHidden = (item: FeedItem) =>
    (isCrownHidden && item.id.endsWith(':champion')) ||
    (areChipsHidden && item.at > week!.opensAt && item.memberId !== memberId && TELLS_CHIPS.includes(item.kind));
  return shownFeed()?.filter((item) => !isHidden(item)) ?? null;
}

// ---- the rounds on the way

const beatMark = (beat: PlayoffBeat) => `beat ${hub.week?.seasonId} ${beatId(beat)}`;
/** what the playoffs have last done to me; null until my own results are seen */
export function myBeat(): PlayoffBeat | null {
  const {week, bracket, memberId} = hub;
  if (week?.stage !== 'playoffs' || !bracket?.length || !memberId || isMySeasonHeld()) return null;
  return lastBeat(bracket, memberId);
}
/** ...if Home has not told me yet */
export function beatWaiting(): PlayoffBeat | null {
  const beat = myBeat();
  return beat && !hasWatched(beatMark(beat)) ? beat : null;
}
/** The beats with a show of their own on the bracket: getting in, and a round won. Going out has none, and nor does a
    phone that asks for less motion: Home's words are all of it. */
export const hasClinch = (beat: PlayoffBeat | null) => !!beat && beat.kind !== 'wentOut' && !reducedMotion.matches;
const clinchMark = (beat: PlayoffBeat) => 'clinch ' + beatMark(beat);
/** its show comes before Home tells it */
export function isClinchWaiting(): boolean {
  const beat = beatWaiting();
  return !!beat && hasClinch(beat) && !hasWatched(clinchMark(beat));
}
export const markClinchWatched = (beat: PlayoffBeat) => markWatched(clinchMark(beat));
export const markBeatWatched = (beat: PlayoffBeat) => markWatched(beatMark(beat));
