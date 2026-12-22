/* What waits to be watched, taken together. Each kind says for itself when it may be told (my results, then the crowning,
   then the week's recap); this is for whoever must not talk over any of them. */
import {crownHidden, crownWaiting} from './crowning.ts';
import {hub} from './hub.svelte.ts';
import {isRecapLoading, recapWaiting} from './recap.svelte.ts';
import {isMySeasonHeld, unseenResults} from './unseenResults.svelte.ts';

/** Is anything waiting to be watched? Null: not known yet. */
export function isNewsWaiting(): boolean | null {
  if (hub.status !== 'ready' || !hub.myBets || hub.week === undefined) return null;
  if (unseenResults().length || crownWaiting() || recapWaiting()) return true;
  return (crownHidden() && !isMySeasonHeld()) || isRecapLoading() ? null : false;
}
