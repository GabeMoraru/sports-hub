/* How a leg is doing, in a bettor's words, and where it stands on the gauge. The state itself comes from
   src/model/progress.ts. */
import {serverNow} from '../../../app/clock.svelte.ts';
import {formatSpread} from '../../../model/odds.ts';
import {pointsNeeded, pointsToSpare, type LegProgress} from '../../../model/progress.ts';
import {propWords, type PropProgress} from '../../../model/propProgress.ts';
import type {BetLeg, Game} from '../../../model/types.ts';

export type Tone = 'good' | 'bad' | 'plain';
export interface ProgressWords {
  words: string;
  tone: Tone;
}

const plain = (words: string): ProgressWords => ({words, tone: 'plain'});
const good = (words: string): ProgressWords => ({words, tone: 'good'});
const bad = (words: string): ProgressWords => ({words, tone: 'bad'});

const RESULTS = {won: good('Won'), lost: bad('Lost'), push: plain('Push'), void: plain('Void, off the ticket')};

/** `prop`: a player prop's own progress, when the player's number is known */
export function progressWords(
  leg: Pick<BetLeg, 'marketKind' | 'side' | 'line' | 'prop'>,
  progress: LegProgress,
  prop: PropProgress | null = null,
): ProgressWords {
  const {state, margin} = progress;
  if (state === 'won' || state === 'lost' || state === 'push' || state === 'void') return RESULTS[state];
  if (state === 'scheduled') return plain('');
  if (state === 'unmeasured' || margin === null) return plain('Player stats settle at the final');
  if (prop) {
    // short of an over's number is not losing yet
    const tone = margin > 0 ? 'good' : margin < 0 && leg.side === 'under' ? 'bad' : 'plain';
    return {words: propWords(leg, prop), tone};
  }
  if (leg.marketKind === 'total') {
    if (margin === 0) return plain('Right on the number');
    if (leg.side === 'under')
      return margin > 0 ? good(`Room for ${pointsToSpare(margin)} more`) : bad('Over the number');
    // an over is short of its number from the first whistle: that is not losing yet
    return margin > 0 ? good('Over the number') : plain(`Needs ${pointsNeeded(margin)} more`);
  }
  if (leg.marketKind === 'moneyline')
    return margin > 0 ? good(`Up ${margin}`) : margin < 0 ? bad(`Down ${-margin}`) : plain('Tied');
  if (margin === 0) return plain('On the number, a push for now');
  return margin > 0 ? good(`Covering by ${margin}`) : bad(`${-margin} short of covering`);
}

/** the line's place on the gauge of a total or a player's number: most of the way along, so there is room to go past it */
const TOTAL_MARK = 78;
const SIDE_MARK = 50;
/** a lead this far past the number is most of the way to safe */
const WIDE_MARGIN = 12;

/** where the marker and the number stand on the gauge, 0 to 100; null when there is nothing to measure */
export function gaugeOf(leg: Pick<BetLeg, 'marketKind' | 'side' | 'line'>, {margin}: LegProgress) {
  if (margin === null) return null;
  // a touchdown is scored or not: nothing to be part of the way to
  if (leg.marketKind === 'playerProp' && leg.line === null) return null;
  const isCount = leg.marketKind === 'total' || leg.marketKind === 'playerProp';
  if (!isCount) return {at: 50 + 46 * Math.tanh(margin / WIDE_MARGIN), mark: SIDE_MARK};
  const line = leg.line || 1;
  const total = leg.side === 'under' ? line - margin : line + margin;
  return {at: Math.max(2, Math.min(97, (total / line) * TOTAL_MARK)), mark: TOTAL_MARK};
}

const clockTime = (at: number) => new Date(at).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
/** "Today 8:15 PM", "Sun 1:00 PM" */
export function startWords(at: number, now = serverNow()): string {
  const isToday = new Date(at).toDateString() === new Date(now).toDateString();
  return `${isToday ? 'Today' : new Date(at).toLocaleDateString([], {weekday: 'short'})} ${clockTime(at)}`;
}

/** "BUF 17, KC 20", or when it starts */
export function gameWords(leg: Pick<BetLeg, 'gameLabel' | 'gameStartsAt'>, game: Game | null): string {
  if (!game || game.state === 'scheduled') return `${leg.gameLabel}, ${startWords(leg.gameStartsAt)}`;
  if (game.state === 'postponed' || game.state === 'canceled') return `${leg.gameLabel}, ${game.state}`;
  const {away, home, awayScore, homeScore} = game;
  return `${away.abbreviation} ${awayScore ?? 0}, ${home.abbreviation} ${homeScore ?? 0}, ${game.clockLabel}`;
}

/** "Chiefs -2.5" before, "Chiefs -3.5" now: a line's own number, for "was …" */
export const lineWords = (leg: Pick<BetLeg, 'marketKind'>, line: number | null) =>
  line === null ? '' : leg.marketKind === 'spread' ? formatSpread(line) : String(line);

/** "+130", "-45", "0": chips made or lost, always with its sign */
export const signed = (chips: number) => (chips > 0 ? '+' : '') + chips.toLocaleString('en-US');
/** "1st", "4th", "12th" */
export function ordinal(place: number): string {
  const teen = place % 100 >= 11 && place % 100 <= 13;
  return place + (teen ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th'));
}
/** "41-25", or "41-25-1" with ties */
export const recordWords = ({wins, losses, ties}: {wins: number; losses: number; ties: number}) =>
  [wins, losses, ...(ties ? [ties] : [])].join('-');
