/* ESPN's scoreboard "situation" to ours: the down and the spot, or the count and the runners. Anything missing, out of
   range or contradicting itself means no situation: a wrong ball on the field is worse than none. */
import type {
  BaseballSituation,
  BasketballSituation,
  FootballSituation,
  Game,
  GameSituation,
  League,
  Team,
} from '../../../src/model/types.ts';

type Raw = Record<string, unknown>;
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const wholeIn = (value: unknown, least: number, most: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most ? value : null;

/** `yardLine` counts from the home team's goal line; the words for the spot ("KC 34") must agree when they are there */
function isSpotTrue(yardLine: number, spot: unknown, home: Team, away: Team): boolean {
  const said = typeof spot === 'string' ? /^(\S+) (\d+)$/.exec(spot.trim()) : null;
  if (!said) return true;
  const yards = Number(said[2]);
  if (said[1] === home.abbreviation) return yards === yardLine;
  return said[1] === away.abbreviation ? 100 - yards === yardLine : true;
}

function football(raw: Raw, home: Team, away: Team): FootballSituation | null {
  // a kickoff or a try has no down (0 or -1)
  const down = wholeIn(raw.down, 1, 4);
  const distance = wholeIn(raw.distance, 1, 99);
  const yardLine = wholeIn(raw.yardLine, 1, 99);
  const holder = String(raw.possession ?? '');
  const possession = holder === home.id ? 'home' : holder === away.id ? 'away' : null;
  if (down === null || distance === null || yardLine === null || !possession) return null;
  if (!isSpotTrue(yardLine, raw.possessionText, home, away)) return null;
  const homeTimeouts = wholeIn(raw.homeTimeouts, 0, 3);
  const awayTimeouts = wholeIn(raw.awayTimeouts, 0, 3);
  return {
    kind: 'football',
    possession,
    down,
    distance,
    yardLine,
    ...(homeTimeouts === null ? {} : {homeTimeouts}),
    ...(awayTimeouts === null ? {} : {awayTimeouts}),
  };
}

function playerName(value: unknown): string | null {
  const athlete = isRecord(value) && isRecord(value.athlete) ? value.athlete : value;
  if (!isRecord(athlete)) return null;
  const name = athlete.shortName ?? athlete.displayName ?? athlete.fullName;
  return typeof name === 'string' && name ? name : null;
}

function baseball(raw: Raw): BaseballSituation | null {
  const balls = wholeIn(raw.balls, 0, 4);
  const strikes = wholeIn(raw.strikes, 0, 3);
  // three outs: the sides are changing
  const outs = wholeIn(raw.outs, 0, 2);
  if (balls === null || strikes === null || outs === null) return null;
  // a base is true, or the runner on it
  const isOn = (base: unknown) => base === true || isRecord(base);
  const batter = playerName(raw.batter);
  const pitcher = playerName(raw.pitcher);
  return {
    kind: 'baseball',
    onFirst: isOn(raw.onFirst),
    onSecond: isOn(raw.onSecond),
    onThird: isOn(raw.onThird),
    balls,
    strikes,
    outs,
    ...(batter ? {batter} : {}),
    ...(pitcher ? {pitcher} : {}),
  };
}

/** The core API's own answer for a game (the scoreboard has none of this). A side is in the bonus once the other has no
    `foulsToGive` left in the quarter, or its own `bonusState` says so ("DOUBLE"). In live games
    the two agreed; four fouls are not always all of them, so the count alone would not do. */
export function parseBasketballSituation(json: unknown): BasketballSituation | null {
  if (!isRecord(json)) return null;
  const foulsOf = (value: unknown) => {
    if (!isRecord(value)) return null;
    const fouls = wholeIn(value.teamFoulsCurrent, 0, 30);
    const toGive = wholeIn(value.foulsToGive, 0, 10);
    const state = value.bonusState;
    return fouls === null || toGive === null ? null : {fouls, isUsedUp: toGive === 0, state};
  };
  const timeoutsOf = (value: unknown) => (isRecord(value) ? wholeIn(value.timeoutsRemainingCurrent, 0, 7) : null);
  const [home, away] = [foulsOf(json.homeFouls), foulsOf(json.awayFouls)];
  const [homeTimeouts, awayTimeouts] = [timeoutsOf(json.homeTimeouts), timeoutsOf(json.awayTimeouts)];
  if (!home || !away) return null;
  // what an untouched record looks like: nothing to give, though nobody has fouled
  if ([home, away].some(({fouls, isUsedUp}) => isUsedUp && !fouls)) return null;
  const isIn = (side: typeof home, other: typeof home) =>
    other.isUsedUp || (typeof side.state === 'string' && side.state !== '' && side.state !== 'NONE');
  return {
    kind: 'basketball',
    homeFouls: home.fouls,
    awayFouls: away.fouls,
    isHomeInBonus: isIn(home, away),
    isAwayInBonus: isIn(away, home),
    ...(homeTimeouts === null ? {} : {homeTimeouts}),
    ...(awayTimeouts === null ? {} : {awayTimeouts}),
  };
}

/** halftime, and baseball between two halves of an inning: what is said there is left over from before */
const isBreak = ({league, clockLabel}: Pick<Game, 'league' | 'clockLabel'>) =>
  clockLabel === 'Halftime' || (league === 'mlb' && /^(mid|end)/i.test(clockLabel));

/** null when there is nothing sure to show */
export function parseSituation(league: League, json: unknown, game: Omit<Game, 'situation'>): GameSituation | null {
  if (game.state !== 'live' || isBreak(game) || !isRecord(json)) return null;
  if (league === 'nfl' || league === 'ncaaf') return football(json, game.home, game.away);
  return league === 'mlb' ? baseball(json) : null;
}
