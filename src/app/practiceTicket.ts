/* The practice ticket: one made-up game, bet once, right after signing up. Nothing here reaches the server, the bet slip
   or anyone's chips; the prices and payouts are worked out by the model like any other bet's. */
import {payoutOf, profitOf} from '../model/odds.ts';
import type {Market, Selection} from '../model/types.ts';

export type PracticeSide = 'away' | 'home';
export const PRACTICE_STAKES = [25, 50, 100] as const;

const MARKET_ID = 'practice:moneyline';
const selection = (side: PracticeSide, price: number): Selection => ({
  id: `${MARKET_ID}:${side}`,
  side,
  line: null,
  price,
});
export const PRACTICE_MARKET: Market = {
  id: MARKET_ID,
  gameId: 'practice',
  kind: 'moneyline',
  phase: 'pregame',
  status: 'open',
  selections: [selection('away', 120), selection('home', -140)],
  prop: null,
  checkedAt: 0,
  movedAt: 0,
};
export const PRACTICE_TEAMS: Record<PracticeSide, string> = {away: 'Foxes', home: 'Owls'};
export const PRACTICE_GAME = 'Foxes @ Owls';

export const practiceSelection = (side: PracticeSide): Selection => {
  const found = PRACTICE_MARKET.selections.find((one) => one.side === side);
  if (!found) throw new Error('The practice game has no side ' + side);
  return found;
};
export const practiceProfit = (side: PracticeSide, stake: number) => profitOf(stake, [practiceSelection(side).price]);
export const practicePayout = (side: PracticeSide, stake: number) => payoutOf(stake, [practiceSelection(side).price]);

/** the score after each beat of the game: the picked team falls behind, then wins */
const BEATS: [picked: number, other: number][] = [
  [0, 0],
  [0, 7],
  [10, 7],
  [10, 14],
  [17, 14],
];
export const PRACTICE_BEATS = BEATS.length;
export function practiceScore(beat: number, team: PracticeSide, picked: PracticeSide): number {
  const [pickedScore, otherScore] = BEATS[Math.min(beat, BEATS.length - 1)];
  return team === picked ? pickedScore : otherScore;
}
