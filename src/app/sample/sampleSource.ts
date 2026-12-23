/* A made-up season behind HubSource, for design, tests and trying the app without Firebase. It behaves like the server:
   the model decides bets, holds and settlement. Time is paced (kit/pace.svelte.ts), so a test can hold it still. */
import {afterPaced} from '../../kit/pace.svelte.ts';
import {decideBet, freshNumbers} from '../../model/betting.ts';
import {WEEKLY_BANKROLL} from '../../model/limits.ts';
import {isPickOpen} from '../../model/dailyCardRules.ts';
import {feedItemsFor, sharedBetItem} from '../../model/feed.ts';
import {answerOffer, decideHold, holdEndsAt} from '../../model/liveHold.ts';
import {usernameKey, usernameProblem} from '../../model/username.ts';
import {publicCopy} from '../../model/visibility.ts';
import {ledgerFor, settleBet} from '../../model/settlement.ts';
import {LEAGUES} from '../../model/types.ts';
import type {Bet, Game, LedgerEntry, Member} from '../../model/types.ts';
import {CallError} from '../hubSource.ts';
import type {HubSource, Stop} from '../hubSource.ts';
import {chipsAfter} from './bets.ts';
import {buildCards, followSampleCards, sampleCardTable} from './cards.ts';
import {boxScore, newRunning, playTick} from './games.ts';
import {ME} from './people.ts';
import {createGroupPlay} from './groupParlays.ts';
import {joinSampleRail} from './rail.ts';
import {buildState, SCENARIOS} from './state.ts';
import type {SampleState, Scenario} from './state.ts';

const TICK_MS = 2500;
const CALL_MS = 400;
/** the sample's live hold, shorter than the real one */
const HOLD_MS = 6000;
const NAME_CHANGE_MS = 7 * 24 * 60 * 60 * 1000;

/** a test showing a season of its own (test/support/scenes.js): what the sample says of members, bets and tables is not
    delivered, or a later tick or call would write over it. `histories`: told in place of the sample's. `isHistoryHeld`: those stay too */
export const sampleHold: {isHeld: boolean; isHistoryHeld: boolean; histories: SampleState['histories'] | null} = {
  isHeld: false,
  isHistoryHeld: false,
  histories: null,
};

export function createSampleSource(parameters: URLSearchParams): HubSource {
  const asked = parameters.get('scenario') as Scenario;
  const scenario: Scenario = SCENARIOS.includes(asked) ? asked : 'midSeason';
  const state = buildState(scenario, Number(parameters.get('seed') ?? 1), Date.now());
  const {world, random} = state;
  const running = newRunning();
  const ledger: LedgerEntry[] = [];
  for (const bet of state.myBets) ledger.push(...ledgerFor(bet, ledger, state.now));

  // ---- watching: every watcher reads the state again after a change, and hears only what differs
  const watchers = new Set<() => void>();
  function watch<Value>(read: () => Value, next: (value: Value) => void, isSeason = false, isHistory = false): Stop {
    let last: string | undefined;
    const check = () => {
      if ((isSeason && sampleHold.isHeld) || (isHistory && sampleHold.isHistoryHeld)) return;
      const value = read();
      const now = JSON.stringify(value) ?? 'null';
      if (now === last) return;
      last = now;
      next(structuredClone(value));
    };
    watchers.add(check);
    queueMicrotask(() => watchers.has(check) && check());
    return () => void watchers.delete(check);
  }
  const groups = createGroupPlay(state, () => publish());
  const publish = () => watchers.forEach((check) => check());

  // ---- my bets and what they do to my chips
  function keep(bet: Bet) {
    const index = state.myBets.findIndex((one) => one.id === bet.id);
    if (index < 0) state.myBets.unshift(bet);
    else state.myBets[index] = bet;
    const added = ledgerFor(bet, ledger, Date.now());
    ledger.push(...added);
    for (const entry of added) state.chips[ME] = (state.chips[ME] ?? 0) + entry.chips;
  }

  function resolveHold(betId: string) {
    const bet = state.myBets.find((one) => one.id === betId);
    if (bet?.status !== 'pending') return;
    const now = Math.max(Date.now(), holdEndsAt(bet));
    for (const leg of bet.legs) {
      const market = world.markets.get(leg.marketId);
      if (market) market.checkedAt = now;
    }
    const decided = decideHold(bet, [...world.markets.values()], now);
    keep(decided);
    if (decided.offer)
      afterPaced(decided.offer.expiresAt - now, () => {
        const waiting = state.myBets.find((one) => one.id === betId);
        if (waiting?.status !== 'oddsChanged') return;
        keep(answerOffer(waiting, false, state.week, Date.now()));
        publish();
      });
    publish();
  }
  /** dates the bet so that the model's hold ends a sample hold from now */
  function hold(bet: Bet): Bet {
    const held = {...bet, placedAt: bet.placedAt - (holdEndsAt(bet) - bet.placedAt - HOLD_MS)};
    afterPaced(HOLD_MS, () => resolveHold(bet.id));
    return held;
  }
  for (const bet of state.myBets)
    if (bet.status === 'pending') afterPaced(holdEndsAt(bet) - state.now, () => resolveHold(bet.id));

  function settle(game: Game) {
    const facts = [{...game, players: boxScore(world, game.id), didNotPlay: []}];
    const at = Date.now();
    for (const bet of state.myBets.slice()) {
      const settled = settleBet(bet, facts, at);
      if (settled === bet) continue;
      keep(settled);
      if (settled.status !== 'open')
        state.feed.unshift(
          ...feedItemsFor(settled, {
            facts,
            bankroll: state.chips[ME] ?? 0,
            weekBets: state.myBets,
            at,
            isClosed: at >= state.week.bettingClosesAt,
          }),
        );
    }
    const before = state.otherBets;
    state.otherBets = before.map((bet) => settleBet(bet, facts, at));
    for (const {memberId} of state.otherBets.filter((bet, index) => bet !== before[index]))
      state.chips[memberId] = chipsAfter(state.otherBets, memberId);
  }

  if (!state.session.isOffline) {
    const tick = () => {
      if (scenario !== 'marketsSuspended') {
        playTick(world, running, random, Date.now()).forEach(settle);
        groups.friendsMove();
        state.cards = followSampleCards(state.cards, world, Date.now());
        publish();
      }
      afterPaced(TICK_MS, tick);
    };
    afterPaced(TICK_MS, tick);
  }

  /** a call takes a moment, and never gets through offline */
  const answer = () =>
    new Promise<void>((resolve, reject) =>
      afterPaced(CALL_MS, () => (state.session.isOffline ? reject(new CallError('offline')) : resolve())),
    );

  let nameChangedAt: number | null = null;
  const me = () => state.members.find((one) => one.id === ME);
  function claim(username: string) {
    const problem = usernameProblem(username);
    if (problem) throw new CallError(problem);
    const taken = state.members.some((one) => one.id !== ME && usernameKey(one.username) === usernameKey(username));
    if (taken) throw new CallError('usernameTaken');
  }

  return {
    isSample: true,
    watchSession: (next) => watch(() => state.session, next),
    watchMembers: (next) => watch(() => state.members, next, true),
    watchWeek: (next) => watch(() => state.week, next, true),
    watchBankrolls: (_, everyone, next) =>
      watch(
        () =>
          everyone
            ? state.members.map((one) => ({memberId: one.id, chips: state.chips[one.id] ?? 0}))
            : [{memberId: ME, chips: state.chips[ME] ?? 0}],
        next,
        true,
      ),
    watchBoard: (league, next) =>
      watch(() => {
        const games = [...world.games.values()].filter((game) => game.league === league);
        const markets = [...world.markets.values()].filter(
          (market) =>
            market.phase === 'pregame' &&
            market.kind !== 'playerProp' &&
            games.some((game) => game.id === market.gameId),
        );
        return {league: LEAGUES.find((one) => one === league)!, games, markets};
      }, next),
    watchGames: (ids, next) => watch(() => ids.flatMap((id) => world.games.get(id) ?? []), next),
    watchProps: (gameId, next) =>
      watch(() => [...world.markets.values()].filter((market) => market.gameId === gameId && !!market.prop), next),
    watchLive: (gameId, next) =>
      watch(() => {
        const game = world.games.get(gameId);
        if (game?.state !== 'live') return null;
        const markets = [...world.markets.values()].filter(
          (market) => market.gameId === gameId && market.phase === 'live',
        );
        return {gameId, game, markets, players: world.players[gameId] ?? {}};
      }, next),
    watchMyBets: (next) => watch(() => [...state.myBets].sort((a, b) => b.placedAt - a.placedAt), next, true),
    watchOtherBets: (_, next) =>
      watch(
        () =>
          state.otherBets.flatMap((bet) => publicCopy(bet, state.week, [...world.games.values()], Date.now()) ?? []),
        next,
        true,
      ),
    watchGroupParlays: (_, next) => watch(() => state.groupParlays, next, true),
    watchSeason: (seasonId, next) =>
      watch(
        () => {
          const {standings, bracket, plate} = state.finishedSeasons[seasonId] ?? state;
          const {headToHead, plateHolderId} = state;
          return {seasonId, standings, bracket, plate, headToHead, plateHolderId};
        },
        next,
        true,
      ),
    watchHistory: (memberId, next) =>
      watch(() => (sampleHold.histories ?? state.histories)[memberId] ?? null, next, false, true),
    watchFeed: (next) => watch(() => [...state.feed].sort((a, b) => b.at - a.at), next),
    watchCards: (next) => watch(() => state.cards.cards.slice(-2).reverse(), next),
    watchMyCardPicks: (_, next) => watch(() => state.cards.sides[ME] ?? {}, next),
    watchCardTable: (next) =>
      watch(() => (state.cards.cards.length ? sampleCardTable(state.cards, state.week) : null), next, true),
    watchClock: () => () => {},
    watchPushKey: (next) => watch(() => (parameters.get('push') === 'notYet' ? null : 'sample'), next),
    watching: () => () => {},
    joinRail: (gameId, next) =>
      joinSampleRail(gameId, next, {members: state.members, gameOf: () => world.games.get(gameId)}),
    openGame: async () => {},

    async placeBet(input) {
      await answer();
      const now = Date.now();
      const followedId = input.tailedBetId ?? input.fadedBetId;
      const followed = state.otherBets.find((bet) => bet.id === followedId);
      const decision = decideBet(input, {
        memberId: ME,
        week: state.week,
        now,
        markets: [...world.markets.values()],
        games: [...world.games.values()],
        weekBets: state.myBets,
        bankroll: state.chips[ME] ?? 0,
        followed: followed && {bet: followed, games: [...world.games.values()]},
        groupParlay: state.groupParlays.find(({id}) => id === input.groupParlayId),
      });
      if (!decision.ok) {
        const fresh = freshNumbers(input, [...world.markets.values()]);
        throw new CallError(decision.code, {legs: decision.code === 'oddsChanged' ? fresh : []});
      }
      const before = state.myBets.find((bet) => bet.id === decision.bet.id);
      if (before) return structuredClone(before);
      const bet = decision.bet.status === 'pending' ? hold(decision.bet) : decision.bet;
      keep(bet);
      publish();
      return structuredClone(bet);
    },
    async answerOddsChange(betId, accept) {
      await answer();
      const bet = state.myBets.find((one) => one.id === betId);
      if (!bet) throw new CallError('unknown');
      const answered = answerOffer(bet, accept, state.week, Date.now());
      keep(answered.status === 'pending' && bet.status !== 'pending' ? hold(answered) : answered);
      publish();
      return structuredClone(state.myBets.find((one) => one.id === betId)!);
    },
    async signIn() {
      await answer();
      state.members = state.members.filter((one) => one.id !== ME);
      state.session = {...state.session, state: 'choosingUsername', memberId: ME};
      publish();
    },
    async createProfile(username) {
      await answer();
      claim(username);
      const member: Member = {
        id: ME,
        username,
        // the sample has no photos to use
        photoUrl: '',
        tier: 'bronze',
        joinedAt: Date.now(),
      };
      state.members = [...state.members.filter((one) => one.id !== ME), member];
      // someone new: no bets yet, and the whole weekly bankroll
      state.myBets = [];
      delete state.histories[ME];
      ledger.length = 0;
      state.cards = buildCards('fresh', {...state, now: Date.now()});
      state.chips[ME] = WEEKLY_BANKROLL;
      state.session = {...state.session, state: 'ready', memberId: ME};
      publish();
      return structuredClone(member);
    },
    async changeUsername(username) {
      await answer();
      claim(username);
      const member = me();
      if (!member) throw new CallError('notAMember');
      if (nameChangedAt) throw new CallError('usernameChangedRecently', {retryAt: nameChangedAt + NAME_CHANGE_MS});
      nameChangedAt = Date.now();
      member.username = username;
      publish();
      return structuredClone(member);
    },
    async react(feedItemId, reaction) {
      await answer();
      const item = state.feed.find((one) => one.id === feedItemId);
      if (!item) return;
      for (const [kind, ids] of Object.entries(item.reactions))
        item.reactions[kind as keyof typeof item.reactions] = ids.filter((id) => id !== ME);
      if (reaction) item.reactions[reaction] = [...(item.reactions[reaction] ?? []), ME];
      publish();
    },
    async addToGroupParlay(pick) {
      await answer();
      return structuredClone(groups.add(ME, pick));
    },
    async takeBackGroupPick(id) {
      await answer();
      return structuredClone(groups.takeBack(id));
    },
    async lockGroupParlay(id) {
      await answer();
      return structuredClone(groups.lock(ME, id));
    },
    async pickCardSide(cardId, gameId, side) {
      await answer();
      const game = state.cards.cards.find(({id}) => id === cardId)?.games.find((one) => one.gameId === gameId);
      if (!game || !isPickOpen(game, world.games.get(gameId)!, Date.now())) throw new CallError('pickLocked');
      (state.cards.sides[ME] ??= {})[gameId] = side;
      publish();
    },
    savePushDevice: answer,
    removePushDevice: answer,
    sendTestPush: answer,
    async shareBet(betId) {
      await answer();
      const bet = state.myBets.find((one) => one.id === betId);
      if (!bet) throw new CallError('unknown');
      bet.isShared = true;
      const item = sharedBetItem(bet, Date.now());
      if (item) state.feed.unshift(item);
      publish();
    },
  };
}
