/* A tap on a notification loads the page anew on an iPhone, even over an open app. What someone was in the middle of is
   written down as they leave, and taken up again by the page loaded for the notification: the bet slip, a bet still on its
   way among it, and the screens beneath. */
import {loadSaved, save, storageKey} from '../../kit/storage.ts';
import {slipToKeep, takeUpSlip} from '../betSlip.svelte.ts';
import {hub} from '../hub.svelte.ts';
import {navigator, type AppRoute} from '../navigation.ts';

const LEFT_OFF_KEY = storageKey('leftOff', 1);
/** later than this it is a new visit, which starts on Home as always */
const LEFT_OFF_KEEP_MS = 10 * 60_000;

const REVEALS: readonly AppRoute['screen'][] = ['result', 'turnover', 'clinch', 'crowning', 'plateWon'];

interface LeftOff {
  at: number;
  memberId: string | null;
  slip: ReturnType<typeof slipToKeep>;
  stack: AppRoute[];
}

function write() {
  if (hub.status !== 'ready') return;
  const kept = slipToKeep();
  const stack = $state.snapshot(navigator.stack) as AppRoute[];
  const isNothing = !kept.slip.picks.length && stack.length < 2;
  save(LEFT_OFF_KEY, isNothing ? null : {at: Date.now(), memberId: hub.memberId, slip: kept, stack});
}
export function followLeavings() {
  addEventListener('pagehide', write);
  document.addEventListener('visibilitychange', () => document.hidden && write());
}

export function takeUpWhereLeftOff() {
  const left = loadSaved<LeftOff>(LEFT_OFF_KEY);
  save(LEFT_OFF_KEY, null);
  if (!left || left.memberId !== hub.memberId || Date.now() - left.at > LEFT_OFF_KEEP_MS) return;
  takeUpSlip(left.slip);
  // a reveal is not gone back to: it would start over
  const stack = left.stack.filter(({screen}) => !REVEALS.includes(screen));
  if (navigator.depth === 1 && stack[0]?.screen === 'home') navigator.resetTo(...stack);
}
