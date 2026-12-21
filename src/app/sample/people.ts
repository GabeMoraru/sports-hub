/* The made-up members: playful usernames (one as long as allowed, one as short) and their season so far. */
import type {HeadToHead, Member, Standing, Tier} from '../../model/types.ts';

const DAY = 86_400_000;

/** username, tier, wins, losses, ties, profit, previous rank */
const ROWS: [string, Tier, number, number, number, number, number][] = [
  ['ParlayPenguin', 'diamond', 54, 12, 0, 2310, 1],
  ['ChalkWitch', 'platinum', 48, 18, 0, 1540, 3],
  ['Underdog_Deluxe1', 'gold', 45, 20, 1, 1185, 2],
  ['CouchCommish', 'gold', 41, 25, 0, 870, 6],
  ['moose', 'silver', 38, 28, 0, 655, 4],
  ['SnackSpread', 'gold', 35, 30, 1, 410, 5],
  ['HalftimeHero', 'silver', 30, 36, 0, -90, 7],
  ['zed', 'bronze', 27, 38, 1, -340, 9],
  ['PushPrincess', 'silver', 25, 41, 0, -515, 8],
  ['BadBeatBarry', 'bronze', 21, 45, 0, -980, 10],
  ['over_enjoyer', 'bronze', 17, 48, 1, -1420, 11],
  ['NanaTakesUnder', 'bronze', 12, 54, 0, -1765, 12],
];

export const idOf = (username: string) => 'sample-' + username.toLowerCase();
export const ME = idOf('CouchCommish');

export const members = (now: number): Member[] =>
  ROWS.map(([username, tier], index) => ({
    id: idOf(username),
    username,
    photoUrl: '',
    tier,
    joinedAt: now - (60 - index) * DAY,
  }));

export const standings = (): Standing[] =>
  ROWS.map(([username, , wins, losses, ties, totalProfit, previousRank], index) => ({
    memberId: idOf(username),
    rank: index + 1,
    previousRank,
    wins,
    losses,
    ties,
    totalProfit,
    isInPlayoffPosition: index < 8,
  }));

/** my record against everyone else */
export const headToHead = (): HeadToHead[] =>
  ROWS.filter(([username]) => idOf(username) !== ME).map(([username], index) => ({
    memberId: ME,
    opponentId: idOf(username),
    wins: index % 4,
    losses: (index + 2) % 5,
    ties: index % 7 === 3 ? 1 : 0,
  }));

/** the longest a username can be, for layouts */
export const LONG_NAMES: Record<string, string> = {
  [ME]: 'WWWWCommish_WWWW',
  [idOf('ParlayPenguin')]: 'ParlayPenguinMMM',
  [idOf('ChalkWitch')]: 'MmmChalkWitchMmm',
  [idOf('moose')]: 'MooseOnTheLooseW',
};
