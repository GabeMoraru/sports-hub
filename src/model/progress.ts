/* How a bet is doing while its game is on, from the score so far and a prop's player. A result is still only a result at the final. */
import {propProgress} from './propProgress.ts';
import {legMargin} from './settlement.ts';
import type {Bet, BetLeg, Game, PlayerStats} from './types.ts';

export type LegState =
  /** the game has not started */
  | 'scheduled'
  /** it would win, push or lose if the game ended now */
  | 'ahead'
  | 'level'
  | 'behind'
  /** the game is on, but this pick can't be measured: a player whose number is not known */
  | 'unmeasured'
  /** graded: settlement has spoken */
  | 'won'
  | 'lost'
  | 'push'
  | 'void';

export interface LegProgress {
  state: LegState;
  /** points past (or short of) the line, by the score so far; null when it can't be measured */
  margin: number | null;
}

type MeasuredLeg = Pick<BetLeg, 'marketKind' | 'side' | 'line' | 'prop' | 'result' | 'statValue'>;

function marginNow(leg: MeasuredLeg, game: Game, stats: PlayerStats | null): number | null {
  if (leg.marketKind === 'playerProp') return propProgress(leg, stats)?.margin ?? null;
  return legMargin(leg, {...game, state: 'final', players: null});
}

/** `stats`: a prop's player so far, when known */
export function legProgress(leg: MeasuredLeg, game: Game | null, stats: PlayerStats | null = null): LegProgress {
  const isStarted = game?.state === 'live' || game?.state === 'final';
  const margin = game && isStarted ? marginNow(leg, game, stats) : null;
  if (leg.result !== 'open') return {state: leg.result, margin};
  if (!isStarted) return {state: 'scheduled', margin: null};
  if (margin === null) return {state: 'unmeasured', margin};
  return {state: margin > 0 ? 'ahead' : margin < 0 ? 'behind' : 'level', margin};
}

/** whole points an over still needs to win */
export const pointsNeeded = (margin: number) => Math.floor(-margin) + 1;
/** whole points an under can still give up and win */
export const pointsToSpare = (margin: number) => Math.ceil(margin) - 1;

/** is one of the bet's undecided games being played right now? */
export function isBetLive(bet: Pick<Bet, 'legs'>, gameOf: (gameId: string) => Game | null): boolean {
  return bet.legs.some((leg) => leg.result === 'open' && gameOf(leg.gameId)?.state === 'live');
}
/** when the bet's next undecided game starts, for sorting the ones still to come */
export function nextStart(bet: Pick<Bet, 'legs'>): number {
  return Math.min(...bet.legs.filter((leg) => leg.result === 'open').map((leg) => leg.gameStartsAt));
}
