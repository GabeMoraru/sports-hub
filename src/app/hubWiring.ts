/* Feeds the store from a HubSource: which watches run when, and the copy kept for the next launch. The only code
   that writes `hub`. */
import {hasDataBackend, loadDataBackend} from '../kit/backend/data.ts';
import {afterPaced} from '../kit/pace.svelte.ts';
import type {DailyCard} from '../model/dailyCard.ts';
import {whenBack} from '../kit/platform.ts';
import {LEAGUES} from '../model/types.ts';
import type {Bet, Game} from '../model/types.ts';
import {serverNow, setClockOffset} from './clock.svelte.ts';
import type {HubState} from './hubState.ts';
import type {Board, HubSource, Stop} from './hubSource.ts';
import {keepCopy, restoreCopy, forgetCopy} from './lastSeenCopy.svelte.ts';
import {refCounted} from './refCounted.ts';

const OPEN_STATUSES: Bet['status'][] = ['pending', 'oddsChanged', 'open'];

/** The poller reads a watched game every 10 seconds, and one with only open bets on it once a minute. Live prices not read
    for longer are not on offer. */
const LIVE_PRICES_LAST_MS = 75_000;

async function loadSource(): Promise<HubSource> {
  if (hasDataBackend()) {
    const [{createFirebaseSource}, backend] = await Promise.all([import('./firebaseSource.ts'), loadDataBackend()]);
    return createFirebaseSource(backend);
  }
  return (await import('./sample/sampleSource.ts')).createSampleSource(new URLSearchParams(location.search));
}

/** Safari never fetches a module again once it has failed: only a new page can */
export const loadAgain = () => location.reload();

export function startHub(hub: HubState, onSource: (source: HubSource) => void) {
  let source: HubSource;
  let stops: Stop[] = [];
  let weekStops: Stop[] = [];
  let gameStops: Stop[] = [];

  let hasHeardPrices = false;
  /** Whether the prices shown are the server's or this device's copy, and how old they are: the newest time any of them
      was read, not when they arrived here. */
  const datePrices = ({checkedAt = 0, markets}: Board, isSaved: boolean) => {
    const readAt = Math.max(checkedAt, ...markets.map((market) => market.checkedAt));
    if (readAt) hub.updatedAt = Math.max(hub.updatedAt ?? 0, readAt);
    if (!isSaved) hasHeardPrices = true;
    hub.isStale = !hasHeardPrices;
  };
  const storeGames = (games: Game[]) => {
    for (const game of games) hub.games[game.id] = game;
  };
  /** games/{id} changes only with the state: a board's or a live copy has the newer score and clock */
  const storeGameDocuments = (games: Game[]) =>
    storeGames(
      games.filter(
        (game) =>
          game.state === 'final' ||
          !(hub.liveMarkets[game.id] || hub.boards[game.league]?.games.some((one) => one.id === game.id)),
      ),
    );

  /** live games followed, each with a look at how old its prices are: again when the clock is put right */
  const agesOfLive = new Map<string, {judge: () => void; cancel: Stop}>();
  function followAge(gameId: string, checkedAt: number | undefined) {
    agesOfLive.get(gameId)?.cancel();
    if (!checkedAt) return void (hub.quietLive[gameId] = false);
    const age = {
      cancel: () => {},
      judge() {
        age.cancel();
        const left = checkedAt + LIVE_PRICES_LAST_MS - serverNow();
        hub.quietLive[gameId] = left <= 0;
        if (left > 0) age.cancel = afterPaced(left, () => (hub.quietLive[gameId] = true));
      },
    };
    agesOfLive.set(gameId, age);
    age.judge();
  }
  const judgeLive = () => {
    for (const age of agesOfLive.values()) age.judge();
  };
  // iOS holds timers still while the app is away
  document.addEventListener('visibilitychange', judgeLive);
  const forgetLive = (gameId: string) => {
    agesOfLive.get(gameId)?.cancel();
    agesOfLive.delete(gameId);
    delete hub.quietLive[gameId];
    delete hub.liveMarkets[gameId];
    delete hub.livePlayers[gameId];
    if (hub.games[gameId]) delete hub.games[gameId].situation;
  };

  // asked for by screens before the source is ready: the watches start then
  const propWatches = refCounted((gameId) => source.watchProps(gameId, (markets) => (hub.props[gameId] = markets)));
  const liveWatches = refCounted((gameId) => {
    const stop = source.watchLive(gameId, (live) => {
      if (!live) return forgetLive(gameId);
      followAge(gameId, live.checkedAt);
      hub.liveMarkets[gameId] = live.markets;
      hub.livePlayers[gameId] = live.players;
      // left from the last time anyone watched: the board has read the game since
      const board = Object.values(hub.boards).find((one) => one?.games.some((game) => game.id === gameId));
      if (hub.quietLive[gameId] && (board?.checkedAt ?? 0) > (live.checkedAt ?? 0)) return;
      // the live score and clock are newer than the board's; a situation that is over must not outlive the play
      storeGames([{...hub.games[gameId], ...live.game, situation: live.game.situation, id: gameId}]);
    });
    return () => {
      stop();
      // nobody is listening: old live prices must not stay on screen
      forgetLive(gameId);
    };
  });
  const historyWatches = refCounted((memberId) =>
    source.watchHistory(memberId, (history) => (hub.history[memberId] = history)),
  );
  const cardTableWatch = refCounted(() => source.watchCardTable((table) => (hub.cardTable = table)));
  const seasonWatches = refCounted((seasonId) =>
    source.watchSeason(seasonId, ({standings, bracket, plate}) => {
      hub.finishedSeasons[seasonId] = {standings, bracket, plate};
    }),
  );
  /** tells the server a live board is on screen, only while the app is in front */
  const presence = refCounted((gameId) => {
    let release: Stop = () => {};
    const follow = () => {
      release();
      release = document.hidden ? () => {} : source.watching(gameId);
    };
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      document.removeEventListener('visibilitychange', follow);
      release();
    };
  });

  function watchWeek(weekId: string, seasonId: string, everyone: boolean) {
    weekStops.forEach((stop) => stop());
    weekStops = [
      source.watchBankrolls(weekId, everyone, (bankrolls) => {
        hub.bankrolls = Object.fromEntries(bankrolls.map((one) => [one.memberId, one.chips]));
        hub.chips = hub.bankrolls[hub.memberId ?? ''] ?? null;
      }),
      source.watchOtherBets(weekId, (bets) => (hub.otherBets = bets)),
      source.watchGroupParlays(weekId, (parlays) => (hub.groupParlays = parlays)),
      source.watchSeason(seasonId, (season) => {
        hub.standings = season.standings;
        hub.bracket = season.bracket;
        hub.headToHead = season.headToHead;
        hub.plate = season.plate;
        hub.plateHolderId = season.plateHolderId;
      }),
    ];
  }

  let watchedBetGames = '';
  /** games of my bets that today's boards may not hold, and live prices for the ones still running */
  function followBetGames(bets: Bet[]) {
    const all = [...new Set(bets.flatMap((bet) => bet.legs.map((leg) => leg.gameId)))].sort();
    const open = [
      ...new Set(
        bets.filter((bet) => OPEN_STATUSES.includes(bet.status)).flatMap((bet) => bet.legs.map((leg) => leg.gameId)),
      ),
    ].sort();
    const key = all.join() + '|' + open.join();
    if (key === watchedBetGames) return;
    watchedBetGames = key;
    const previous = gameStops;
    gameStops = [
      ...(all.length ? [source.watchGames(all, storeGameDocuments)] : []),
      // no presence: the server already reads games with live bets
      ...open.map((gameId) => liveWatches.hold(gameId)),
    ];
    previous.forEach((stop) => stop());
  }

  let stopCardPicks: Stop = () => {};
  let cardWeekId = '';
  function followCards(cards: DailyCard[]) {
    hub.cards = cards;
    const weekId = cards[0]?.weekId ?? '';
    if (weekId === cardWeekId) return;
    cardWeekId = weekId;
    stopCardPicks();
    hub.cardPicks = {};
    stopCardPicks = weekId ? source.watchMyCardPicks(weekId, (sides) => (hub.cardPicks = sides)) : () => {};
  }

  let watchingHub = false;
  let stopClock: Stop | null = null;
  function watchHub() {
    if (watchingHub) return;
    watchingHub = true;
    let weekKey = '';
    stops = [
      source.watchMembers((members) => (hub.members = members)),
      source.watchWeek((week) => {
        hub.week = week;
        if (!week) {
          hub.standings = hub.bracket = hub.plate = hub.headToHead = hub.otherBets = hub.groupParlays = [];
          return;
        }
        const everyone = week.status !== 'open';
        const key = week.id + everyone;
        if (key !== weekKey) watchWeek(week.id, week.seasonId, everyone);
        weekKey = key;
      }),
      ...LEAGUES.map((league) =>
        source.watchBoard(league, (board, isSaved = false) => {
          hub.boards[league] = board;
          datePrices(board, isSaved);
          // its code loads after the first prices, so it never holds them up
          stopClock ??= source.watchClock((offset) => {
            setClockOffset(offset);
            judgeLive();
          });
          // a live copy is newer than the board, unless it has stopped coming
          storeGames(board.games.filter((game) => !hub.liveMarkets[game.id] || hub.quietLive[game.id]));
        }),
      ),
      source.watchMyBets((bets) => {
        hub.myBets = bets;
        followBetGames(bets);
      }),
      source.watchFeed((feed) => (hub.feed = feed)),
      source.watchCards(followCards),
    ];
  }

  function stopWatchingHub() {
    watchingHub = hasHeardPrices = false;
    stopClock?.();
    stopClock = null;
    watchedBetGames = cardWeekId = '';
    stopCardPicks();
    stopCardPicks = () => {};
    [...stops, ...weekStops, ...gameStops].forEach((stop) => stop());
    stops = weekStops = gameStops = [];
  }

  // before Firebase's code is even here: a member's launch opens on what they saw last
  if (hasDataBackend()) restoreCopy(hub);
  const started = loadSource().then(
    (loaded) => {
      source = loaded;
      onSource(loaded);
      hub.isSample = loaded.isSample;
      loaded.watchSession((session) => {
        const wasMember = hub.memberId;
        if (session.state === 'loading') return void (hub.isOffline = session.isOffline);
        // another person's copy is never shown
        if (wasMember && session.memberId !== wasMember) {
          stopWatchingHub();
          forgetCopy(hub);
        }
        hub.isOffline = session.isOffline;
        hub.status = session.state;
        hub.memberId = session.memberId;
        if (session.state === 'ready') watchHub();
        else stopWatchingHub();
      });
      if (!loaded.isSample) keepCopy(hub);
    },
    (error: unknown) => {
      // the lazy chunk or the SDK failed to load: the last copy stays up until it can be tried again
      console.warn('The data could not load', error);
      hub.isOffline = hub.hasLoadFailed = true;
      whenBack(loadAgain);
      throw error;
    },
  );
  // reported above; callers that await it see the rejection themselves
  started.catch(() => {});

  /** holds watches once the source is ready; the release works before then too */
  const holding = (take: () => Stop[]) => {
    let releases: Stop[] | null = null;
    let released = false;
    started.then(
      () => {
        if (!released) releases = take();
      },
      () => {},
    );
    return () => {
      released = true;
      releases?.forEach((release) => release());
    };
  };

  return {
    started,
    showGame(gameId: string) {
      // props older than ten minutes are refreshed by the server; a failure leaves the copy that is there
      started
        .then(() => source.openGame(gameId))
        .catch((error: unknown) => console.warn('Could not refresh ' + gameId, error));
      return holding(() => [propWatches.hold(gameId), liveWatches.hold(gameId), presence.hold(gameId)]);
    },
    showCardTable: () => holding(() => [cardTableWatch.hold('newest')]),
    showHistory: (memberId: string) => holding(() => [historyWatches.hold(memberId)]),
    showSeason: (seasonId: string) => holding(() => [seasonWatches.hold(seasonId)]),
    showLive: (gameId: string) => holding(() => [liveWatches.hold(gameId), presence.hold(gameId)]),
  };
}
