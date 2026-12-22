/* What everyone has been up to in the sample. News of a bet comes from the bet, by the rules the server posts it by: nothing
   that hints at chips while betting is open. */
import {feedItemsFor, sharedBetItem} from '../../model/feed.ts';
import type {Bet, FeedItem, FeedKind, Reaction} from '../../model/types.ts';
import {idOf} from './people.ts';
import {MINUTE} from './world.ts';

type Reactions = Partial<Record<Reaction, string[]>>;
const reactionsOf = (names: Reactions) =>
  Object.fromEntries(Object.entries(names).map(([reaction, usernames]) => [reaction, usernames.map(idOf)]));

/** the news of `bets` as it is told once each has settled (or been shared) */
export function newsOf(bets: readonly Bet[], chips: Readonly<Record<string, number>>, at: number, isClosed: boolean) {
  return bets.flatMap((bet): FeedItem[] => {
    if (bet.status === 'open') return [sharedBetItem(bet, bet.placedAt) ?? []].flat();
    const weekBets = bets.filter((one) => one.memberId === bet.memberId);
    return feedItemsFor(bet, {facts: [], bankroll: chips[bet.memberId] ?? 0, weekBets, at, isClosed});
  });
}

const REACTIONS_TO: Record<string, Reactions> = {
  BadBeatBarry: {fire: ['ParlayPenguin', 'zed'], skull: ['ChalkWitch']},
  ParlayPenguin: {respect: ['CouchCommish']},
};

export function feed(now: number, otherBets: readonly Bet[], chips: Readonly<Record<string, number>>): FeedItem[] {
  const item = (
    minutesAgo: number,
    kind: FeedKind,
    username: string,
    text: string,
    reactions: Reactions = {},
  ): FeedItem => ({
    id: `feed-${minutesAgo}`,
    kind,
    memberId: idOf(username),
    betId: null,
    text,
    at: now - minutesAgo * MINUTE,
    reactions: reactionsOf(reactions),
  });
  const news = newsOf(otherBets, chips, now - 4 * 60 * MINUTE, false).map((one) => {
    const username = Object.keys(REACTIONS_TO).find((name) => idOf(name) === one.memberId);
    return username ? {...one, reactions: reactionsOf(REACTIONS_TO[username])} : one;
  });
  return [
    ...news,
    item(4 * 60 + 2, 'badBeat', 'zed', 'lost Over 55.5 by half a point', {
      laugh: ['BadBeatBarry', 'PushPrincess'],
    }),
    item(5 * 60, 'bigWin', 'SnackSpread', 'hit a 3-leg parlay at +596', {
      fire: ['moose', 'HalftimeHero', 'over_enjoyer'],
      respect: ['Underdog_Deluxe1'],
    }),
    item(26 * 60, 'rankChange', 'CouchCommish', 'climbed from 6th to 4th'),
    item(52 * 60, 'weeklyWinner', 'ParlayPenguin', 'won week 5 with +430', {
      respect: ['ChalkWitch', 'moose', 'SnackSpread'],
    }),
    item(80 * 60, 'memberJoined', 'HalftimeHero', 'joined'),
  ];
}
