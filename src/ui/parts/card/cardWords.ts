/* What today's card says: which day it is, where it stands for me, and what each game asked. */
import {isOpenForPicks, sideOn} from '../../../app/dailyCard.svelte.ts';
import {isCardOver, isDecided, type CardGame, type CardSide, type DailyCard} from '../../../model/dailyCard.ts';
import {formatSpread} from '../../../model/odds.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
export const timeOf = (at: number) => new Date(at).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
/** noon of the card's day, wherever the phone is */
const noonOf = ({id}: DailyCard) => new Date(id + 'T12:00');
export const dateOf = (card: DailyCard) => noonOf(card).toLocaleDateString([], {month: 'short', day: 'numeric'});

export function titleOf(card: DailyCard, now: number): string {
  if (card.endsAt > now) return 'Today’s card';
  if (card.endsAt > now - DAY_MS) return 'Yesterday’s card';
  return noonOf(card).toLocaleDateString([], {weekday: 'long'}) + '’s card';
}

/** "+3.5", "PK", or what is asked where there is no spread */
export function lineOf({homeLine}: CardGame, side: CardSide): string {
  if (homeLine === null) return 'To win';
  return formatSpread(side === 'home' ? homeLine : homeLine === 0 ? 0 : -homeLine);
}

export function tallyOf(card: DailyCard) {
  const counted = card.games.filter((game) => isDecided(game) && sideOn(game));
  const right = counted.filter((game) => sideOn(game) === game.result).length;
  return {right, wrong: counted.length - right, open: card.games.filter(({result}) => result === 'open').length};
}

/** one line under the card's name on Home and Odds */
export function standingWords(card: DailyCard, now: number): string {
  const openGames = card.games.filter((game) => isOpenForPicks(game, now));
  const left = openGames.filter((game) => !sideOn(game)).length;
  const next = openGames[0] ? `, next at ${timeOf(openGames[0].startsAt)}` : '';
  if (left === card.games.length) return `${left} games to pick, first at ${timeOf(card.games[0].startsAt)}`;
  if (left) return `${left} left to pick${next}`;
  const {right, wrong, open} = tallyOf(card);
  if (!card.games.some(sideOn)) return isCardOver(card) ? 'Over for today' : 'Under way. See who took what';
  if (isCardOver(card)) return right + wrong ? `${right} of ${right + wrong} right` : 'Every game came off the card';
  return right + wrong ? `${right} of ${right + wrong} right, ${open} to go` : 'Your picks are in';
}

/** what became of a game, for me */
export function resultWords(game: CardGame): string {
  if (game.result === 'off') return game.score ? 'Push, off the card' : 'Off the card';
  const side = sideOn(game);
  if (!side) return 'No pick';
  return side === game.result ? 'Right' : 'Missed';
}
