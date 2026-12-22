/* What each kind of notification is called, and when it comes. In the order they matter to most people. */
import type {PushKind} from '../../../model/push.ts';

export const PUSH_KIND_WORDS: {kind: PushKind; label: string; note: string}[] = [
  {kind: 'results', label: 'Your results are in', note: 'Never how they went. You see that here.'},
  {kind: 'oddsChanged', label: 'New odds on a live bet', note: 'You have seconds to accept or decline.'},
  {kind: 'betsRevealed', label: 'Everyone’s bets are out', note: 'When betting closes for the week.'},
  {kind: 'playoffs', label: 'The playoffs', note: 'When there’s news on the bracket.'},
];
