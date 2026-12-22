/* The home stretch as the signed-in member sees it: everyone in order of what they would have if the games ended now, and
   the games still deciding it. It reads only what the store already holds for the other screens (boards, my live games,
   the week's public bets): opening it starts no watch and costs no read. Read inside `$derived`. */
import {isInMatch, liveRound, roundAsItStands} from '../model/bracket.ts';
import {isUnsettled} from '../model/limits.ts';
import {
  gamesWith,
  stretchField,
  stretchPhase,
  type GamesNow,
  type Runner,
  type StretchPhase,
} from '../model/stretch.ts';
import type {Game, PlayoffMatch} from '../model/types.ts';
import type {PublicBet} from '../model/visibility.ts';
import {gameById, hub, statsOf} from './hub.svelte.ts';
import {visibleBets, weekRows} from './table.svelte.ts';

/** betting is closed and everyone's chips are out, until the week is final */
export const isStretchOn = () => hub.week?.status === 'bettingClosed' && Object.keys(hub.bankrolls).length > 1;

/** its screen has something to show: also once the week is final, for whoever is still watching */
export const isStretchReady = () =>
  !!hub.week && hub.week.status !== 'open' && Object.keys(hub.bankrolls).length > 1 && !!hub.members && !!stretchBets();

const gamesNow: GamesNow = {gameOf: gameById, statsOf};

/** this week's bets that count, mine and everyone's, with my results as they come in; null while loading */
export function stretchBets(): PublicBet[] | null {
  return visibleBets(true)?.filter((bet) => bet.weekId === hub.week?.id && !bet.isPractice) ?? null;
}
export const currentPhase = (): StretchPhase | null => {
  const bets = stretchBets();
  return bets && stretchPhase(bets, gameById);
};

/** in the playoffs the week is a match of two: mine, or the first one still on when I have none. Null in a regular week. */
export function stretchMatches(): PlayoffMatch[] | null {
  if (hub.week?.stage !== 'playoffs' || !hub.bracket?.length) return null;
  const round = liveRound(hub.bracket);
  const matches = hub.bracket.filter((match) => match.round === round && match.higherSeedId && match.lowerSeedId);
  return matches.sort((a, b) => Number(isInMatch(b, hub.memberId)) - Number(isInMatch(a, hub.memberId)));
}

/**
 * The field, best first. `changed`: one game on another score (what one play would do). `match`: only its two, in the
 * order the match would be decided.
 */
export function stretchRunners({changed, match}: {changed?: Game | null; match?: PlayoffMatch | null} = {}): Runner[] {
  const bets = stretchBets();
  if (!bets) return [];
  const rows = weekRows(true, true);
  const field = stretchField(rows, bets, changed ? gamesWith(gamesNow, changed) : gamesNow);
  if (!match) return field;
  const asIfNow = rows.flatMap((row) => {
    const runner = field.find((one) => one.memberId === row.memberId);
    return runner ? [{...row, profit: runner.now}] : [];
  });
  const leader = roundAsItStands(hub.bracket ?? [], asIfNow).find((one) => one.id === match.id)?.winnerId;
  return field
    .filter(({memberId}) => isInMatch(match, memberId))
    .sort((a, b) => Number(b.memberId === leader) - Number(a.memberId === leader))
    .map((runner, index) => ({...runner, place: index + 1, isTied: false}));
}

export interface StretchGame {
  game: Game;
  /** chips riding on it, everyone's */
  chips: number;
}
/** the games open bets are on: those being played first, then the most chips. `memberIds`: only these members' bets */
export function stretchGames(memberIds?: readonly string[]): StretchGame[] {
  const chips: Record<string, number> = {};
  for (const bet of stretchBets() ?? []) {
    if (!isUnsettled(bet) || (memberIds && !memberIds.includes(bet.memberId))) continue;
    for (const {gameId, result} of bet.legs)
      if (result === 'open') chips[gameId] = (chips[gameId] ?? 0) + (bet.stake ?? 0);
  }
  const isLive = ({game}: StretchGame) => game.state === 'live';
  return Object.keys(chips)
    .flatMap((gameId) => {
      const game = gameById(gameId);
      return game ? [{game, chips: chips[gameId]}] : [];
    })
    .sort((a, b) => Number(isLive(b)) - Number(isLive(a)) || b.chips - a.chips || (a.game.id < b.game.id ? -1 : 1));
}
