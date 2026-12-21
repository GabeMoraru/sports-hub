/* Matching SportsGameOdds to ESPN. Only certain matches: anything ambiguous or unknown is left unmatched, and so not
   offered. */
import type {Game, League, Team} from '../../../src/model/types.ts';
import type {RosterPlayer} from './espn-props.ts';

/** accents, punctuation, case and spacing removed */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/['’ʻ.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function teamKey(name: string): string {
  return fold(name).replace(/ /g, '');
}

/** "D.J. Moore Jr." and "DJ Moore" give the same name; the suffix is kept apart */
export function playerKey(name: string): {name: string; suffix: string} {
  const words = fold(name.replace(/-/g, ' ')).split(' ');
  const suffix = words.length > 1 && /^(jr|sr|ii|iii|iv|v)$/.test(words[words.length - 1] ?? '') ? words.pop() : '';
  return {name: words.join(''), suffix: suffix ?? ''};
}

export interface OtherGame {
  league: League;
  startsAt: number;
  homeName: string;
  awayName: string;
}

const START_TOLERANCE_MILLISECONDS = 30 * 60_000;

/** the other source's name is ESPN's full name or its school or city alone; a leading "The" is ignored */
export function isSameTeam(name: string, team: Team): boolean {
  const key = (text: string) => teamKey(text.replace(/^the /i, ''));
  return [team.name, team.location].some((own) => !!own && key(own) === key(name));
}

/**
 * The ESPN game with both team names, else the only one with either of them (a team plays one game at a time, and
 * schools are often spelled differently by the two sources). The start must be within half an hour. Home and away are
 * not compared: at neutral sites the sources disagree.
 */
export function matchGame(other: OtherGame, games: readonly Game[]): Game | null {
  const near = games.filter(
    (g) => g.league === other.league && Math.abs(g.startsAt - other.startsAt) <= START_TOLERANCE_MILLISECONDS,
  );
  const known = (game: Game) =>
    [other.homeName, other.awayName].filter((name) => isSameTeam(name, game.home) || isSameTeam(name, game.away))
      .length;
  const both = near.filter((g) => known(g) === 2);
  const found = both.length ? both : near.filter((g) => known(g) === 1);
  return found.length === 1 ? (found[0] ?? null) : null;
}

/** the one player of this team's roster with this name */
export function matchPlayer(name: string, teamRoster: readonly RosterPlayer[]): RosterPlayer | null {
  const wanted = playerKey(name);
  const sameName = teamRoster.filter((player) => {
    const key = playerKey(player.playerName);
    // two different suffixes are two people; one side leaving it off is not
    return key.name === wanted.name && (!key.suffix || !wanted.suffix || key.suffix === wanted.suffix);
  });
  const exact = sameName.filter((player) => playerKey(player.playerName).suffix === wanted.suffix);
  const found = exact.length === 1 ? exact : sameName;
  return found.length === 1 ? (found[0] ?? null) : null;
}
