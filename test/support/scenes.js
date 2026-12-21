// The app's moments to test from (app-owned: list your screens and sheets here). Each scene is built in the page from
// the app's own modules (window.T) and real state, then shown. Waits that the app makes on its own are held still
// (T.pace.scale), so what a tap changes is the tap's own doing. Used by taps.js, motion.js and mobile.js: a new
// screen, sheet or state worth tapping through gets a scene, or the crawlers never see it.

/** Runs in the page: builds and shows scene `name`. Returns a short description. */
export function showScene(name) {
  const {
    pace,
    navigator,
    openSettings,
    sheets,
    clearSlip,
    toggleSelection,
    chooseLeague,
    hub,
    firstRun,
    firstRunSaved,
  } = T;
  // app waits about 30 minutes long: nothing happens by itself while a scene is open
  pace.scale = 500;
  sheets.open.length = 0;
  clearSlip();
  chooseLeague('nfl');
  // the sample season is already someone's: the welcome scenes step back from it
  hub.status = 'ready';
  firstRun.stage = null;
  firstRunSaved.value.hasBeenMember = name === 'signedOut';
  /** puts the pregame spread of each of the first `count` upcoming games on the slip */
  const pick = (count) => {
    const upcoming = hub.boards.nfl.games.filter((game) => game.state === 'scheduled').map((game) => game.id);
    const markets = hub.boards.nfl.markets.filter(
      (market) => market.kind === 'spread' && market.status === 'open' && upcoming.includes(market.gameId),
    );
    for (const market of markets.slice(0, count)) toggleSelection(market.id, 'home');
  };
  const home = {screen: 'home'};
  loadSample(null);
  /** puts another sample scenario's season (T.buildState) on screen; null: back to the one the page opened with */
  function loadSample(scenario) {
    window.openedWith ??= {...hub};
    let shown = window.openedWith;
    if (scenario) {
      const state = T.buildState(scenario, 1, Date.now());
      const isClosed = state.week.status !== 'open';
      const {members, week, chips, myBets, standings, bracket, headToHead} = state;
      const games = [...state.world.games.values()];
      const otherBets = state.otherBets.flatMap((bet) => T.publicCopy(bet, week, games, Date.now()) ?? []);
      const mine = chips[hub.memberId];
      const bankrolls = isClosed ? chips : {[hub.memberId]: mine};
      shown = {members, week, chips: mine, bankrolls, myBets, otherBets, standings, bracket, headToHead};
    }
    for (const key of [
      'members',
      'week',
      'chips',
      'bankrolls',
      'myBets',
      'otherBets',
      'standings',
      'bracket',
      'headToHead',
    ])
      hub[key] = shown[key];
    T.standingsView.tab = 'week';
  }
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
    case 'slipAccepted':
      navigator.resetTo(home, {screen: 'slip'});
      pick(1);
      T.setStake(50);
      T.slip.tickets = [{key: T.slip.picks[0].key, phase: 'accepted', betId: null, code: null}];
      break;
    case 'slipEmpty':
      navigator.resetTo(home, {screen: 'slip'});
      break;
    case 'picks':
      navigator.resetTo(home, {screen: 'slip'});
      pick(2);
      void T.openPicks();
      break;
    case 'allIn':
      navigator.resetTo(home, {screen: 'allIn', betId: hub.myBets.find((bet) => bet.status === 'open').id});
      break;
    case 'standingsSeason':
      T.standingsView.tab = 'season';
      navigator.resetTo(home, {screen: 'standings'});
      break;
    case 'standingsClosed':
    case 'standingsFifty':
      loadSample(name === 'standingsClosed' ? 'bettingClosed' : 'fiftyMembers');
      T.markBankrollsWatched();
      navigator.resetTo(home, {screen: 'standings'});
      break;
    case 'bracketProjected':
      navigator.resetTo(home, {screen: 'standings'}, {screen: 'bracket'});
      break;
    case 'bracket':
    case 'bracketClosed':
      loadSample(name === 'bracket' ? 'playoffs' : 'playoffsClosed');
      navigator.resetTo(home, {screen: 'standings'}, {screen: 'bracket'});
      break;
    case 'champion':
      loadSample('championship');
      T.markCrownWatched();
      navigator.resetTo(home, {screen: 'standings'}, {screen: 'bracket'});
      break;
    case 'settings':
      navigator.resetTo(home, {screen: 'profile'});
      void openSettings();
      break;
    case 'welcome':
    case 'signedOut':
      hub.status = 'signedOut';
      break;
    case 'chooseUsername':
      hub.status = 'choosingUsername';
      break;
    case 'posted':
    case 'practice':
      firstRunSaved.value.hasSeenPractice = false;
      firstRun.username = 'CouchCommish';
      firstRun.stage = name;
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
  'slipAccepted',
  'slipEmpty',
  'picks',
  'allIn',
  'settings',
  'welcome',
  'signedOut',
  'chooseUsername',
  'posted',
  'practice',
  'standingsSeason',
  'standingsClosed',
  'standingsFifty',
  'bracketProjected',
  'bracket',
  'bracketClosed',
  'champion',
];
