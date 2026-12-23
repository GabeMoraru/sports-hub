/* Firebase behind HubSource: Firestore, the Realtime Database and callable functions (docs/architecture.md), all
   through the kit's DataBackend. Reads are whatever the server wrote; lists may arrive as arrays or keyed records. */
import {afterPaced} from '../kit/pace.svelte.ts';
import {signInWithGoogle} from './account.ts';
import {errorCode, reportUnlessConnectionError} from '../kit/errors.ts';
import {SERVER_TIME, type DataBackend, type DataUser} from '../kit/backend/backend.ts';
import {isChangeOf, wholeMarket, withChanges, type BoardChanges} from '../model/board.ts';
import type {GroupParlay} from '../model/groupParlay.ts';
import type {CardPicks, CardTable, DailyCard} from '../model/dailyCard.ts';
import type {MemberHistory} from '../model/honours.ts';
import type {PlateRow} from '../model/plate.ts';
import {railFrom} from '../model/rail.ts';
import {headToHeadOf} from '../model/season.ts';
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
import type {Board, CallCode, HubSource, PriceChange, PublicBet, Session, Stop} from './hubSource.ts';

/** how long a cache-only answer may be "still connecting" before it is called offline */
const OFFLINE_AFTER_MS = 4000;
const FEED_LIMIT = 50;
/** no answer after this is no answer: the server's own work takes a few seconds, and the SDK would wait 70 */
const CALL_TIMEOUT_MS = 15_000;
/** how long a broken watch waits before it starts again: twice as long each time, up to the most */
const RETRY = {first: 1000, most: 60_000};

/** What the Functions SDK says when no answer came back. A dropped fetch is `internal` (it cannot tell one from a server that
    broke, and neither can we), one cut short is `cancelled`, one it stopped waiting for is `deadline-exceeded`. */
const NO_ANSWER = ['internal', 'cancelled', 'deadline-exceeded', 'unavailable'];

const listOf = <Value>(stored: unknown): Value[] =>
  Array.isArray(stored) ? (stored as Value[]) : Object.values((stored ?? {}) as Record<string, Value>);
const fieldsOf = (stored: unknown) => (stored ?? {}) as Record<string, unknown>;
const withId = <Value>({id, data}: {id: string; data: unknown}) => ({...fieldsOf(data), id}) as Value;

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
  return new CallError(NO_ANSWER.includes(code) ? 'offline' : 'unknown', {cause: error});
}

export function createFirebaseSource(backend: DataBackend): HubSource {
  let user: DataUser | null = null;

  const failed = (what: string) => (error: unknown) =>
    reportUnlessConnectionError('Watching ' + what + ' failed', error);
  /** Firebase ends a watch for good on an error (a refusal, a token that ran out, code that did not load). This starts it
      again, later each time, as long as someone is signed in. `onfail`: also told of each error. */
  function lasting(
    what: string,
    start: (heard: () => void, fail: (error: unknown) => void) => Stop,
    onfail?: (error: unknown) => void,
  ): Stop {
    let stopWatch: Stop = () => {};
    let cancelRetry: Stop = () => {};
    let failures = 0;
    const begin = () => {
      stopWatch = start(
        () => (failures = 0),
        (error) => {
          if (!failures) failed(what)(error);
          onfail?.(error);
          cancelRetry();
          cancelRetry = afterPaced(Math.min(RETRY.most, RETRY.first * 2 ** failures++), () => user && begin());
        },
      );
    };
    begin();
    return () => {
      cancelRetry();
      stopWatch();
    };
  }
  const document = <Value>(
    path: string,
    next: (value: Value | null, isSaved: boolean) => void,
    onfail?: (error: unknown) => void,
  ) =>
    lasting(
      path,
      (heard, fail) =>
        backend.watchDocument(
          path,
          (data, fromCache) => {
            // only the server's word ends a run of failures: the saved copy comes before every refusal
            if (!fromCache) heard();
            next(data as Value | null, fromCache);
          },
          fail,
        ),
      onfail,
    );
  const documents = <Value>(
    path: string,
    query: Parameters<DataBackend['watchQuery']>[1],
    next: (values: Value[], isSaved: boolean) => void,
  ) =>
    lasting(path, (heard, fail) =>
      backend.watchQuery(
        path,
        query,
        (found, fromCache) => {
          if (!fromCache) heard();
          next(
            found.map((one) => withId<Value>(one)),
            fromCache,
          );
        },
        fail,
      ),
    );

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
      stopMember = document('members/' + signedIn.uid, (data, isSaved) => {
        cancelGrace();
        if (isSaved) {
          cancelGrace = afterPaced(OFFLINE_AFTER_MS, offline);
        } else say({isOffline: false});
        if (data) return say({state: 'ready', memberId: signedIn.uid});
        // a cache without the document says nothing: only the server's "not there" is a new person
        if (!isSaved) say({state: 'choosingUsername', memberId: signedIn.uid});
      });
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
    let cancelTimeout: Stop = () => {};
    const timeout = new Promise<never>((_, reject) => {
      cancelTimeout = afterPaced(CALL_TIMEOUT_MS, () => reject(new CallError('offline')));
    });
    try {
      return await Promise.race([backend.call(name, input), timeout]);
    } catch (error) {
      throw error instanceof CallError ? error : callErrorFrom(error);
    } finally {
      cancelTimeout();
    }
  };

  return {
    isSample: false,
    watchSession,
    watchMembers: (next) => documents<Member>('members', {}, next),
    watchWeek: (next) =>
      documents<Week>('weeks', {orderBy: ['opensAt', 'desc'], limit: 1}, ([week], isSaved) => {
        // nothing saved is not "no season yet"
        if (week || !isSaved) next(week ?? null);
      }),
    watchBankrolls(weekId, everyone, next) {
      const path = `weeks/${weekId}/bankrolls`;
      if (everyone)
        return documents<{id: string; chips: number}>(path, {}, (found) =>
          next(found.map(({id, chips}) => ({memberId: id, chips: Number(chips)}))),
        );
      const memberId = user?.uid ?? '';
      return document<{chips: number}>(`${path}/${memberId}`, (stored) =>
        next(stored ? [{memberId, chips: stored.chips}] : []),
      );
    },
    watchBoard(league, next) {
      let stopGames: Stop = () => {};
      let stopChanges: Stop | null = null;
      let changes: BoardChanges | null = null;
      let board: Board | null = null;
      let markets: Market[] = [];
      type Stored = {games?: unknown; gameIds?: string[]; markets?: unknown; checkedAt?: number; writtenAt?: number};
      // the scores and prices since the document was written: after it, so that they never hold up the first ones
      const watchChanges = () =>
        lasting('the changes of ' + league, (heard, fail) =>
          backend.watchValue(
            'boardChanges/' + league,
            (value) => {
              heard();
              changes = value as BoardChanges | null;
              // of a newer document that is still on its way: what is shown stays until it is here
              if (board && isChangeOf(board, changes)) next(withChanges(board, changes));
            },
            fail,
          ),
        );
      const stop = document<Stored>('boards/' + league, (stored, isSaved) => {
        // nothing saved is not an empty board
        if (!stored && isSaved) return;
        const checkedAt = Number(stored?.checkedAt) || undefined;
        stopGames();
        stopGames = () => {};
        markets = listOf<Market>(stored?.markets);
        const games = listOf<Game>(stored?.games);
        stopChanges ??= watchChanges();
        board = {league, games, markets, checkedAt, writtenAt: stored?.writtenAt};
        if (games.length || !stored) return next(withChanges(board, changes), isSaved);
        const ids = stored.gameIds ?? [...new Set(markets.map((market) => market.gameId))];
        if (!ids.length) return next({league, games: [], markets, checkedAt}, isSaved);
        stopGames = watchGames(ids, (found) => next({league, games: found, markets, checkedAt}, isSaved));
      });
      return () => {
        stop();
        stopChanges?.();
        stopGames();
      };
    },
    watchGames,
    watchProps: (gameId, next) =>
      document<{markets?: unknown}>('props/' + gameId, (stored) => next(listOf<Market>(stored?.markets))),
    watchLive: (gameId, next) =>
      lasting('live/' + gameId, (heard, fail) =>
        backend.watchValue(
          'live/' + gameId,
          (value) => {
            heard();
            if (!value) return next(null);
            const stored = fieldsOf(value);
            const game = (stored.game ?? {...stored, id: gameId, markets: undefined}) as Game;
            next({
              gameId,
              game: {...game, homeScore: game.homeScore ?? null, awayScore: game.awayScore ?? null},
              markets: listOf<Market>(stored.markets).map(wholeMarket),
              players: playersFrom(stored.players),
              checkedAt: Number(stored.checkedAt) || undefined,
            });
          },
          fail,
        ),
      ),
    watchClock: (next) =>
      lasting('the clock', (heard, fail) => backend.watchClock((offset) => (heard(), next(offset)), fail)),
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
    // a server that does not have them yet refuses
    watchGroupParlays: (weekId, next) =>
      document<{parlays?: unknown}>(
        'groupParlays/' + weekId,
        (stored) => next(listOf<GroupParlay>(stored?.parlays)),
        () => next([]),
      ),
    watchSeason: (seasonId, next) =>
      document<Record<string, unknown>>('seasons/' + seasonId, (stored) =>
        next({
          seasonId,
          standings: listOf<Standing>(stored?.standings),
          bracket: listOf<PlayoffMatch>(stored?.bracket),
          headToHead: headToHeadOf(user?.uid ?? '', listOf<HeadToHead>(stored?.headToHead)),
          plate: listOf<PlateRow>(stored?.plate),
          plateHolderId: typeof stored?.plateHolderId === 'string' ? stored.plateHolderId : null,
        }),
      ),
    // a server that does not keep histories yet refuses: the phone's own bets still say something
    watchHistory: (memberId, next) => document<MemberHistory>('history/' + memberId, next, () => next(null)),
    watchFeed: (next) => documents<FeedItem>('feed', {orderBy: ['at', 'desc'], limit: FEED_LIMIT}, next),
    watchCards: (next) => documents<DailyCard>('cards', {orderBy: ['postedAt', 'desc'], limit: 2}, next),
    watchMyCardPicks: (weekId, next) =>
      document<CardPicks>(`weeks/${weekId}/cardPicks/${user?.uid ?? ''}`, (stored) => next(stored?.sides ?? {})),
    watchCardTable: (next) =>
      documents<CardTable>('cardTables', {orderBy: ['opensAt', 'desc'], limit: 1}, ([table], isSaved) => {
        // nothing saved is not "no card yet"
        if (table || !isSaved) next(table ?? null);
      }),
    watchPushKey: (next) =>
      document<{publicKey?: unknown}>(
        'config/push',
        (stored, isSaved) => {
          // nothing saved is not "the server sends none"
          if (stored || !isSaved) next(typeof stored?.publicKey === 'string' ? stored.publicKey : null);
        },
        // a server without notifications refuses
        () => next(null),
      ),
    watching: (gameId) => (user ? backend.setWhileConnected(`watching/${gameId}/${user.uid}`) : () => {}),
    joinRail(gameId, next) {
      if (!user) throw new Error('Only a member can be at the rail');
      const path = `rail/${gameId}/${user.uid}`;
      const goAway = backend.setWhileConnected(path, {at: SERVER_TIME});
      const stopLooking = lasting('the rail of ' + gameId, (heard, fail) =>
        backend.watchValue('rail/' + gameId, (stored) => (heard(), next(railFrom(stored))), fail),
      );
      return {
        throwSlip: (reaction) => backend.setValue(path, {at: SERVER_TIME, reaction}),
        leave() {
          stopLooking();
          goAway();
        },
      };
    },
    openGame: async (gameId) => void (await call('openGame', {gameId})),
    placeBet: async (input) => (await call('placeBet', input)) as Bet,
    answerOddsChange: async (betId, accept) => (await call('answerOddsChange', {betId, accept})) as Bet,
    signIn: signInWithGoogle,
    createProfile: async (username, usePhoto) => (await call('createProfile', {username, usePhoto})) as Member,
    changeUsername: async (username) => (await call('changeUsername', {username})) as Member,
    react: async (feedItemId, reaction) => void (await call('react', {feedItemId, reaction})),
    shareBet: async (betId) => void (await call('shareBet', {betId})),
    addToGroupParlay: async (pick) => (await call('addToGroupParlay', pick)) as GroupParlay | null,
    takeBackGroupPick: async (groupParlayId) =>
      (await call('takeBackGroupPick', {groupParlayId})) as GroupParlay | null,
    lockGroupParlay: async (groupParlayId) => (await call('lockGroupParlay', {groupParlayId})) as GroupParlay | null,
    pickCardSide: async (cardId, gameId, side) => void (await call('pickCardSide', {cardId, gameId, side})),
    savePushDevice: async (device) => void (await call('savePushDevice', device)),
    removePushDevice: async (deviceId) => void (await call('removePushDevice', {deviceId})),
    sendTestPush: async (deviceId) => void (await call('sendTestPush', {deviceId})),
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
