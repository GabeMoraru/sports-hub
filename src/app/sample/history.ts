/* My bets of the sample's earlier weeks, so a season has a shape: five settled weeks that add up to my total in
   people.ts. Only what a finished ticket shows; their games are long gone from the slate. */
import {payoutOf} from '../../model/odds.ts';
import type {Bet, BetLeg, League, MarketKind, SelectionSide} from '../../model/types.ts';
import {betIdOf, idOf, ME} from './people.ts';
import {MINUTE, onTheHalfHour} from './world.ts';

const DAY = 86_400_000;

/** league, market, side, line, price, label, game */
type LegRow = [League, MarketKind, SelectionSide, number | null, number, string, string];
/** week, stake, won or lost, legs, and what was special about it */
type BetRow = [number, number, 'won' | 'lost' | 'push', LegRow[], ('allIn' | 'boost')?];

const ROWS: BetRow[] = [
  [1, 150, 'won', [['nfl', 'spread', 'home', -3, -110, 'Lions -3', 'CHI @ DET']]],
  [1, 200, 'lost', [['nba', 'total', 'over', 228.5, -108, 'Over 228.5', 'PHX @ DAL']]],
  [1, 150, 'won', [['nfl', 'moneyline', 'away', null, 135, 'Bills to win', 'BUF @ BAL']]],
  [1, 150, 'won', [['ncaaf', 'spread', 'away', 6.5, -105, 'Ducks +6.5', 'ORE @ UW']]],
  [1, 150, 'lost', [['mlb', 'moneyline', 'home', null, -120, 'Cubs to win', 'STL @ CHC']]],
  [2, 200, 'lost', [['nfl', 'spread', 'home', -7, -110, 'Eagles -7', 'NYG @ PHI']]],
  [2, 150, 'won', [['nba', 'spread', 'away', 4.5, -110, 'Knicks +4.5', 'NY @ CLE']], 'boost'],
  [2, 200, 'lost', [['nfl', 'total', 'under', 43.5, -112, 'Under 43.5', 'SEA @ SF']]],
  [2, 100, 'push', [['nfl', 'spread', 'away', 3, -115, 'Packers +3', 'GB @ MIN']]],
  [2, 125, 'lost', [['ncaab', 'moneyline', 'home', null, 110, 'Tar Heels to win', 'KU @ UNC']]],
  [
    3,
    75,
    'won',
    [
      ['nfl', 'spread', 'home', -2.5, -110, 'Chiefs -2.5', 'LV @ KC'],
      ['nfl', 'moneyline', 'away', null, 125, 'Texans to win', 'HOU @ TEN'],
      ['nba', 'total', 'under', 221.5, -105, 'Under 221.5', 'MIA @ BOS'],
      ['ncaaf', 'spread', 'home', -10, -110, 'Buckeyes -10', 'PSU @ OSU'],
    ],
  ],
  [3, 200, 'lost', [['nba', 'spread', 'home', -5.5, -110, 'Bucks -5.5', 'IND @ MIL']]],
  [3, 200, 'lost', [['nfl', 'total', 'over', 47.5, -108, 'Over 47.5', 'DAL @ WSH']]],
  [3, 200, 'won', [['nfl', 'moneyline', 'home', null, -140, 'Chargers to win', 'DEN @ LAC']]],
  [3, 100, 'lost', [['mlb', 'total', 'under', 8.5, -110, 'Under 8.5', 'NYY @ BOS']]],
  [4, 100, 'lost', [['nfl', 'spread', 'away', 1.5, -110, 'Bengals +1.5', 'CIN @ PIT']]],
  [4, 150, 'won', [['nba', 'total', 'over', 233.5, -113, 'Over 233.5', 'ATL @ SAC']]],
  [4, 100, 'lost', [['ncaaf', 'moneyline', 'home', null, 160, 'Longhorns to win', 'UGA @ TEX']]],
  [5, 100, 'lost', [['nfl', 'spread', 'home', -4, -110, '49ers -4', 'LAR @ SF']]],
  [5, 125, 'won', [['nba', 'moneyline', 'away', null, 115, 'Nuggets to win', 'DEN @ OKC']], 'boost'],
  [5, 125, 'lost', [['nfl', 'total', 'under', 45, -110, 'Under 45', 'MIN @ GB']]],
  [5, 100, 'lost', [['ncaab', 'spread', 'away', 8.5, -105, 'Wildcats +8.5', 'UK @ DUKE']]],
  [5, 500, 'won', [['nfl', 'moneyline', 'home', null, 110, 'Bills to win', 'MIA @ BUF']], 'allIn'],
];

/** whose picks some of them followed, by their place in ROWS */
const TAILED: Record<number, string> = {2: 'ParlayPenguin', 7: 'ParlayPenguin', 13: 'moose', 16: 'ParlayPenguin'};
const FADED: Record<number, string> = {4: 'ParlayPenguin', 17: 'zed'};
const followed = (username: string | undefined) => (username ? betIdOf(idOf(username), 'past') : null);

/** newest first, like the rest of my bets */
export const earlierBets = (now: number, currentWeek: number): Bet[] =>
  ROWS.map(([week, stake, status, legRows, extra], index): Bet => {
    const at = now - ((currentWeek - week) * 7 + 1) * DAY + index * 60_000;
    const boostPercent = extra === 'boost' ? 30 : 0;
    const legs = legRows.map(([league, marketKind, side, line, price, label, gameLabel], place): BetLeg => {
      const gameId = `past-${index}-${place}`;
      const marketId = `${gameId}:${marketKind}`;
      const shared = {gameId, league, marketId, marketKind, phase: 'pregame' as const, side, line, price, prop: null};
      return {...shared, label, gameLabel, gameStartsAt: onTheHalfHour(at + 60 * MINUTE), result: status};
    });
    const prices = legs.map((leg) => leg.price);
    return {
      id: betIdOf(ME, `past-${String(index).padStart(2, '0')}`),
      memberId: ME,
      weekId: `sample-w${week}`,
      legs,
      stake,
      payout: payoutOf(stake, status === 'push' ? [] : prices, boostPercent),
      boostPercent,
      isAllIn: extra === 'allIn',
      isPractice: false,
      status,
      offeredPrice: null,
      offer: null,
      isShared: false,
      tailedBetId: followed(TAILED[index]),
      fadedBetId: followed(FADED[index]),
      placedAt: at,
      acceptedAt: at,
      settledAt: at + 4 * 3_600_000,
    };
  }).reverse();
