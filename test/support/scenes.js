// The app's moments to test from (app-owned: list your screens and sheets here). Each scene is built in the page from
// the app's own modules (window.T) and real state, then shown. Waits that the app makes on its own are held still
// (T.pace.scale), so what a tap changes is the tap's own doing. Used by taps.js, motion.js and mobile.js: a new
// screen, sheet or state worth tapping through gets a scene, or the crawlers never see it.

/** Runs in the page: builds and shows scene `name`. Returns a short description. */
export function showScene(name) {
  const {pace, navigator, openSettings, sheets, clearSlip, toggleSelection, chooseLeague, hub} = T;
  // app waits about 30 minutes long: nothing happens by itself while a scene is open
  pace.scale = 500;
  sheets.open.length = 0;
  clearSlip();
  chooseLeague('nfl');
  /** puts the pregame spread of each of the first `count` upcoming games on the slip */
  const pick = (count) => {
    const upcoming = hub.boards.nfl.games.filter((game) => game.state === 'scheduled').map((game) => game.id);
    const markets = hub.boards.nfl.markets.filter(
      (market) => market.kind === 'spread' && market.status === 'open' && upcoming.includes(market.gameId),
    );
    for (const market of markets.slice(0, count)) toggleSelection(market.id, 'home');
  };
  const home = {screen: 'home'};
  // Home and Results in other weeks: the store as it was loaded, with these fields changed
  globalThis.loadedHub ??= JSON.stringify(
    Object.fromEntries(['week', 'chips', 'bankrolls', 'standings', 'bracket', 'myBets'].map((key) => [key, hub[key]])),
  );
  const loaded = JSON.parse(globalThis.loadedHub);
  const showHome = (changes) => (Object.assign(hub, changes), navigator.resetTo(home));
  Object.assign(hub, loaded);
  /** my settled bets as if they had just come in, never seen before */
  const justSettled = () =>
    loaded.myBets
      .filter((bet) => bet.settledAt)
      .map((bet) => ({...bet, id: `${bet.id}-${Math.random()}`, settledAt: Date.now()}));
  switch (name) {
    case 'home':
      navigator.resetTo(home);
      break;
    case 'odds':
    case 'bets':
    case 'standings':
    case 'profile':
      navigator.resetTo(home, {screen: name});
      break;
    case 'oddsPicked':
      navigator.resetTo(home, {screen: 'odds'});
      pick(2);
      break;
    case 'game':
      navigator.resetTo(home, {screen: 'odds'}, {screen: 'game', gameId: hub.boards.nfl.games[0].id});
      break;
    case 'slip':
      navigator.resetTo(home, {screen: 'slip'});
      pick(1);
      break;
    case 'homeFirstWeek':
      showHome({
        week: {...loaded.week, number: 1},
        chips: 1000,
        myBets: [],
        standings: loaded.standings.map((one) => ({...one, wins: 0, losses: 0, ties: 0, previousRank: null})),
      });
      break;
    case 'homeResultsWaiting':
      showHome({myBets: [...justSettled(), ...loaded.myBets.filter((bet) => !bet.settledAt)]});
      break;
    case 'homeBroke':
      showHome({chips: 0, myBets: loaded.myBets.filter((bet) => bet.status === 'lost')});
      break;
    case 'homeClosed':
      showHome({
        week: {...loaded.week, status: 'bettingClosed', bettingClosesAt: Date.now() - 60_000},
        bankrolls: Object.fromEntries(
          loaded.standings.map((one, index) => [
            one.memberId,
            one.memberId === hub.memberId ? 420 : 1660 - index * 130,
          ]),
        ),
      });
      break;
    case 'homePlayoffs': {
      const [first, , , , fifth] = loaded.standings.map((one) => one.memberId);
      const match = {round: 1, higherSeedProfit: 210, lowerSeedProfit: 90, winnerId: null};
      showHome({
        week: {...loaded.week, number: 8, stage: 'playoffs'},
        bracket: [
          {...match, id: 'm1', higherSeedId: hub.memberId, lowerSeedId: fifth, winnerId: hub.memberId},
          {...match, id: 'm2', round: 2, higherSeedId: first, lowerSeedId: hub.memberId},
        ],
      });
      break;
    }
    case 'homeBeforeSeason':
      showHome({week: null, chips: null, myBets: []});
      break;
    case 'results':
      hub.myBets = justSettled();
      navigator.resetTo(home, {screen: 'result'});
      break;
    case 'resultWon':
    case 'resultLost':
      navigator.resetTo(home, {
        screen: 'result',
        betId: loaded.myBets.find((bet) => bet.status === (name === 'resultWon' ? 'won' : 'lost')).id,
      });
      break;
    case 'settings':
      navigator.resetTo(home, {screen: 'profile'});
      void openSettings();
      break;
    default:
      throw new Error('unknown scene ' + name);
  }
  return name;
}

/** every scene the crawlers and the fit test visit */
export const SCENES = [
  'home',
  'odds',
  'oddsPicked',
  'bets',
  'standings',
  'profile',
  'game',
  'slip',
  'settings',
  'homeFirstWeek',
  'homeResultsWaiting',
  'homeBroke',
  'homeClosed',
  'homePlayoffs',
  'homeBeforeSeason',
  'results',
  'resultWon',
  'resultLost',
];
