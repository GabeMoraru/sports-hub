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
  /** open or settled: the screen keeps the tab the scene before left it on */
  const showBetsTab = (index) =>
    requestAnimationFrame(() => document.querySelectorAll('#screen-bets [role=tab]')[index]?.click());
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
    case 'settings':
      navigator.resetTo(home, {screen: 'profile'});
      void openSettings();
      break;
    case 'betsSettled':
      navigator.resetTo(home, {screen: 'bets'});
      showBetsTab(1);
      break;
    case 'betsOffer': {
      // a live bet come back from its hold at another number (the sample's own hold may be over by now)
      const held = hub.myBets.find((bet) => bet.legs[0].phase === 'live' && bet.status !== 'rejected');
      const [leg] = held.legs;
      Object.assign(held, {
        status: 'oddsChanged',
        offeredPrice: -118,
        offer: {legs: [{line: leg.line + 1, price: -118}], expiresAt: Date.now() + 24000},
      });
      navigator.resetTo(home, {screen: 'bets'});
      showBetsTab(0);
      break;
    }
    case 'ticket':
      navigator.resetTo(home, {screen: 'bets'});
      showBetsTab(0);
      void T.openTicket(hub.myBets.find((bet) => bet.status === 'open' && !bet.isShared).id);
      break;
    case 'trophyHeld':
      navigator.resetTo(home, {screen: 'profile'});
      requestAnimationFrame(() => document.querySelector('#screen-profile .place.earned')?.click());
      break;
    case 'username':
      navigator.resetTo(home, {screen: 'profile'});
      void T.openUsername();
      break;
    case 'member':
      // someone with a bet to tail
      navigator.resetTo(home, {
        screen: 'member',
        memberId: hub.otherBets.find((bet) => bet.status === 'open' && bet.isShared).memberId,
      });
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
  'betsSettled',
  'betsOffer',
  'ticket',
  'trophyHeld',
  'username',
  'member',
];
