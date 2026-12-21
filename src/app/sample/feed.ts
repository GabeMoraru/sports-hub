/* What everyone has been up to in the sample. */
import type {FeedItem, FeedKind, Reaction} from '../../model/types.ts';
import {idOf} from './people.ts';
import {MINUTE} from './world.ts';

export function feed(now: number): FeedItem[] {
  const item = (
    minutesAgo: number,
    kind: FeedKind,
    username: string,
    text: string,
    betId: string | null = null,
    reactions: Partial<Record<Reaction, string[]>> = {},
  ): FeedItem => ({
    id: `feed-${minutesAgo}`,
    kind,
    memberId: idOf(username),
    betId,
    text,
    at: now - minutesAgo * MINUTE,
    reactions: Object.fromEntries(
      Object.entries(reactions).map(([reaction, names]) => [reaction, names.map(idOf)]),
    ) as FeedItem['reactions'],
  });
  return [
    item(
      3,
      'allIn',
      'BadBeatBarry',
      'went All In on Under 46.5 (DAL @ PHI)',
      `${idOf('BadBeatBarry')}.nfl-dal-phi:total`,
      {
        fire: ['ParlayPenguin', 'zed'],
        skull: ['ChalkWitch'],
      },
    ),
    item(48, 'sharedBet', 'ParlayPenguin', 'shared Bucks -6.5', `${idOf('ParlayPenguin')}.nba-mia-mil:spread`, {
      respect: ['CouchCommish'],
    }),
    item(4 * 60, 'bigWin', 'moose', 'hit a 2-leg parlay', `${idOf('moose')}.nfl-gb-det:moneyline`, {
      fire: ['SnackSpread', 'HalftimeHero', 'over_enjoyer'],
      respect: ['Underdog_Deluxe1'],
    }),
    item(4 * 60 + 2, 'badBeat', 'zed', 'lost the Packers by one score', null, {
      laugh: ['BadBeatBarry', 'PushPrincess'],
    }),
    item(9 * 60, 'bust', 'NanaTakesUnder', 'is out of chips for the week', null, {
      skull: ['over_enjoyer', 'BadBeatBarry', 'zed'],
    }),
    item(26 * 60, 'rankChange', 'CouchCommish', 'climbed from 6th to 4th'),
    item(52 * 60, 'weeklyWinner', 'ParlayPenguin', 'won week 5 with +640', null, {
      respect: ['ChalkWitch', 'moose', 'SnackSpread'],
    }),
    item(80 * 60, 'memberJoined', 'HalftimeHero', 'joined'),
  ];
}
