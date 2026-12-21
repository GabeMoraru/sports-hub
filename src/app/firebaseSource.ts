/* Firebase behind HubSource: Firestore, the Realtime Database and callable functions (docs/architecture.md), all
   through the kit's DataBackend. Reads are whatever the server wrote; lists may arrive as arrays or keyed records. */
import {afterPaced} from '../kit/pace.svelte.ts';
import {signInWithGoogle} from './account.ts';
import {errorCode, reportUnlessConnectionError} from '../kit/errors.ts';
import type {DataBackend, DataUser} from '../kit/backend/backend.ts';
import type {MemberHistory} from '../model/honours.ts';
import type {
  Bet,
  FeedItem,
  Game,
  HeadToHead,
  Market,
  Member,
  PlayerStats,
  PlayoffMatch,
  Standing,
  Week,
} from '../model/types.ts';
import {CALL_CODES, CallError, MY_BETS_LIMIT} from './hubSource.ts';
import type {CallCode, HubSource, PriceChange, PublicBet, Session, Stop} from './hubSource.ts';

/** how long a cache-only answer may be "still connecting" before it is called offline */
const OFFLINE_AFTER_MS = 4000;
const FEED_LIMIT = 50;

const listOf = <Value>(stored: unknown): Value[] =>
  Array.isArray(stored) ? (stored as Value[]) : Object.values((stored ?? {}) as Record<string, Value>);
const fieldsOf = (stored: unknown) => (stored ?? {}) as Record<string, unknown>;
const withId = <Value>({id, data}: {id: string; data: unknown}) => ({...fieldsOf(data), id}) as Value;

/** the Realtime Database drops nulls and may key a list: a live market comes back whole */
const wholeMarket = (market: Market): Market => ({
  ...market,
  selections: listOf<Market['selections'][number]>(market.selections).map((one) => ({...one, line: one.line ?? null})),
  prop: market.prop ?? null,
});

/** numeric keys may come back as a list with holes in it */
const playersFrom = (stored: unknown) =>
  Object.fromEntries(Object.entries(fieldsOf(stored)).filter(([, stats]) => !!stats)) as Record<string, PlayerStats>;

export function callErrorFrom(error: unknown): CallError {
  const {message, details} = fieldsOf(error);
  const said = [fieldsOf(details).code, message].find((value): value is CallCode =>
    (CALL_CODES as readonly unknown[]).includes(value),
  );
  const {legs, retryAt} = fieldsOf(details);
  if (said)
    return new CallError(said, {
      cause: error,
      legs: listOf<PriceChange>(legs),
      retryAt: typeof retryAt === 'number' ? retryAt : null,
    });
  const code = errorCode(error).replace('functions/', '');
  return new CallError(code === 'unavailable' || code === 'deadline-exceeded' ? 'offline' : 'unknown', {cause: error});
}

export function createFirebaseSource(backend: DataBackend): HubSource {
  let user: DataUser | null = null;

  const failed = (what: string) => (error: unknown) =>
    reportUnlessConnectionError('Watching ' + what + ' failed', error);
  const document = <Value>(path: string, next: (value: Value | null) => void) =>
    backend.watchDocument(path, (data) => next(data as Value | null), failed(path));
  const documents = <Value>(
    path: string,
    query: Parameters<DataBackend['watchQuery']>[1],
    next: (values: Value[]) => void,
  ) => backend.watchQuery(path, query, (found) => next(found.map((one) => withId<Value>(one))), failed(path));

  function watchSession(next: (session: Session) => void): Stop {
    let session: Session = {state: 'loading', memberId: null, isOffline: !navigator.onLine};
    let stopMember: Stop = () => {};
    let cancelGrace: Stop = () => {};
    const say = (change: Partial<Session>) => next((session = {...session, ...change}));
    say({});
    const online = () => say({isOffline: false});
    const offline = () => say({isOffline: true});
    addEventListener('online', online);
    addEventListener('offline', offline);
    const stopUser = backend.onUserChanged((signedIn) => {
      stopMember();
      cancelGrace();
      user = signedIn;
      if (!signedIn) return say({state: 'signedOut', memberId: null});
      stopMember = backend.watchDocument(
        'members/' + signedIn.uid,
        (data, fromCache) => {
          cancelGrace();
          if (fromCache) {
            cancelGrace = afterPaced(OFFLINE_AFTER_MS, offline);
          } else say({isOffline: false});
          if (data) return say({state: 'ready', memberId: signedIn.uid});
          // a cache without the document says nothing: only the server's "not there" is a new person
          if (!fromCache) say({state: 'choosingUsername', memberId: signedIn.uid});
        },
        failed('my profile'),
      );
    });
    return () => {
      stopUser();
      stopMember();
      cancelGrace();
      removeEventListener('online', online);
      removeEventListener('offline', offline);
    };
  }

  const call = async (name: string, input: object): Promise<unknown> => {
    try {
      return await backend.call(name, input);
    } catch (error) {
      throw callErrorFrom(error);
    }
  };

  return {
    isSample: false,
    watchSession,
    watchMembers: (next) => documents<Member>('members', {}, next),
    watchWeek: (next) =>
      documents<Week>('weeks', {orderBy: ['opensAt', 'desc'], limit: 1}, (weeks) => next(weeks[0] ?? null)),
    watchBankrolls(weekId, everyone, next) {
      const path = `weeks/${weekId}/bankrolls`;
      if (everyone)
        return backend.watchQuery(
          path,
          {},
          (found) => next(found.map((one) => ({memberId: one.id, chips: Number(fieldsOf(one.data).chips)}))),
          failed(path),
        );
      const memberId = user?.uid ?? '';
      return document<{chips: number}>(`${path}/${memberId}`, (stored) =>
        next(stored ? [{memberId, chips: stored.chips}] : []),
      );
    },
    watchBoard(league, next) {
      let stopGames: Stop = () => {};
      let markets: Market[] = [];
      const stop = document<{games?: unknown; gameIds?: string[]; markets?: unknown}>('boards/' + league, (stored) => {
        stopGames();
        stopGames = () => {};
        markets = listOf<Market>(stored?.markets);
        const games = listOf<Game>(stored?.games);
        if (games.length || !stored) return next({league, games, markets});
        const ids = stored.gameIds ?? [...new Set(markets.map((market) => market.gameId))];
        if (!ids.length) return next({league, games: [], markets});
        stopGames = watchGames(ids, (found) => next({league, games: found, markets}));
      });
      return () => {
        stop();
        stopGames();
      };
    },
    watchGames,
    watchProps: (gameId, next) =>
      document<{markets?: unknown}>('props/' + gameId, (stored) => next(listOf<Market>(stored?.markets))),
    watchLive: (gameId, next) =>
      backend.watchValue(
        'live/' + gameId,
        (value) => {
          if (!value) return next(null);
          const stored = fieldsOf(value);
          const game = (stored.game ?? {...stored, id: gameId, markets: undefined}) as Game;
          next({
            gameId,
            game: {...game, homeScore: game.homeScore ?? null, awayScore: game.awayScore ?? null},
            markets: listOf<Market>(stored.markets).map(wholeMarket),
            players: playersFrom(stored.players),
          });
        },
        failed('live/' + gameId),
      ),
    watchMyBets: (next) =>
      documents<Bet>(
        'bets',
        {where: [['memberId', '==', user?.uid ?? '']], orderBy: ['placedAt', 'desc'], limit: MY_BETS_LIMIT},
        next,
      ),
    watchOtherBets: (weekId, next) =>
      documents<PublicBet>('publicBets', {where: [['weekId', '==', weekId]]}, (bets) =>
        next(
          bets
            .filter((bet) => bet.memberId !== user?.uid)
            .map((bet) => ({...bet, stake: bet.stake ?? null, payout: bet.payout ?? null})),
        ),
      ),
    watchSeason: (seasonId, next) =>
      document<Record<string, unknown>>('seasons/' + seasonId, (stored) =>
        next({
          seasonId,
          standings: listOf<Standing>(stored?.standings),
          bracket: listOf<PlayoffMatch>(stored?.bracket),
          headToHead: listOf<HeadToHead>(stored?.headToHead),
        }),
      ),
    watchHistory(memberId, next) {
      const path = 'history/' + memberId;
      return backend.watchDocument(
        path,
        (data) => next(data as MemberHistory | null),
        (error) => {
          // a server that does not keep histories yet: the phone's own bets still say something
          failed(path)(error);
          next(null);
        },
      );
    },
    watchFeed: (next) => documents<FeedItem>('feed', {orderBy: ['at', 'desc'], limit: FEED_LIMIT}, next),
    watching: (gameId) => (user ? backend.setWhileConnected(`watching/${gameId}/${user.uid}`) : () => {}),
    openGame: async (gameId) => void (await call('openGame', {gameId})),
    placeBet: async (input) => (await call('placeBet', input)) as Bet,
    answerOddsChange: async (betId, accept) => (await call('answerOddsChange', {betId, accept})) as Bet,
    signIn: signInWithGoogle,
    createProfile: async (username, usePhoto) => (await call('createProfile', {username, usePhoto})) as Member,
    changeUsername: async (username) => (await call('changeUsername', {username})) as Member,
    react: async (feedItemId, reaction) => void (await call('react', {feedItemId, reaction})),
    shareBet: async (betId) => void (await call('shareBet', {betId})),
  };

  function watchGames(gameIds: string[], next: (games: Game[]) => void): Stop {
    const found = new Map<string, Game | null>();
    const stops = gameIds.map((id) =>
      document<Game>('games/' + id, (game) => {
        found.set(id, game && {...game, id});
        if (found.size === gameIds.length) next([...found.values()].filter((one) => one !== null));
      }),
    );
    return () => stops.forEach((stop) => stop());
  }
}
