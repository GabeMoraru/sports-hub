/* The real club behind ClubSource: Firestore, the Realtime Database and callable functions (docs/architecture.md), all
   through the kit's DataBackend. Reads are whatever the server wrote; lists may arrive as arrays or keyed records. */
import {pace, afterPaced} from '../kit/pace.svelte.ts';
import {errorCode, reportUnlessConnectionError} from '../kit/errors.ts';
import type {DataBackend, DataUser} from '../kit/backend/backend.ts';
import type {
  Bet,
  FeedItem,
  Game,
  Market,
  Member,
  PlayoffMatch,
  Rivalry,
  Standing,
  Week,
} from '../model/types.ts';
import {CALL_CODES, CallError} from './clubSource.ts';
import type {CallCode, ClubSource, PriceChange, PublicBet, Session, Stop} from './clubSource.ts';

/** how long a cache-only answer may be "still connecting" before it is called offline */
const OFFLINE_AFTER_MS = 4000;
const FEED_LIMIT = 50;
const MY_BETS_LIMIT = 100;

const listOf = <Value>(stored: unknown): Value[] =>
  Array.isArray(stored) ? (stored as Value[]) : Object.values((stored ?? {}) as Record<string, Value>);
const fieldsOf = (stored: unknown) => (stored ?? {}) as Record<string, unknown>;
const withId = <Value>({id, data}: {id: string; data: unknown}) => ({...fieldsOf(data), id}) as Value;

export function callErrorFrom(error: unknown): CallError {
  const {message, details} = fieldsOf(error);
  const said = [fieldsOf(details).code, message].find((value): value is CallCode =>
    (CALL_CODES as readonly unknown[]).includes(value),
  );
  if (said) return new CallError(said, error, listOf<PriceChange>(fieldsOf(details).legs));
  const code = errorCode(error).replace('functions/', '');
  return new CallError(code === 'unavailable' || code === 'deadline-exceeded' ? 'offline' : 'unknown', error);
}

export function createFirebaseSource(backend: DataBackend): ClubSource {
  let user: DataUser | null = null;

  const failed = (what: string) => (error: unknown) => reportUnlessConnectionError('Watching ' + what + ' failed', error);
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
      let asked = false;
      stopMember = backend.watchDocument(
        'members/' + signedIn.uid,
        (data, fromCache) => {
          cancelGrace();
          if (fromCache) {
            if (pace.scale < 100) cancelGrace = afterPaced(OFFLINE_AFTER_MS, offline);
          } else say({isOffline: false});
          if (data)
            return say({state: (data as Member).role === 'waiting' ? 'waiting' : 'ready', memberId: signedIn.uid});
          // a cache without the document says nothing: only the server's "not there" is a new person
          if (fromCache) return;
          say({state: 'waiting', memberId: signedIn.uid});
          if (asked) return;
          asked = true;
          backend
            .createDocument('members/' + signedIn.uid, {
              id: signedIn.uid,
              displayName: signedIn.displayName.split(' ')[0] || 'New member',
              photoUrl: signedIn.photoUrl,
              role: 'waiting',
              tier: 'bronze',
              joinedAt: Date.now(),
            })
            .catch((error: unknown) => reportUnlessConnectionError('Asking to join failed', error));
        },
        failed('my membership'),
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
          next({gameId, game, markets: listOf<Market>(stored.markets)});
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
          rivalries: listOf<Rivalry>(stored?.rivalries),
        }),
      ),
    watchFeed: (next) => documents<FeedItem>('feed', {orderBy: ['at', 'desc'], limit: FEED_LIMIT}, next),
    watching: (gameId) => (user ? backend.setWhileConnected(`watching/${gameId}/${user.uid}`) : () => {}),
    openGame: async (gameId) => void (await call('openGame', {gameId})),
    placeBet: async (input) => (await call('placeBet', input)) as Bet,
    answerOddsChange: async (betId, accept) => (await call('answerOddsChange', {betId, accept})) as Bet,
    approveMember: async (memberId, approve) => void (await call('approveMember', {memberId, approve})),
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
