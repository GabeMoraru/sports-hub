/* Twelve people and how they bet: what each does in a week, as moments and actions. Everything goes through the calls the
   phone makes, and some of it is meant to be refused. */
import type {BetSlip, SlipLeg} from '../../src/model/betting.ts';
import type {DailyCard} from '../../src/model/dailyCard.ts';
import type {Bet, Market, SelectionSide} from '../../src/model/types.ts';
import {addToGroupParlay, lockGroupParlay, takeBackGroupPick} from '../src/bets/groupParlay.ts';
import {answerOddsChange, placeBet, shareBet} from '../src/bets/placeBet.ts';
import {pickCardSide} from '../src/cards/pickCardSide.ts';
import {openGame} from '../src/lines/props.ts';
import {createProfile} from '../src/members/profile.ts';
import type {Refusal} from '../src/refusal.ts';
import {HOUR, MINUTE, type StoredBet, type StoredWeek} from '../src/server.ts';
import type {Hub} from './hub.ts';
import type {Random, ScriptedGame, World} from './world.ts';

export type Habit =
  'steady' | 'parlays' | 'live' | 'allIn' | 'reckless' | 'sitter' | 'short' | 'follower' | 'props' | 'late' | 'leaver';
export interface Person {
  id: string;
  habit: Habit;
}
export const PEOPLE: readonly Person[] = [
  {id: 'ana', habit: 'steady'},
  {id: 'ben', habit: 'steady'},
  {id: 'cleo', habit: 'parlays'},
  {id: 'dev', habit: 'live'},
  {id: 'eli', habit: 'live'},
  {id: 'fay', habit: 'allIn'},
  {id: 'gus', habit: 'reckless'},
  {id: 'hana', habit: 'sitter'},
  {id: 'ivo', habit: 'short'},
  {id: 'june', habit: 'follower'},
  {id: 'kai', habit: 'late'},
  {id: 'lou', habit: 'leaver'},
];
export interface Moment {
  at: number;
  act: () => Promise<unknown>;
}

export function createCrowd(world: World, hub: Hub, random: Random) {
  const {server} = hub;
  /** how often each answer was heard, refusals by their code */
  const heard: Record<string, number> = {};
  const note = (what: string) => void (heard[what] = (heard[what] ?? 0) + 1);
  let requests = 0;
  let offers = 0;

  async function ask<Answer>(call: () => Promise<Answer>): Promise<Answer | null> {
    try {
      const answer = await call();
      note('accepted');
      return answer;
    } catch (error) {
      const {callCode} = error as Partial<Refusal>;
      if (!callCode) throw error;
      note(callCode);
      return null;
    }
  }
  const join = ({id}: Person) =>
    ask(() => createProfile(server, {uid: id, googleId: 'google-' + id}, {username: id + '_plays'}, 100));

  /** a side for every game on the newest card, whether it is still open or not */
  async function playCard(memberId: string) {
    const {docs} = await server.firestore.collection('cards').orderBy('postedAt', 'desc').limit(1).get();
    for (const card of docs.map((one) => one.data() as DailyCard))
      for (const {gameId} of card.games) {
        const side = random.pick(['home', 'away'] as const);
        await ask(() => pickCardSide(server, memberId, {cardId: card.id, gameId, side}));
      }
  }

  /** what a phone would show now: the price as the feed has it */
  async function look(gameId: string, kind: 'spread' | 'total' | 'moneyline', side: SelectionSide, isLive = false) {
    const league = world.games.get(gameId)!.league;
    const markets = await world.feeds.gameOdds(league, gameId).catch((): Market[] => []);
    const market = markets.find(({id}) => id === `${gameId}:${kind}${isLive ? ':live' : ''}`);
    return legOf(market, side);
  }
  function legOf(market: Market | undefined, side: SelectionSide): SlipLeg | null {
    const selection = market?.selections.find((one) => one.side === side);
    return market && selection
      ? {marketId: market.id, side, seenLine: selection.line, seenPrice: selection.price}
      : null;
  }
  async function bet(memberId: string, legs: (SlipLeg | null)[], stake: number, change: Partial<BetSlip> = {}) {
    if (legs.some((leg) => !leg)) return null;
    const slip = {
      requestId: 'request-' + ++requests,
      legs,
      stake,
      useBoost: false,
      isAllIn: false,
      isShared: false,
      ...change,
    };
    const call = () => ask(() => placeBet(server, memberId, slip));
    // a phone on a bad line sends it twice
    const [placed] = requests % 5 === 0 ? await Promise.all([call(), call()]) : [await call()];
    return placed as Bet | null;
  }
  const chipsOf = async (memberId: string, weekId: string) =>
    ((await server.firestore.doc(`weeks/${weekId}/bankrolls/${memberId}`).get()).data()?.chips as number) ?? 1000;

  /** a bet on a game being played, and whatever its hold leads to */
  async function betLive(memberId: string, game: ScriptedGame) {
    const kind = random.pick(['spread', 'total'] as const);
    const side = kind === 'total' ? random.pick(['over', 'under'] as const) : random.pick(['home', 'away'] as const);
    const placed = await bet(memberId, [await look(game.id, kind, side, true)], random.pick([50, 100]));
    if (!placed) return;
    for (let round = 0; round < 6; round++) {
      await hub.poll();
      const stored = (await server.firestore.doc('bets/' + placed.id).get()).data() as StoredBet;
      if (!stored.isUnsettled || stored.status === 'open') return note('live ' + stored.status);
      if (stored.status !== 'oddsChanged') continue;
      // in turn, so that every season has them all
      const answer = (['accept', 'decline', 'ignore'] as const)[offers++ % 3];
      note('offer ' + answer);
      if (answer !== 'ignore')
        await ask(() => answerOddsChange(server, memberId, {betId: placed.id, accept: answer === 'accept'}));
    }
    note('live left hanging');
  }

  /** the same six bets for whoever is given, chip for chip: they finish level */
  const sameWeek = (
    memberIds: readonly string[],
    games: readonly ScriptedGame[],
    pickSide = (): SelectionSide => 'home',
  ): Moment[] =>
    games.slice(0, 6).map((game) => ({
      at: game.startsAt - 3 * HOUR,
      act: async () => {
        const leg = await look(game.id, 'spread', pickSide());
        for (const id of memberIds) await bet(id, [leg], 130);
      },
    }));

  /** a week that counts for each of them, whatever the results */
  const plainWeek = (memberIds: readonly string[], games: readonly ScriptedGame[]): Moment[] =>
    memberIds.flatMap((id) => sameWeek([id], games, () => random.pick(['home', 'away'])));

  /** every chip on four losers, which only the script can know, and on for practice */
  function badWeek(id: string, games: readonly ScriptedGame[]): Moment[] {
    const leadOf = (game: ScriptedGame) => {
      const {home, away} = world.scoreOf(game, game.endsAt);
      return home - away;
    };
    const place = (game: ScriptedGame, stake: number): Moment => ({
      at: game.startsAt - HOUR,
      act: async () => bet(id, [await look(game.id, 'moneyline', leadOf(game) > 0 ? 'away' : 'home')], stake),
    });
    const decided = games.slice(0, 5).filter((game) => leadOf(game) !== 0);
    return [...decided.slice(0, 4).map((game) => place(game, 250)), ...games.slice(5).map((game) => place(game, 100))];
  }

  /** one member's week */
  function plan({id, habit}: Person, week: StoredWeek, games: readonly ScriptedGame[]): Moment[] {
    const before = (game: ScriptedGame) => game.startsAt - random.between(20, 600) * MINUTE;
    const single = (game: ScriptedGame, stake: number, change: Partial<BetSlip> = {}): Moment => ({
      at: Math.max(before(game), week.opensAt + 10 * MINUTE),
      act: async () => {
        const kind = random.pick(['spread', 'total', 'moneyline'] as const);
        const side =
          kind === 'total' ? random.pick(['over', 'under'] as const) : random.pick(['home', 'away'] as const);
        const placed = await bet(id, [await look(game.id, kind, side)], stake, change);
        if (placed && random.next() < 0.3) await ask(() => shareBet(server, id, {betId: placed.id}));
      },
    });
    const parlay = (some: readonly ScriptedGame[], stake: number): Moment => ({
      at: week.opensAt + random.between(60, 2000) * MINUTE,
      act: async () => {
        const legs = await Promise.all(some.map((game) => look(game.id, 'moneyline', random.pick(['home', 'away']))));
        await bet(id, legs, stake, {isShared: random.next() < 0.5});
      },
    });
    const usual = games.map((game) => single(game, random.pick([130, 140, 150]), {useBoost: random.next() < 0.3}));
    const live = games.map((game) => ({
      at: game.startsAt + random.between(5, 120) * MINUTE,
      act: () => betLive(id, game),
    }));
    const props = games
      .filter((game) => Object.keys(game.players).length)
      .map((game) => ({
        at: game.startsAt - 2 * HOUR,
        act: async () => {
          await openGame(server, id, {gameId: game.id});
          const found = (await server.firestore.doc('props/' + game.id).get()).data() as
            {markets: Market[]} | undefined;
          for (const market of found?.markets ?? []) await bet(id, [legOf(market, random.pick(['over', 'under']))], 60);
        },
      }));
    switch (habit) {
      case 'sitter':
        return [];
      case 'short':
        return usual.slice(0, 3);
      case 'parlays':
        return [parlay(games.slice(1, 4), 125), parlay(games.slice(4, 7), 125), ...usual, ...props];
      case 'live':
        return [...usual.slice(0, 5), ...live.slice(0, 4), cheat(id, games[1], week)];
      case 'reckless':
        // two games' limit at a time until it is gone, then on for practice
        return [
          parlay(games.slice(0, 3), 250),
          parlay(games.slice(3, 6), 250),
          ...games.map((game) => single(game, 250)),
        ];
      case 'allIn':
        return [
          ...games.slice(0, 3).map((game) => single(game, 100)),
          {
            at: games[4].startsAt - HOUR,
            act: async () => {
              const leg = await look(games[4].id, 'spread', random.pick(['home', 'away']));
              await bet(id, [leg], await chipsOf(id, week.id), {isAllIn: true});
            },
          },
          ...games.slice(5).map((game) => single(game, 200)),
        ];
      case 'follower':
        return [...usual.slice(0, 6), ...games.slice(2, 6).map((game) => follow(id, game, week))];
      default:
        return usual;
    }
  }

  /** whatever others shared or already have running, tailed or faded */
  const follow = (id: string, game: ScriptedGame, week: StoredWeek): Moment => ({
    at: game.startsAt - 10 * MINUTE,
    act: async () => {
      const shared = await server.firestore.collection('publicBets').where('weekId', '==', week.id).get();
      const found = shared.docs
        .map((one) => one.data() as Bet)
        .find(({legs, memberId}) => memberId !== id && legs.length === 1 && legs[0].gameId === game.id);
      if (!found || found.legs[0].marketKind === 'playerProp') return;
      const {marketKind, side} = found.legs[0];
      const opposite = {home: 'away', away: 'home', over: 'under', under: 'over', yes: 'yes'} as const;
      const isFade = random.next() < 0.5;
      const leg = await look(game.id, marketKind, isFade ? opposite[side] : side);
      await bet(id, [leg], 50, isFade ? {fadedBetId: found.id} : {tailedBetId: found.id});
    },
  });

  /** a pregame price kept until the game has started, and a bet sent after the week's closing */
  const cheat = (id: string, game: ScriptedGame, week: StoredWeek): Moment => ({
    at: game.startsAt - MINUTE,
    act: async () => {
      const kept = await look(game.id, 'spread', 'home');
      world.now = Math.max(world.now, game.startsAt + 5 * 1000);
      const placed = await bet(id, [kept], 25);
      if (placed) throw new Error(`${id} bet on ${game.id} after its start, week ${week.id}`);
      note('late bets turned away');
    },
  });

  /** four build one ticket, all at once where they can, and bet it; one follows, one has no part in it, one is too late */
  function groupParlay(games: readonly ScriptedGame[]): Moment[] {
    const [first, ...others] = ['ana', 'ben', 'cleo', 'eli'];
    const theirs = games.slice(2, 6);
    let groupParlayId: string | null = null;
    const add = (memberId: string, {id}: ScriptedGame) =>
      ask(() => addToGroupParlay(server, memberId, {groupParlayId, marketId: id + ':moneyline', side: 'home'}));
    const take = async (memberId: string, change: Partial<BetSlip> = {groupParlayId}) =>
      bet(memberId, await Promise.all(theirs.map(({id}) => look(id, 'moneyline', 'home'))), 25, change);
    return [
      {
        // the feed lists a day's basketball that day
        at: theirs[0].startsAt - 3 * HOUR,
        act: async () => {
          groupParlayId = (await add(first, theirs[0]))!.id;
          await Promise.all(others.map((id, index) => add(id, theirs[index + 1])));
          await take(first);
          await ask(() => takeBackGroupPick(server, 'eli', {groupParlayId}));
          await add('eli', theirs[3]);
          await ask(() => lockGroupParlay(server, first, {groupParlayId}));
          for (const id of [first, ...others]) {
            const placed = await take(id);
            if (!placed) continue;
            note('group parlay bet');
            if (await take('june', {tailedBetId: placed.id})) note('group parlay tailed');
          }
          await take('hana');
        },
      },
      {
        at: theirs[0].startsAt + 3 * MINUTE,
        act: async () => {
          if (await take(first)) throw new Error('a group parlay was bet after its first game had started');
        },
      },
    ];
  }

  return {heard, join, playCard, groupParlay, plan, sameWeek, plainWeek, badWeek, bet, look};
}
export type Crowd = ReturnType<typeof createCrowd>;
