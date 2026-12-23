/* The feed as a story: what belongs together told once, and how much each thing weighs. Pure: from the items as the server
   wrote them, and the bets I may see. */
import type {Bet, FeedItem, FeedKind, Reaction} from './types.ts';

/** win: a ticket. badBeat: set apart. pick: a shared bet, with a way to tail it. plain: a line with reactions. quiet: one
    line and nothing else. */
export type StoryWeight = 'win' | 'badBeat' | 'pick' | 'plain' | 'quiet';
/** what one member did. News of the same bet (all in, and out of chips by it) is one telling. */
export interface Telling {
  item: FeedItem;
  isAllIn: boolean;
  isBust: boolean;
}
export interface FeedStory {
  /** the oldest item's: it stays when someone else gets on the same pick */
  id: string;
  weight: StoryWeight;
  /** the newest thing in it */
  at: number;
  /** who did it first comes first */
  tellings: Telling[];
  /** everything in it, newest first */
  items: FeedItem[];
  /** to all of it, a member once each */
  reactions: FeedItem['reactions'];
}

const WEIGHTS: Record<FeedKind, StoryWeight> = {
  bigWin: 'win',
  badBeat: 'badBeat',
  sharedBet: 'pick',
  allIn: 'plain',
  bust: 'plain',
  weeklyWinner: 'plain',
  cleanCard: 'plain',
  bestEye: 'plain',
  rankChange: 'quiet',
  memberJoined: 'quiet',
};
/** of the news a settled bet makes, the one that tells it; the others are added to it */
const RESULTS: readonly FeedKind[] = ['bigWin', 'badBeat', 'allIn', 'bust'];

/** the same question answered the same way, whatever the line and the price were when each of them took it */
const pickOf = (bet: Pick<Bet, 'legs'>) =>
  bet.legs
    .map(({gameId, marketKind, prop, side}) => [gameId, marketKind, prop?.playerId, prop?.stat, side].join(':'))
    .sort()
    .join('+');

type ToldBet = Pick<Bet, 'legs' | 'groupParlay'>;
function groupOf({id, kind, text}: FeedItem, bet: ToldBet | null): string {
  // one ticket, at whatever price each of them took it: what became of it is told once
  if (bet?.groupParlay && kind !== 'allIn' && kind !== 'bust') return `${kind} group ${bet.groupParlay.id}`;
  if (kind === 'badBeat') return `${kind} ${text}`;
  return bet && (kind === 'sharedBet' || kind === 'bigWin') ? `${kind} ${pickOf(bet)}` : id;
}

function reactionsTo(items: readonly FeedItem[]): FeedItem['reactions'] {
  const all: Partial<Record<Reaction, string[]>> = {};
  for (const {reactions} of items)
    for (const [reaction, ids] of Object.entries(reactions) as [Reaction, string[]][])
      all[reaction] = [...new Set([...(all[reaction] ?? []), ...ids])];
  return all;
}

/** `items`: newest first, as the feed comes */
export function feedStories(items: readonly FeedItem[], betOf: (item: FeedItem) => ToldBet | null): FeedStory[] {
  const groups = new Map<string, FeedItem[]>();
  const newsOfBet = Map.groupBy(
    items.filter(({betId, kind}) => betId && RESULTS.includes(kind)),
    ({betId}) => betId,
  );
  let joinedGroup: string | null = null;
  for (const item of items) {
    const news = RESULTS.includes(item.kind) ? newsOfBet.get(item.betId) : undefined;
    const lead = RESULTS.flatMap((kind) => news?.find((one) => one.kind === kind) ?? [])[0] ?? item;
    // people who joined one after the other are one line; anything told in between ends it
    joinedGroup = item.kind === 'memberJoined' ? (joinedGroup ?? item.id) : null;
    const key = joinedGroup ?? groupOf(lead, betOf(lead));
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()].map((group): FeedStory => {
    const tellings = group.toReversed().flatMap((item): Telling[] => {
      const news = RESULTS.includes(item.kind) ? newsOfBet.get(item.betId) : undefined;
      if (!news) return [{item, isAllIn: false, isBust: false}];
      const has = (kind: FeedKind) => news.some((one) => one.kind === kind);
      if (item.kind !== RESULTS.find(has)) return [];
      return [{item, isAllIn: has('allIn') && item.kind !== 'allIn', isBust: has('bust') && item.kind !== 'bust'}];
    });
    return {
      id: tellings[0].item.id,
      weight: WEIGHTS[tellings[0].item.kind],
      at: group[0].at,
      tellings,
      items: group,
      reactions: reactionsTo(group),
    };
  });
}
