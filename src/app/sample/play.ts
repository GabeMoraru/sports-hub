/* What happens between two scores of a sample game: the ball moves down the field, runners get on, and the players with
   props add to their numbers. */
import type {BaseballSituation, BasketballSituation, FootballSituation, Game, PropStat} from '../../model/types.ts';
import {isInScoringPosition, yardsToGoal} from '../../model/situation.ts';
import type {Random} from './random.ts';
import type {SampleWorld} from './world.ts';

/** yards on one play, runs and incompletions included */
const GAINS = [0, 0, -2, 3, 4, 6, 8, 12, 19];
const BATTERS = ['K. Abara', 'R. Quist', 'T. Okafor', 'J. Bellamy', 'M. Sorrel', 'D. Achter'];

const other = (side: 'home' | 'away') => (side === 'home' ? 'away' : 'home');
/** a new drive from `yards` out of its own goal line */
const firstDown = (situation: FootballSituation, possession: 'home' | 'away', yards: number): FootballSituation => ({
  ...situation,
  possession,
  down: 1,
  distance: 10,
  yardLine: possession === 'home' ? yards : 100 - yards,
});

function nextDown(situation: FootballSituation, random: Random): FootballSituation {
  const toGoal = yardsToGoal(situation);
  // a touchdown is playTick's to give: the drive stops at the one
  const gain = Math.min(random.pick(GAINS), toGoal - 1);
  if (situation.down === 4) return firstDown(situation, other(situation.possession), Math.max(20, toGoal - 38));
  const yardLine = situation.yardLine + (situation.possession === 'home' ? gain : -gain);
  if (gain >= situation.distance) return {...situation, down: 1, distance: Math.min(10, toGoal - gain), yardLine};
  return {...situation, down: situation.down + 1, distance: situation.distance - gain, yardLine};
}

const newCount = (random: Random) => ({balls: 0, strikes: 0, batter: random.pick(BATTERS)});
const emptyBases = {onFirst: false, onSecond: false, onThird: false};

function nextPitch(situation: BaseballSituation, random: Random): BaseballSituation {
  const {balls, strikes, outs, onFirst, onSecond} = situation;
  const draw = random();
  if (draw < 0.34 && balls < 3) return {...situation, balls: balls + 1};
  if (draw < 0.66 && strikes < 2) return {...situation, strikes: strikes + 1};
  // the inning goes on for as long as its clock does
  if (draw < 0.84)
    return {...situation, ...newCount(random), ...(outs < 2 ? {outs: outs + 1} : {...emptyBases, outs: 0})};
  return {...situation, ...newCount(random), onFirst: true, onSecond: onFirst, onThird: onSecond || situation.onThird};
}

const FOULS_TO_GIVE = 4;
function maybeFoul(situation: BasketballSituation, random: Random): BasketballSituation {
  if (!random.chance(0.3)) return situation;
  const next = {...situation};
  if (random.chance(0.5)) next.homeFouls++;
  else next.awayFouls++;
  return {...next, isHomeInBonus: next.awayFouls >= FOULS_TO_GIVE, isAwayInBonus: next.homeFouls >= FOULS_TO_GIVE};
}

/** one play, unless there is nothing being played */
export function playOn(game: Game, random: Random) {
  const {situation} = game;
  if (situation?.kind === 'football') game.situation = nextDown(situation, random);
  if (situation?.kind === 'baseball') game.situation = nextPitch(situation, random);
  if (situation?.kind === 'basketball') game.situation = maybeFoul(situation, random);
}
/** after a score: the other team has the ball, or the bases are empty */
export function afterScore(game: Game, scorer: 'home' | 'away', random: Random) {
  const {situation} = game;
  if (situation?.kind === 'football') game.situation = firstDown(situation, other(scorer), 25);
  if (situation?.kind === 'baseball') game.situation = {...situation, ...newCount(random), ...emptyBases};
}
/** the side likelier to score next; null when it could be either */
export function threat({situation, clockLabel}: Game): 'home' | 'away' | null {
  if (situation?.kind === 'football') return situation.possession;
  if (situation?.kind !== 'baseball' || !isInScoringPosition(situation)) return null;
  return clockLabel.startsWith('Top') ? 'away' : 'home';
}
/** what a new inning or a new quarter starts with; undefined for a sport that goes on where it was */
export function newPeriod({league}: Game, random: Random): Game['situation'] {
  if (league === 'mlb') return newInning(random);
  if (league !== 'nba') return undefined;
  return {
    kind: 'basketball',
    homeFouls: 0,
    awayFouls: 0,
    isHomeInBonus: false,
    isAwayInBonus: false,
    homeTimeouts: 4,
    awayTimeouts: 5,
  };
}
const newInning = (random: Random): BaseballSituation => ({
  kind: 'baseball',
  ...emptyBases,
  ...newCount(random),
  outs: 0,
  pitcher: 'W. Lockhart',
});

const isYards = (stat: PropStat) => /Yards$/.test(stat);
/** the players with props add to their numbers now and then */
export function addToStats(world: SampleWorld, gameId: string, random: Random) {
  for (const stats of Object.values(world.players[gameId] ?? {}))
    for (const stat of Object.keys(stats) as PropStat[])
      if (random.chance(isYards(stat) ? 0.3 : 0.12))
        stats[stat] = (stats[stat] ?? 0) + (isYards(stat) ? random.whole(3, 14) : 1);
}
