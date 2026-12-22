/* What the crowning says, in words: plain values in, sentences out. */
import {formatPrice} from '../../../model/odds.ts';
import type {DecidingBet, Finish, RunStep} from '../../../model/crowning.ts';
import type {Week} from '../../../model/types.ts';
import {ordinal, signed} from '../figures.ts';
import {inRound} from '../table/bracketWords.ts';
import {dayAndTime} from '../table/tableFaces.ts';
import type {TicketPrint} from '../ticketPrint.ts';

export const scoreOf = ({profit, rivalProfit}: RunStep) => `${signed(profit)} to ${signed(rivalProfit)}`;

/** why the lower profit went through, or a level one; '' when the profits say it */
export function whyThrough({isWon, profit, rivalProfit}: RunStep): string {
  if (profit === rivalProfit) return 'Level, so the higher seed goes through';
  return profit > rivalProfit === isWon ? '' : `${isWon ? 'Their' : 'Your'} week didn’t count`;
}

/** what is cut into the back of the cup */
export const engravedRun = (seed: number, run: readonly RunStep[], nameOf: (id: string) => string) => [
  `Won as the ${seed} seed`,
  ...run.map((step) => `Beat ${nameOf(step.rivalId)}, ${scoreOf(step)}`),
];

/** my own season, told to someone who watched another win it */
export function finishWords(
  finish: Finish | null,
  nameOf: (id: string) => string,
): {title: string; text: string} | null {
  if (!finish || finish.kind === 'champion') return null;
  if (finish.kind === 'missed') {
    const {rank, members, seats} = finish;
    return {title: `You finished ${ordinal(rank)} of ${members}`, text: `The top ${seats} made the playoffs.`};
  }
  const {step, rounds} = finish;
  const isFinal = step.round === rounds;
  const why = whyThrough(step);
  const rival = nameOf(step.rivalId);
  const score = `${signed(step.rivalProfit)} to ${signed(step.profit)}`;
  return {
    title: isFinal ? 'You were one match away' : `You reached ${inRound(step.round, rounds)}`,
    text: `${rival} beat you there, ${score}.${why ? ` ${why}.` : ''}`,
  };
}

export function decidingTitle({isDecisive}: DecidingBet, isMine: boolean): string {
  if (isDecisive) return isMine ? 'The bet that won it for you' : 'The bet that decided it';
  return isMine ? 'Your biggest win of the final' : 'Their biggest win of the final';
}
export const decidingNote = ({isDecisive}: DecidingBet, loser: string) =>
  isDecisive ? `Had it lost, ${loser === 'you' ? 'you’d be' : `${loser} would be`} the champion.` : '';

export function printOfKept({bet}: DecidingBet): TicketPrint {
  const isParlay = bet.picks.length > 1;
  return {
    pick: isParlay ? `${bet.picks.length}-leg parlay` : bet.picks[0],
    price: formatPrice(bet.price),
    detail: isParlay ? bet.picks.join(', ') : bet.gameLabel,
    serial: '',
    code: '',
    stake: bet.stake,
    figure: bet.payout,
    figureLabel: 'Paid',
    state: 'won',
  };
}

/** when it all starts again */
export function nextSeasonWords(number: number, seasonId: string, week: Week | null | undefined): string {
  if (!week || week.seasonId === seasonId)
    return `Season ${number + 1} opens with the next week. Everyone starts it level.`;
  if (week.number > 1) return `Season ${number + 1} is in week ${week.number}.`;
  return `Season ${number + 1} has started and everyone is level again. Week 1 is final ${dayAndTime(week.finalizesAt)}.`;
}
