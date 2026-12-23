/* Run in an $effect by the screens that say how the playoffs go for me: the first of them to open leads to the show
   (screens/Clinch.svelte), once. Never over a sheet, never before the place a tapped
   notification still leads to, and not while the phone is asleep: nobody would see it. */
import {isClinchWaiting} from '../../../app/crowning.ts';
import {navigator} from '../../../app/navigation.ts';
import {notifications} from '../../../app/notifications.svelte.ts';
import {afterPaced} from '../../../kit/pace.svelte.ts';
import {anySheetOpen} from '../../../kit/sheets.svelte.ts';

/** long enough to see where one is */
const LOOK_AROUND_MS = 600;

export function showClinchFirst() {
  if (!isClinchWaiting() || anySheetOpen() || notifications.asked) return;
  let cancel = () => {};
  const start = () => {
    cancel();
    if (!document.hidden) cancel = afterPaced(LOOK_AROUND_MS, () => navigator.push({screen: 'clinch'}));
  };
  start();
  document.addEventListener('visibilitychange', start);
  return () => {
    cancel();
    document.removeEventListener('visibilitychange', start);
  };
}
