/* The made-up members: playful usernames (one as long as allowed, one as short) and their season so far. */
import {playoffSize} from '../../model/season.ts';
import type {HeadToHead, Member, Standing, Tier} from '../../model/types.ts';

const DAY = 86_400_000;

/** username, tier, wins, losses, ties, profit, previous rank */
const ROWS: [string, Tier, number, number, number, number, number][] = [
  ['ParlayPenguin', 'diamond', 46, 9, 0, 2310, 1],
  ['ChalkWitch', 'platinum', 41, 14, 0, 1540, 3],
  ['Underdog_Deluxe1', 'gold', 38, 16, 1, 1185, 2],
  ['CouchCommish', 'gold', 34, 21, 0, 870, 6],
  ['moose', 'silver', 32, 23, 0, 655, 4],
  ['SnackSpread', 'gold', 29, 25, 1, 410, 5],
  ['HalftimeHero', 'silver', 25, 30, 0, -90, 7],
  ['zed', 'bronze', 22, 32, 1, -340, 9],
  ['PushPrincess', 'silver', 20, 35, 0, -515, 8],
  ['BadBeatBarry', 'bronze', 17, 38, 0, -980, 10],
  ['over_enjoyer', 'bronze', 14, 40, 1, -1420, 11],
  ['NanaTakesUnder', 'bronze', 10, 45, 0, -1765, 12],
];

export const idOf = (username: string) => 'sample-' + username.toLowerCase();
export const ME = idOf('CouchCommish');

/** a bet's id: whose it is, a name to find it by, and an end as random as a real one's, which its ticket prints */
export function betIdOf(memberId: string, name: string): string {
  let hash = 7;
  for (const letter of `${memberId}.${name}`) hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193) >>> 0;
  return `${memberId}.${name}.${(hash + 36 ** 6).toString(36).slice(-6)}`;
}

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
    weekShares: (wins + ties / 2) / (ROWS.length - 1),
    totalProfit,
    isInPlayoffPosition: index < playoffSize(ROWS.length),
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
