/* Today's card: a few games a day, one side to pick in each, no chips. What it is, and how one member did on it. How it is
   made, graded and counted is the server's: dailyCardRules.ts. */
import type {League, Team} from './types.ts';

export type CardSide = 'home' | 'away';
/** the side that was right; `off`: a push or a called-off game, taken off the card */
export type CardResult = CardSide | 'open' | 'off';

export interface CardGame {
  gameId: string;
  league: League;
  startsAt: number;
  away: Team;
  home: Team;
  /** the home side's spread, as it stood when the card was posted; null: just who wins */
  homeLine: number | null;
  result: CardResult;
  /** the final score it was graded on */
  score: {away: number; home: number} | null;
  /** who took which side; null until the game starts, when picks lock */
  takers: Record<CardSide, string[]> | null;
}

/** cards/{id} */
export interface DailyCard {
  /** the sports day in New York, "2026-10-08": later days sort later */
  id: string;
  weekId: string;
  postedAt: number;
  /** the next morning at 6:00 */
  endsAt: number;
  /** in the order they start, which is the order a run goes by */
  games: CardGame[];
  /** by member, for whoever picked: the run they came into this card with */
  runsBefore: Record<string, number>;
}

/** weeks/{weekId}/cardPicks/{memberId}: only theirs to read */
export interface CardPicks {
  memberId: string;
  /** by game */
  sides: Record<string, CardSide>;
}

/** right picks in a row, over any number of days */
export interface CardRun {
  memberId: string;
  run: number;
  bestRun: number;
}
export interface CardRow extends CardRun {
  /** this week's */
  right: number;
  wrong: number;
}
/** cardTables/{weekId}: everyone who has ever had a pick decided */
export interface CardTable {
  weekId: string;
  opensAt: number;
  /** the week is final: nothing on its cards changes any more */
  isFinal: boolean;
  rows: CardRow[];
  /** how each run stood as the week began */
  carried: CardRun[];
}

/** a clean card is every pick right, on at least this many games */
export const GAMES_FOR_A_CLEAN_CARD = 3;
/** a run this long is worn beside the name */
export const RUN_WITH_LAMPS = 5;

export const isDecided = ({result}: Pick<CardGame, 'result'>) => result === 'home' || result === 'away';
export const isCardOver = (card: DailyCard) => card.games.every(({result}) => result !== 'open');

/** the side a member took, once picks are public */
export const sideTakenBy = ({takers}: CardGame, memberId: string): CardSide | null =>
  takers?.home.includes(memberId) ? 'home' : takers?.away.includes(memberId) ? 'away' : null;

export function isCleanCard(card: DailyCard, memberId: string): boolean {
  const counted = card.games.filter(isDecided);
  return (
    isCardOver(card) &&
    counted.length >= GAMES_FOR_A_CLEAN_CARD &&
    counted.every((game) => sideTakenBy(game, memberId) === game.result)
  );
}
