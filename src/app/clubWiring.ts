/* Feeds the club store from a ClubSource: which watches run when, and the copy kept for the next launch. The only code
   that writes `club`. */
import {hasDataBackend, loadDataBackend} from '../kit/backend/data.ts';
import {LEAGUES} from '../model/types.ts';
import type {Bet, Game} from '../model/types.ts';
import type {ClubState} from './clubState.ts';
import type {ClubSource, Stop} from './clubSource.ts';
import {keepCopy, restoreCopy, forgetCopy} from './lastSeenCopy.svelte.ts';
import {refCounted} from './refCounted.ts';

const OPEN_STATUSES: Bet['status'][] = ['pending', 'oddsChanged', 'open'];

async function loadSource(): Promise<ClubSource> {
  if (hasDataBackend())
    return (await import('./firebaseSource.ts')).createFirebaseSource(await loadDataBackend());
  return (await import('./sample/sampleSource.ts')).createSampleSource(new URLSearchParams(location.search));
}

export function startClub(club: ClubState, onSource: (source: ClubSource) => void) {
  let source: ClubSource;
  let stops: Stop[] = [];
  let weekStops: Stop[] = [];
  let gameStops: Stop[] = [];

  const heard = () => {
    club.updatedAt = Date.now();
    club.isStale = false;
  };
  const storeGames = (games: Game[]) => {
    for (const game of games) club.games[game.id] = game;
  };

  // asked for by screens before the source is ready: the watches start then
  const propWatches = refCounted((gameId) => source.watchProps(gameId, (markets) => (club.props[gameId] = markets)));
  const liveWatches = refCounted((gameId) =>
    source.watchLive(gameId, (live) => {
      if (!live) return void delete club.liveMarkets[gameId];
      club.liveMarkets[gameId] = live.markets;
      // the live score and clock are newer than the board's
      storeGames([{...club.games[gameId], ...live.game, id: gameId}]);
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
        club.bankrolls = Object.fromEntries(bankrolls.map((one) => [one.memberId, one.chips]));
        club.chips = club.bankrolls[club.memberId ?? ''] ?? null;
      }),
      source.watchOtherBets(weekId, (bets) => (club.otherBets = bets)),
      source.watchSeason(seasonId, (season) => {
        club.standings = season.standings;
        club.bracket = season.bracket;
        club.rivalries = season.rivalries;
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
      ...(all.length ? [source.watchGames(all, storeGames)] : []),
      // no presence: the server already reads games with live bets
      ...open.map((gameId) => liveWatches.hold(gameId)),
    ];
    previous.forEach((stop) => stop());
  }

  let watchingClub = false;
  function watchClub() {
    if (watchingClub) return;
    watchingClub = true;
    let weekKey = '';
    stops = [
      source.watchMembers((members) => {
        club.members = members;
        heard();
      }),
      source.watchWeek((week) => {
        club.week = week;
        if (!week) {
          club.standings = club.bracket = club.rivalries = club.otherBets = [];
          return;
        }
        const everyone = week.status !== 'open';
        const key = week.id + everyone;
        if (key !== weekKey) watchWeek(week.id, week.seasonId, everyone);
        weekKey = key;
      }),
      ...LEAGUES.map((league) =>
        source.watchBoard(league, (board) => {
          club.boards[league] = board;
          // a live copy is newer than the board
          storeGames(board.games.filter((game) => !club.liveMarkets[game.id]));
        }),
      ),
      source.watchMyBets((bets) => {
        club.myBets = bets;
        followBetGames(bets);
      }),
      source.watchFeed((feed) => (club.feed = feed)),
    ];
  }

  function stopWatchingClub() {
    watchingClub = false;
    watchedBetGames = '';
    [...stops, ...weekStops, ...gameStops].forEach((stop) => stop());
    stops = weekStops = gameStops = [];
  }

  const started = loadSource().then(
    (loaded) => {
      source = loaded;
      onSource(loaded);
      club.isSample = loaded.isSample;
      if (!loaded.isSample) restoreCopy(club);
      loaded.watchSession((session) => {
        const wasMember = club.memberId;
        if (session.state === 'loading') return void (club.isOffline = session.isOffline);
        // another person's copy is never shown
        if (wasMember && session.memberId !== wasMember) {
          stopWatchingClub();
          forgetCopy(club);
        }
        club.isOffline = session.isOffline;
        club.status = session.state;
        club.memberId = session.memberId;
        if (session.state === 'ready') watchClub();
        else stopWatchingClub();
      });
      if (!loaded.isSample) keepCopy(club);
    },
    (error: unknown) => {
      // the lazy chunk or the SDK failed to load: show the last copy, try again when the connection returns
      console.warn('The club could not load', error);
      club.isOffline = true;
      restoreCopy(club);
      addEventListener('online', () => location.reload(), {once: true});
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
    showLive: (gameId: string) => holding(() => [liveWatches.hold(gameId), presence.hold(gameId)]),
  };
}
