/* How a bet is doing while its game is on, from the score so far. A result is still only a result at the final. */
import {legMargin} from './settlement.ts';
import type {Bet, BetLeg, Game} from './types.ts';

export type LegState =
  /** the game has not started */
  | 'scheduled'
  /** it would win, push or lose if the game ended now */
  | 'ahead'
  | 'level'
  | 'behind'
  /** the game is on, but this pick can't be measured from the score (a player's statistic) */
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

type MeasuredLeg = Pick<BetLeg, 'marketKind' | 'side' | 'line' | 'prop' | 'result'>;

export function legProgress(leg: MeasuredLeg, game: Game | null): LegProgress {
  const isStarted = game?.state === 'live' || game?.state === 'final';
  const margin =
    game && isStarted && leg.marketKind !== 'playerProp'
      ? legMargin(leg, {...game, state: 'final', players: null})
      : null;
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
