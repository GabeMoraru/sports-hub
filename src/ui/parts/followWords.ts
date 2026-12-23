/* Whose pick a bet follows, as its ticket says it. */
import {followedBy} from '../../app/follows.ts';
import {hub} from '../../app/hub.svelte.ts';
import type {Bet} from '../../model/types.ts';
import {recordWords} from './figures.ts';
import {nameOf} from './names.ts';
import {printOfBet, type TicketPrint} from './ticketPrint.ts';
import type {Tally} from '../../model/follows.ts';

/** "Tailing moose", "Fading you"; '' for a bet that follows nobody's */
export function followWords(bet: Pick<Bet, 'tailedBetId' | 'fadedBetId'>): string {
  const followed = followedBy(bet);
  if (!followed) return '';
  return `${followed.verb} ${followed.memberId === hub.memberId ? 'you' : nameOf(followed.memberId)}`;
}

/** one of my bets as a row of a list prints it */
export function rowPrintOf(bet: Bet): TicketPrint {
  const print = printOfBet(bet);
  return {...print, detail: [bet.isPractice && 'practice', print.detail, followWords(bet)].filter(Boolean).join(', ')};
}

/** "You tailed moose 6 times: 4-2"; '' when none has settled */
export function tallyWords(verb: 'tailed' | 'faded', username: string, tally: Tally): string {
  const {wins, losses, pushes} = tally;
  const times = wins + losses + pushes;
  if (!times) return '';
  const often = times === 1 ? 'once' : times === 2 ? 'twice' : `${times} times`;
  return `You ${verb} ${username} ${often}: ${recordWords({wins, losses, ties: pushes})}`;
}
