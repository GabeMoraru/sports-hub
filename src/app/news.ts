/* What waits to be watched, taken together. Each kind says for itself when it may be told (my results, a round of the
   playoffs, the crowning, the Plate, the week's recap, everyone's bets); this is for whoever must not talk over any of them. */
import {crownWaiting, isClinchWaiting} from './crowning.ts';
import {hub} from './hub.svelte.ts';
import {plateHidden, plateWaiting} from './plate.ts';
import {isRecapLoading, recapWaiting} from './recap.svelte.ts';
import {isTurnoverWaiting} from './turnover.svelte.ts';
import {isMySeasonHeld, unseenResults} from './unseenResults.svelte.ts';

/** Is anything waiting to be watched? Null: not known yet. */
export function isNewsWaiting(): boolean | null {
  if (hub.status !== 'ready' || !hub.myBets || hub.week === undefined) return null;
  if (
    unseenResults().length ||
    isClinchWaiting() ||
    crownWaiting() ||
    plateWaiting() ||
    recapWaiting() ||
    isTurnoverWaiting()
  )
    return true;
  return (plateHidden() && !isMySeasonHeld()) || isRecapLoading() ? null : false;
}
