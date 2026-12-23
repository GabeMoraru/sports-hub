/* What the playoffs have just done to me, in words: on Home, and over the bracket it went up on. */
import type {PlayoffBeat} from '../../../model/crowning.ts';
import {count, signed} from '../figures.ts';
import {PLATE_RULE} from '../plate/plateWords.ts';
import {inRound} from '../table/bracketWords.ts';
import {scoreOf, whyThrough} from './crownWords.ts';

export function beatWords(
  beat: PlayoffBeat,
  nameOf: (memberId: string) => string,
  isForPlate: boolean,
): {title: string; text: string} {
  if (beat.kind === 'qualified')
    return {
      title: 'You made the playoffs',
      text: `You’re the ${beat.seed} seed, and ${nameOf(beat.rivalId)} is up first.`,
    };
  if (beat.kind === 'wentThrough') {
    const why = whyThrough(beat.won);
    const next = beat.rivalId ? ` ${nameOf(beat.rivalId)} is next.` : '';
    return {
      title: `You’re through to ${inRound(beat.round, beat.rounds)}`,
      text: `You beat ${nameOf(beat.won.rivalId)}, ${scoreOf(beat.won)}.${why ? ` ${why}.` : ''}${next}`,
    };
  }
  const {lost, roundsWon} = beat;
  const why = whyThrough(lost);
  const won = roundsWon ? ` You won ${count(roundsWon, 'round')} on the way.` : '';
  const plate = isForPlate ? ` You play for the Plate now. ${PLATE_RULE}` : '';
  return {
    title: `Your run ends in ${inRound(lost.round, beat.rounds)}`,
    text: `${nameOf(lost.rivalId)} beat you, ${signed(lost.rivalProfit)} to ${signed(lost.profit)}.${why ? ` ${why}.` : ''}${won}${plate}`,
  };
}
