/* The Plate as the member may see it: the table while it is played, its winner once the crowning has been watched, and
   whose name is on the nameplate this season. It tells how my weeks went, so it waits for my results like the standings,
   and until everyone's profits have turned over it says no more than last week's table did. The rule is src/model/plate.ts. */
import {untrack} from 'svelte';
import {plateAsItStands, plateWinnerOf, type PlateRow} from '../model/plate.ts';
import type {FeedItem} from '../model/types.ts';
import {
  crownHidden,
  decidedSeasonId,
  feedBeforeCrowning,
  hasWatchedCrown,
  seasonData,
  seasonNumber,
} from './crowning.ts';
import {hub, showSeason} from './hub.svelte.ts';
import {areEveryonesProfitsOut, hasWatched, markWatched, weekRows} from './table.svelte.ts';
import {isMySeasonHeld} from './unseenResults.svelte.ts';

const plateId = (seasonId: string) => 'plate ' + seasonId;
export const markPlateWatched = (seasonId: string) => markWatched(plateId(seasonId));
export const hasWatchedPlate = (seasonId: string) => hasWatched(plateId(seasonId));

/** someone who had a place in it is told who won; the finalists and whoever never played read it in the feed */
const hadPlace = (plate: readonly PlateRow[]) =>
  plate.some((row) => row.memberId === hub.memberId && row.place !== null);

/** Reads last season while its crowning or its Plate waits to be watched, and only then: run in an $effect by the shell. */
export function followLastSeason() {
  const seasonId = decidedSeasonId();
  if (!seasonId || seasonId === hub.week?.seasonId) return undefined;
  if (hasWatchedCrown(seasonId) && hasWatchedPlate(seasonId)) return undefined;
  return showSeason(seasonId);
}
/** The same, for whoever has no Plate to be told of: it counts as watched, so the season need not be read again. */
export function settlePlate() {
  const seasonId = decidedSeasonId();
  if (!seasonId || !hub.memberId || !hasWatchedCrown(seasonId) || hasWatchedPlate(seasonId)) return;
  const season = seasonData(seasonId);
  const isThere = season && (plateWinnerOf(season.plate, season.bracket) === null || !hadPlace(season.plate));
  // a season still being read, or one whose bracket has not come, says nothing yet
  if (isThere && season.bracket.length) untrack(() => markPlateWatched(seasonId));
}

/** The season whose Plate winner nothing may give away: the crowning comes first, then the Plate itself. */
export function plateHidden(): string | null {
  const crown = crownHidden();
  if (crown) return crown;
  const seasonId = decidedSeasonId();
  if (!seasonId || !hub.memberId || hasWatchedPlate(seasonId)) return null;
  const season = seasonData(seasonId);
  if (!season) return hub.isOffline ? null : seasonId;
  return plateWinnerOf(season.plate, season.bracket) && hadPlace(season.plate) ? seasonId : null;
}
/** The season whose Plate waits for me to see who won it. */
export function plateWaiting(): string | null {
  const seasonId = plateHidden();
  return seasonId && !crownHidden() && seasonData(seasonId) && !isMySeasonHeld() ? seasonId : null;
}

/** everything the end of it says; null while it loads, or when nobody won */
export function wonPlateOf(seasonId: string) {
  const season = seasonData(seasonId);
  const winnerId = season && plateWinnerOf(season.plate, season.bracket);
  if (!winnerId || !hub.members) return null;
  const placed = season.plate.filter(({place}) => place !== null);
  return {
    number: seasonNumber(seasonId),
    winnerId,
    isMine: winnerId === hub.memberId,
    rows: placed,
    mine: placed.find(({memberId}) => memberId === hub.memberId) ?? null,
  };
}
export type WonPlate = NonNullable<ReturnType<typeof wonPlateOf>>;

/** who won the last one and has not been followed by another: their name stands on a nameplate */
export function plateHolderId(): string | null {
  return plateHidden() ? null : (hub.plateHolderId ?? null);
}

/** the news, less the lines that give the champion or the Plate's winner away before they have been watched */
export function feedUntold(): FeedItem[] | null {
  const feed = feedBeforeCrowning();
  return plateHidden() && feed ? feed.filter((item) => !item.id.endsWith(':plate')) : feed;
}

// ---- while it is played

/** The table: as it stands once everyone's profits are out, else as last week left it. Null while loading, held back, or without
    a Plate. */
export function plateTable(): {rows: PlateRow[]; isLive: boolean} | null {
  const {week, plate} = hub;
  if (week?.stage !== 'playoffs' || !plate?.length || isMySeasonHeld()) return null;
  // the last week's table is the winner's name
  if (plateHidden() === week.seasonId) return null;
  const live = areEveryonesProfitsOut() && week.status !== 'final' ? plateAsItStands(plate, weekRows()) : null;
  return {rows: live ?? plate, isLive: !!live};
}
export const isInPlate = (memberId: string | null) => !!hub.plate?.some((row) => row.memberId === memberId);
