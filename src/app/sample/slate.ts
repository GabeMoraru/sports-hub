/* The sample slate: which games are on, and how each stands when the app opens. Teams are real; players are made
   up, so no real person gets invented numbers. Times are minutes from launch;
   world.ts puts them on the half hour. */
import type {GameSituation, GameState, League} from '../../model/types.ts';

/** abbreviation, name, color, alternate color */
export type TeamRow = [string, string, string, string];

export interface GameRow {
  league: League;
  away: TeamRow;
  home: TeamRow;
  state: GameState;
  startsInMinutes: number;
  clock: string;
  score: [away: number, home: number] | null;
  /** the home side's pregame spread, the total, and the home team's moneyline against the away team's */
  spread: number;
  total: number;
  moneyline: [away: number, home: number];
}

const row = (
  league: League,
  away: TeamRow,
  home: TeamRow,
  [state, startsInMinutes, clock, score]: [GameState, number, string, [number, number] | null],
  [spread, total, moneyline]: [number, number, [number, number]],
): GameRow => ({league, away, home, state, startsInMinutes, clock, score, spread, total, moneyline});

const HOUR = 60;
const DAY = 24 * HOUR;

export const SLATE: GameRow[] = [
  row(
    'nfl',
    ['BUF', 'Bills', '#00338d', '#c60c30'],
    ['KC', 'Chiefs', '#e31837', '#ffb81c'],
    ['live', -95, 'Q3 4:12', [17, 20]],
    [-2.5, 48.5, [120, -142]],
  ),
  row(
    'nfl',
    ['DAL', 'Cowboys', '#003594', '#869397'],
    ['PHI', 'Eagles', '#004c54', '#a5acaf'],
    ['scheduled', 3 * HOUR, '', null],
    [-4.5, 46.5, [180, -218]],
  ),
  row(
    'nfl',
    ['GB', 'Packers', '#203731', '#ffb612'],
    ['DET', 'Lions', '#0076b6', '#b0b7bc'],
    ['final', -5 * HOUR, 'Final', [24, 31]],
    [-3, 55, [136, -162]],
  ),
  row(
    'nfl',
    ['SF', '49ers', '#aa0000', '#b3995d'],
    ['SEA', 'Seahawks', '#002244', '#69be28'],
    ['scheduled', DAY + 2 * HOUR, '', null],
    [1.5, 44.5, [-124, 105]],
  ),
  row(
    'nba',
    ['BOS', 'Celtics', '#007a33', '#ba9653'],
    ['NY', 'Knicks', '#006bb6', '#f58426'],
    ['live', -70, 'Halftime', [58, 54]],
    [-1.5, 224.5, [105, -125]],
  ),
  row(
    'nba',
    ['DEN', 'Nuggets', '#0e2240', '#fec524'],
    ['LAL', 'Lakers', '#552583', '#fdb927'],
    ['scheduled', 90, '', null],
    [3.5, 231.5, [-154, 130]],
  ),
  row(
    'nba',
    ['MIA', 'Heat', '#98002e', '#f9a01b'],
    ['MIL', 'Bucks', '#00471b', '#eee1c6'],
    ['scheduled', 5 * HOUR, '', null],
    [-6.5, 219.5, [210, -258]],
  ),
  row(
    'ncaaf',
    ['ORE', 'Ducks', '#154733', '#fee123'],
    ['OSU', 'Buckeyes', '#bb0000', '#666666'],
    ['live', -40, 'Q2 1:47', [10, 7]],
    [-3.5, 55.5, [142, -170]],
  ),
  row(
    'ncaaf',
    ['UGA', 'Bulldogs', '#ba0c2f', '#000000'],
    ['TEX', 'Longhorns', '#bf5700', '#ffffff'],
    ['scheduled', 4 * HOUR, '', null],
    [-1, 49.5, [-102, -118]],
  ),
  row(
    'ncaab',
    ['DUKE', 'Blue Devils', '#00539b', '#ffffff'],
    ['UNC', 'Tar Heels', '#7bafd4', '#13294b'],
    ['scheduled', 2 * HOUR, '', null],
    [2.5, 152.5, [-135, 114]],
  ),
  row(
    'ncaab',
    ['KU', 'Jayhawks', '#0051ba', '#e8000d'],
    ['UK', 'Wildcats', '#0033a0', '#ffffff'],
    ['scheduled', DAY, '', null],
    [-4, 147.5, [154, -185]],
  ),
  row(
    'mlb',
    ['NYY', 'Yankees', '#003087', '#e4002c'],
    ['LAD', 'Dodgers', '#005a9c', '#ef3e42'],
    ['scheduled', 6 * HOUR, '', null],
    [-1.5, 8.5, [124, -148]],
  ),
  row(
    'mlb',
    ['ATL', 'Braves', '#ce1141', '#13274f'],
    ['CHC', 'Cubs', '#0e3386', '#cc3433'],
    ['final', -4 * HOUR, 'Final/10', [5, 4]],
    [1.5, 7.5, [-112, -108]],
  ),
  row(
    'mlb',
    ['TOR', 'Blue Jays', '#134a8e', '#e8291c'],
    ['SEA', 'Mariners', '#005c5c', '#c4ced4'],
    ['live', -80, 'Bot 6th', [3, 2]],
    [-1.5, 7.5, [118, -140]],
  ),
];

/** where the games being played stand, by id; one without (halftime) has nothing to show */
export const SITUATIONS: Record<string, GameSituation> = {
  'nfl-buf-kc': {
    kind: 'football',
    possession: 'home',
    down: 3,
    distance: 4,
    yardLine: 84,
    homeTimeouts: 3,
    awayTimeouts: 2,
  },
  'ncaaf-ore-osu': {
    kind: 'football',
    possession: 'away',
    down: 2,
    distance: 7,
    yardLine: 62,
    homeTimeouts: 1,
    awayTimeouts: 3,
  },
  'mlb-tor-sea': {
    kind: 'baseball',
    onFirst: true,
    onSecond: false,
    onThird: true,
    balls: 2,
    strikes: 1,
    outs: 1,
    batter: 'R. Quist',
    pitcher: 'W. Lockhart',
  },
};

/** the made-up stars of the sample games, by team: name, stat, line, over price (null: an anytime touchdown), and the
    number so far in a game being played */
export const PLAYERS: [team: string, name: string, stat: string, line: number | null, price: number, soFar?: number][] =
  [
    ['KC', 'Dante Marlow', 'passingYards', 274.5, -115, 213],
    ['KC', 'Theo Vance', 'receptions', 5.5, -130, 6],
    ['KC', 'Theo Vance', 'anytimeTouchdown', null, 115],
    ['BUF', 'Cole Ransom', 'passingYards', 248.5, -110, 188],
    ['BUF', 'Micah Stroud', 'rushingYards', 68.5, -105, 41],
    ['PHI', 'Ellis Boone', 'rushingYards', 88.5, -120],
    ['PHI', 'Ellis Boone', 'anytimeTouchdown', null, -145],
    ['DAL', 'Rhett Calloway', 'receivingYards', 79.5, -110],
    ['SEA', 'Jonah Pike', 'passingTouchdowns', 1.5, -135],
    ['NY', 'Marcus Hale', 'points', 27.5, -115, 16],
    ['NY', 'Marcus Hale', 'assists', 6.5, 105, 4],
    ['BOS', 'Isaiah Trent', 'threes', 3.5, -125, 2],
    ['LAL', 'Andre Whitlock', 'pointsReboundsAssists', 41.5, -110],
    ['DEN', 'Nikola Varga', 'rebounds', 12.5, -105],
    ['MIL', 'Deshawn Orr', 'points', 30.5, -110],
    ['LAD', 'Kenji Abara', 'totalBases', 1.5, -120],
    ['LAD', 'Kenji Abara', 'homeRuns', 0.5, 260],
    ['NYY', 'Wade Lockhart', 'strikeouts', 6.5, -140],
  ];
