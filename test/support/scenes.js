// The app's moments to test from (app-owned: list your screens and sheets here). Each scene is built in the page from
// the app's own modules (window.T) and real state, then shown. Waits that the app makes on its own are held still
// (T.pace.scale), so what a tap changes is the tap's own doing. Used by taps.js, motion.js and mobile.js: a new
// screen, sheet or state worth tapping through gets a scene, or the crawlers never see it.

/** an init script: the sample holds still from the first moment. One tick before a scene is up changes its prices (so its
    controls' names) and leaves a flap turning. The rival's draw, which plays on the first Home there is and stays up until
    Home is left, has been watched */
export const HOLD_STILL = `
  globalThis.paceScaleAtLoad = 500;
  if (location.protocol.startsWith('http'))
    localStorage.setItem(
      'sports-hub.watchedReveals.v1',
      JSON.stringify({updatedAt: 0, value: {ids: ['sample-couchcommish|draw sample-w6']}}),
    );
`;

/** Runs in the page: builds and shows scene `name`. Returns a short description. */
export function showScene(name) {
  const {
    pace,
    navigator,
    openSettings,
    sheets,
    clearSlip,
    toggleSelection,
    chooseBoardTab,
    hub,
    firstRun,
    firstRunSaved,
  } = T;
  const browserNavigator = window.navigator;
  // what the scene before changed on the shared board goes back
  window.undoScene?.();
  window.undoScene = null;
  // app waits about 30 minutes long: nothing happens by itself while a scene is open
  pace.scale = 500;
  sheets.open.length = 0;
  clearSlip();
  chooseBoardTab('nfl');
  // nothing has been watched yet: what is told once is there on every copy of a scene
  T.watchedReveals.value.ids = [];
  // the sample's own past seasons, whose brackets nobody kept
  const unknown = {standings: [], bracket: [], plate: []};
  hub.finishedSeasons = {s1: unknown, s2: unknown};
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
  // the welcome scenes of another browser, and the ones of someone who has just joined
  delete browserNavigator.userAgent;
  firstRun.way = T.wayIn();
  firstRunSaved.value.hasSeenHomeScreenGuide = false;
  const pretendToBe = (userAgent) => {
    Object.defineProperty(browserNavigator, 'userAgent', {value: userAgent, configurable: true});
    firstRun.way = T.wayIn();
  };
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const joinedNow = (members) => members.map((one) => (one.id === hub.memberId ? {...one, joinedAt: Date.now()} : one));
  /** me and the next few, before anyone has a result */
  const fewMembers = (count) => {
    const members = [
      ...hub.members.filter((one) => one.id === hub.memberId),
      ...hub.members.filter((one) => one.id !== hub.memberId),
    ].slice(0, count);
    const ids = members.map((one) => one.id);
    return {
      members,
      week: {...loaded.week, number: 1},
      chips: 1000,
      myBets: [],
      standings: loaded.standings
        .filter((one) => ids.includes(one.memberId))
        .map((one) => ({...one, wins: 0, losses: 0, ties: 0, previousRank: null})),
    };
  };
  // notifications as they are for someone who has never been asked, and never offered in passing
  hub.isOffline = false;
  // today's card as the sample has it, nothing on its way, and yesterday's read
  for (const sides of [T.pendingSides, T.pickProblems]) for (const gameId of Object.keys(sides)) delete sides[gameId];
  loadCards('midSeason');
  T.markCardRead(hub.cards.at(-1).id);
  function loadCards(scenario) {
    const {cards, sides, rows, carried} = T.buildState(scenario, 1, Date.now()).cards;
    hub.cards = cards.slice(-2).reverse();
    hub.cardPicks = sides[hub.memberId] ?? {};
    hub.cardTable = {weekId: hub.week?.id, opensAt: 0, isFinal: false, rows, carried};
  }
  /** the card screen, opened anew */
  const showCard = () => {
    navigator.resetTo({screen: 'home'});
    requestAnimationFrame(() => navigator.resetTo({screen: 'home'}, {screen: 'card'}));
  };
  Object.assign(T.notifications, {
    support: 'ready',
    permission: 'default',
    publicKey: 'sample',
    memberId: null,
    choices: {...T.ALL_PUSH_KINDS},
    step: null,
    problem: '',
    test: 'idle',
    offer: 'over',
    asked: null,
    note: null,
  });
  // the feed's scene leaves Home scrolled down
  document.querySelector('#screen-home .scroller')?.scrollTo(0, 0);
  loadSample(null);
  /** puts another sample scenario's season (T.buildState) on screen; null: back to the one the page opened with */
  function loadSample(scenario) {
    window.openedWith ??= {...hub};
    let shown = window.openedWith;
    if (scenario) {
      const state = T.buildState(scenario, 1, Date.now());
      const isClosed = state.week.status !== 'open';
      const {members, week, chips, myBets, groupParlays, standings, bracket, headToHead, plate, plateHolderId} = state;
      const games = [...state.world.games.values()];
      const otherBets = state.otherBets.flatMap((bet) => T.publicCopy(bet, week, games, Date.now()) ?? []);
      const mine = chips[hub.memberId];
      const bankrolls = isClosed ? chips : {[hub.memberId]: mine};
      shown = {members, week, chips: mine, bankrolls, myBets, otherBets, groupParlays, standings, bracket, headToHead};
      Object.assign(shown, {plate, plateHolderId});
      // these nights are decided by games on a score of their own
      if (scenario.startsWith('monday')) shown.games = Object.fromEntries(games.map((game) => [game.id, game]));
    }
    hub.games = shown.games ?? window.openedWith.games;
    for (const key of [
      'members',
      'week',
      'chips',
      'bankrolls',
      'myBets',
      'otherBets',
      'groupParlays',
      'standings',
      'bracket',
      'headToHead',
      'plate',
      'plateHolderId',
    ])
      hub[key] = shown[key];
    hub.feed = window.openedWith.feed;
    T.standingsView.tab = 'week';
  }
  const SEASON_OVER = [
    ...['homeCrown', 'crowning', 'crowningMine', 'crowningTheirs', 'trophyCrown'],
    ...['homePlateWaiting', 'plateWon', 'plateWonMine', 'plateWonTheirs', 'trophyPlate'],
  ];
  /** the season is over and the next has opened, and nobody has watched its crowning */
  function loadSeasonOver(scenario) {
    loadSample(scenario);
    // a season for each scene, so two in a row are two screens; always the same one, since buttons say its number
    const season = 3 + SEASON_OVER.indexOf(name);
    const seasonId = 's' + season;
    const {finishedSeasons, histories} = T.buildState(scenario, 1, Date.now());
    hub.week = {...hub.week, id: 'next-w1', seasonId: `s${season + 1}`};
    hub.finishedSeasons = {s1: unknown, s2: unknown, [seasonId]: finishedSeasons.s3};
    for (const {seasons} of Object.values(histories)) {
      const {s3} = seasons;
      delete seasons.s3;
      seasons[seasonId] = s3;
    }
    hub.history = histories;
    return seasonId;
  }
  function loseMySemifinal() {
    const mine = hub.bracket.find(
      (match) => match.round === 2 && [match.higherSeedId, match.lowerSeedId].includes(hub.memberId),
    );
    const isHigher = mine.higherSeedId === hub.memberId;
    mine.winnerId = isHigher ? mine.lowerSeedId : mine.higherSeedId;
    [mine.higherSeedProfit, mine.lowerSeedProfit] = isHigher ? [85, 385] : [385, 85];
    const final = hub.bracket.at(-1);
    for (const side of ['higherSeedId', 'lowerSeedId']) if (final[side] === hub.memberId) final[side] = mine.winnerId;
    hub.plate = [...hub.plate, {...hub.plate[0], memberId: hub.memberId, place: hub.plate.length + 1}];
  }
  // Home and Results in other weeks: the store as it was loaded, with these fields changed
  globalThis.loadedHub ??= JSON.stringify(
    Object.fromEntries(['week', 'chips', 'bankrolls', 'standings', 'bracket', 'myBets'].map((key) => [key, hub[key]])),
  );
  const loaded = JSON.parse(globalThis.loadedHub);
  const showHome = (changes) => (Object.assign(hub, changes), navigator.resetTo(home));
  Object.assign(hub, loaded);
  // a scene with a season or bets of its own: the sample doesn't write over them, whatever a tap or a tick publishes
  T.sampleHold.histories = null;
  T.sampleHold.isHeld =
    /[gG]roup|Closed|Fifty|[sS]tretch|[tT]urnover|Fortune|Waiting|Late|^home.|^bracket|^clinch|champion|[cC]rown|[pP]late|^result|^recap|Offer|Held|OtherSide|^card|CardIn/.test(
      name,
    );
  T.sampleHold.isHistoryHeld = /[cC]rown|[pP]late/.test(name);
  /** my settled bets as if they had just come in, never seen before */
  const justSettled = () =>
    loaded.myBets
      .filter((bet) => bet.settledAt)
      .map((bet) => ({...bet, id: `${bet.id}-${Math.random()}`, settledAt: Date.now()}));
  /** a settled bet of mine on games of its own, each leg [kind, side, line, price, away score, home score, result] */
  const settledBet = (id, legs, stake, more = {}) => {
    const sample = Object.values(hub.games).filter((game) => !game.id.startsWith('final-'));
    const status = legs.some((leg) => leg[6] === 'lost') ? 'lost' : 'won';
    const made = legs.map(([marketKind, side, line, price, awayScore, homeScore, result = 'won'], index) => {
      const finals = Object.keys(hub.games).length - sample.length;
      const game = {...sample[index], id: `final-${finals}`, state: 'final', clockLabel: 'Final', awayScore, homeScore};
      hub.games[game.id] = game;
      const label = T.selectionLabel({kind: marketKind, side, line, prop: null}, game);
      const {id: gameId, league, startsAt: gameStartsAt} = game;
      const marketId = `${gameId}:${marketKind}`;
      const gameLabel = T.gameLabel(game);
      return {
        ...{gameId, league, marketId, marketKind, phase: 'pregame', side, line, price, prop: null, label, gameLabel},
        ...{gameStartsAt, result},
      };
    });
    const payout = T.payoutOf(
      stake,
      legs.map((leg) => leg[3]),
      more.boostPercent ?? 0,
    );
    const seenOrNot = {settledAt: Date.now(), id: `${id}-${Math.random()}`};
    return {
      ...loaded.myBets.find((bet) => bet.status === 'won'),
      boostPercent: 0,
      ...more,
      ...seenOrNot,
      legs: made,
      stake,
      payout,
      status,
    };
  };
  const COVERS = [
    ['spread', 'home', -2.5, -110, 17, 27],
    ['total', 'over', 46.5, -105, 24, 31],
    ['moneyline', 'away', null, 136, 27, 24],
    ['spread', 'home', 1.5, -110, 20, 19],
  ];
  /** my live bet, just placed (the sample's own hold may be over by now) */
  const heldBet = () => {
    const held = hub.myBets.find((bet) => bet.legs[0].phase === 'live' && bet.status !== 'rejected');
    return Object.assign(held, {status: 'pending', placedAt: Date.now(), offeredPrice: null, offer: null});
  };
  /** the same, come back from its hold at another number */
  const offeredBet = () => {
    const held = heldBet();
    const [leg] = held.legs;
    return Object.assign(held, {
      status: 'oddsChanged',
      offeredPrice: -118,
      offer: {legs: [{line: leg.line + 1, price: -118}], expiresAt: Date.now() + 24000},
    });
  };
  /** open or settled: the screen keeps the tab the scene before left it on */
  const showBetsTab = (index) =>
    requestAnimationFrame(() => document.querySelectorAll('#screen-bets [role=tab]')[index]?.click());
  /** a trophy, as soon as the case is there: my history comes a moment after the screen */
  const showTrophy = (index) => (showFreshProfile(), requestAnimationFrame(() => pickUp(index)));
  /** by way of Home: a Profile left open by the scene before keeps what it was holding */
  const showFreshProfile = () => {
    navigator.resetTo(home);
    requestAnimationFrame(() => navigator.resetTo(home, {screen: 'profile'}));
  };
  const pickUp = (index, triesLeft = 60) =>
    requestAnimationFrame(() => {
      const trophy = [...document.querySelectorAll('#screen-profile .place.earned')].at(index);
      if (trophy) trophy.click();
      else if (triesLeft) pickUp(index, triesLeft - 1);
    });
  /** two photos as Google serves them (one that never comes), and everyone else with none */
  const withPhotos = () => {
    const portrait =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path fill="#8aa" d="M0 0h8v8H0z"/><path fill="#532" d="M2 2h4v3H2zM1 6h6v2H1z"/></svg>';
    const photos = {ParlayPenguin: 'data:image/svg+xml,' + encodeURIComponent(portrait), zed: 'data:image/png,none'};
    hub.members = hub.members.map((one) => ({...one, photoUrl: photos[one.username] ?? ''}));
  };
  /** the picks sheet with its way to a group parlay unfolded */
  const unfoldGroup = (triesLeft = 60) =>
    requestAnimationFrame(() => {
      const row = document.querySelector('#useInGroup');
      if (row) row.click();
      else if (triesLeft) unfoldGroup(triesLeft - 1);
    });
  switch (name) {
    // every weight a story of the feed can have, from its head
    case 'homeFeed': {
      const idOf = (username) => hub.members.find((one) => one.username === username).id;
      const news = (kind, username, text, betId = null) => ({
        ...{id: `${kind}-${username}`, kind, memberId: idOf(username), betId, text, at: Date.now() - 60_000},
        reactions: {},
      });
      hub.feed = [
        news('allIn', 'over_enjoyer', 'went all in on Packers +3 at -110 and lost', 'gone'),
        news('bust', 'over_enjoyer', 'is out of chips for the week', 'gone'),
        news('memberJoined', 'HalftimeHero', 'joined Sports Hub'),
        news('memberJoined', 'NanaTakesUnder', 'joined Sports Hub'),
        ...hub.feed,
      ];
      withPhotos();
      // its row comes a moment later, and would move the feed after it was scrolled to
      hub.groupParlays = [];
      navigator.resetTo(home);
      const showFeed = (triesLeft = 60) =>
        requestAnimationFrame(() => {
          const first = document.querySelector('#screen-home .item');
          if (!first) return triesLeft && showFeed(triesLeft - 1);
          first.scrollIntoView({block: 'start'});
        });
      showFeed();
      break;
    }
    case 'home':
      navigator.resetTo(home);
      break;
    case 'odds':
    case 'bets':
    case 'standings':
    case 'profile':
      navigator.resetTo(home, {screen: name});
      break;
    case 'oddsFeatured':
      chooseBoardTab('featured');
      navigator.resetTo(home, {screen: 'odds'});
      break;
    case 'oddsPicked':
      navigator.resetTo(home, {screen: 'odds'});
      pick(2);
      break;
    case 'game':
      navigator.resetTo(home, {screen: 'odds'}, {screen: 'game', gameId: hub.boards.nfl.games[0].id});
      break;
    // today's card: nothing picked, with games under way, and yesterday's: waiting on Home, being read, read
    case 'card':
      loadCards('cardFresh');
      showCard();
      break;
    case 'cardUnderWay':
      showCard();
      break;
    case 'homeCardIn':
    case 'cardReading':
    case 'cardRead': {
      loadCards('cardClean');
      T.lastRead.value = {cardId: ''};
      if (name === 'homeCardIn') {
        // Home opened anew: one that was open already would go by a clock from before this card ended
        navigator.resetTo(home, {screen: 'odds'});
        requestAnimationFrame(() => navigator.resetTo(home));
      } else showCard();
      if (name === 'cardRead') {
        const skip = (triesLeft = 60) => {
          const button = document.querySelector('#skipReading');
          if (button) button.click();
          else if (triesLeft) requestAnimationFrame(() => skip(triesLeft - 1));
        };
        requestAnimationFrame(() => requestAnimationFrame(() => skip()));
      }
      break;
    }
    // more names on a side than fit
    case 'cardFifty':
      loadSample('fiftyMembers');
      loadCards('fiftyMembers');
      showCard();
      break;
    case 'cardNone':
      hub.cards = [];
      showCard();
      break;
    case 'gameBaseball':
      navigator.resetTo(home, {screen: 'odds'}, {screen: 'game', gameId: 'mlb-tor-sea'});
      break;
    // a game to come (props), and one that is over (closing lines, settled bets)
    case 'gameProps':
      navigator.resetTo(home, {screen: 'odds'}, {screen: 'game', gameId: 'nfl-dal-phi'});
      break;
    case 'gameFinal':
      navigator.resetTo(home, {screen: 'odds'}, {screen: 'game', gameId: 'nfl-gb-det'});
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
    // the slip at its fullest, and each thing that can stand in its way
    case 'slipBoost':
    case 'slipOddsChanged':
      navigator.resetTo(home, {screen: 'slip'});
      pick(1);
      T.setStake(50);
      if (name === 'slipBoost') T.setBoost(true);
      else T.slip.picks[0].seenPrice = 150;
      break;
    case 'slipLineClosed': {
      navigator.resetTo(home, {screen: 'slip'});
      const marketId = 'nfl-gb-det:spread';
      const [{side, line, price}] = T.marketById(marketId).selections;
      T.slip.picks = [
        {key: `${marketId}:${side}`, marketId, side, seenLine: line, seenPrice: price, stake: null, offered: null},
      ];
      T.setStake(50);
      break;
    }
    case 'slipHeld':
    case 'slipOffer': {
      const bet = name === 'slipHeld' ? heldBet() : offeredBet();
      navigator.resetTo(home, {screen: 'slip'});
      pick(1);
      T.setStake(bet.stake);
      const phase = name === 'slipHeld' ? 'pending' : 'oddsChanged';
      T.slip.tickets = [{key: T.slip.picks[0].key, phase, betId: bet.id, code: null}];
      break;
    }
    // six legs: the slip at its longest
    // and the same once it is taken, its legs printed below it
    case 'slipParlay':
    case 'slipParlayPlaced': {
      navigator.resetTo(home, {screen: 'slip'});
      const isUpcoming = ({gameId}) => hub.games[gameId]?.state === 'scheduled';
      Object.values(hub.boards)
        .flatMap((board) => board.markets.filter((market) => market.kind === 'spread' && market.status === 'open'))
        .filter(isUpcoming)
        .slice(0, 6)
        .forEach((market) => toggleSelection(market.id, 'home'));
      T.slip.mode = 'parlay';
      T.setStake(100);
      if (name === 'slipParlayPlaced') {
        const {picks, totalStake: stake} = T.slipView();
        const [leg] = hub.myBets.find((bet) => bet.status === 'open').legs;
        const legs = picks.map((pick) => ({...leg, ...pick, marketKind: 'spread', result: 'pending'}));
        const payout = T.payoutOf(stake, picks.map(({price}) => price)); // prettier-ignore
        const made = {id: 'placed-parlay', stake, payout, legs, status: 'open', isPractice: false, isAllIn: false};
        hub.myBets = [{...hub.myBets[0], ...made}, ...hub.myBets];
        T.slip.tickets = [{key: 'parlay', phase: 'accepted', betId: made.id, code: null}];
      }
      break;
    }
    // a group parlay: somebody else's, with a pick of mine to add and without; mine; locked, bet, at its longest, and gone
    case 'groupAdd':
    case 'group':
    case 'groupMine':
    case 'groupLocked':
    case 'groupPlaced':
    case 'groupFull':
    case 'groupGone': {
      const scenarios = {groupMine: 'Mine', groupLocked: 'Locked', groupPlaced: 'Placed', groupFull: 'Locked'};
      if (scenarios[name]) loadSample('groupParlay' + scenarios[name]);
      if (name === 'groupAdd') toggleSelection('ncaab-duke-unc:spread', 'home');
      const [parlay] = hub.groupParlays;
      if (name === 'groupFull') {
        const [first, second] = parlay.legs;
        const more = hub.members.slice(-2).map(({id: memberId}, index) => ({
          ...(index ? first : second),
          ...{memberId, gameId: `more-${index}`, pickedAt: index, label: 'Nikola Varga-Montgomery 13+ Rebounds'},
        }));
        hub.groupParlays = [{...parlay, legs: [...parlay.legs, ...more]}];
      }
      navigator.resetTo(home, {screen: 'groupParlay', groupParlayId: name === 'groupGone' ? 'gone' : parlay.id});
      break;
    }
    // from the slip: one pick that may go on one, and the locked one as a bet
    case 'picksGroup':
      navigator.resetTo(home, {screen: 'slip'});
      toggleSelection('ncaab-duke-unc:spread', 'home');
      void T.openPicks();
      unfoldGroup();
      break;
    case 'slipGroup':
      loadSample('groupParlayLocked');
      // a prop's price comes only once its game is held, which the group parlay's own screen does
      hub.groupParlays = hub.groupParlays.map((one) => ({...one, legs: one.legs.filter(({prop}) => !prop)}));
      navigator.resetTo(home, {screen: 'slip'});
      T.slip.picks = [];
      T.takeGroupParlay(hub.groupParlays[0]);
      T.setStake(50);
      break;
    // two picks from one game: at one price on the game screen, on the slip and in its picks, and two that can't share a ticket
    case 'gameSameGame':
    case 'slipSameGame':
    case 'picksSameGame':
    case 'slipSameGameTied':
    case 'picksSameGameTied': {
      if (name === 'gameSameGame') navigator.resetTo(home, {screen: 'odds'}, {screen: 'game', gameId: 'nfl-dal-phi'});
      else navigator.resetTo(home, {screen: 'slip'});
      toggleSelection('nfl-dal-phi:spread', 'home');
      if (name.endsWith('Tied')) toggleSelection('nfl-dal-phi:moneyline', 'home');
      else toggleSelection('nfl-dal-phi:total', 'over');
      T.setStake(100);
      if (name.startsWith('picks')) void T.openPicks();
      if (name === 'picksSameGame') unfoldGroup();
      break;
    }
    // a heavy favorite on a fresh week: the slip says how little of it counts
    case 'slipFavorite': {
      navigator.resetTo(home, {screen: 'slip'});
      hub.myBets = hub.myBets.filter((bet) => bet.weekId !== hub.week.id);
      pick(1);
      const [chosen] = T.slip.picks;
      const favorite = T.marketById(chosen.marketId).selections.find((one) => one.side === chosen.side);
      const usual = favorite.price;
      window.undoScene = () => (favorite.price = usual);
      chosen.seenPrice = favorite.price = -500;
      T.setStake(100);
      break;
    }
    // against a bet I hold: said, with a way out, before there is a stake
    case 'slipOtherSide': {
      navigator.resetTo(home, {screen: 'slip'});
      pick(1);
      const [{marketId}] = T.slip.picks;
      const open = hub.myBets.find((bet) => bet.status === 'open' && !bet.isPractice);
      const {gameId} = T.marketById(marketId);
      const leg = {...open.legs[0], gameId, marketId, marketKind: 'spread', side: 'away', prop: null};
      hub.myBets = [{...open, id: 'other-side', weekId: hub.week.id, legs: [leg]}, ...hub.myBets];
      break;
    }
    // a live line: its own smaller limit shows before it is hit
    case 'slipLive':
      navigator.resetTo(home, {screen: 'slip'});
      toggleSelection('nba-bos-ny:moneyline:live', 'home');
      break;
    case 'terms':
      navigator.resetTo(home, {screen: 'odds'});
      void T.openTerms();
      break;
    case 'slipEmpty':
      navigator.resetTo(home, {screen: 'slip'});
      break;
    case 'picks':
      navigator.resetTo(home, {screen: 'slip'});
      pick(2);
      void T.openPicks();
      break;
    // shared, so it takes a reason
    case 'picksShared':
      navigator.resetTo(home, {screen: 'slip'});
      pick(1);
      T.setShared(true);
      T.setPickReason('didTheMath');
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
    case 'stretch':
    case 'stretchFifty':
    case 'stretchDuel':
    case 'stretchReplay':
    case 'stretchFinish': {
      loadSample({stretchFifty: 'mondayNightFifty', stretchDuel: 'mondayNightPlayoffs'}[name] ?? 'mondayNight');
      if (name === 'stretchReplay') {
        // a week nobody has watched yet, however often the scene is shown
        const weekId = 'week-' + Math.random();
        const moved = (bets) => bets.map((bet) => ({...bet, weekId}));
        Object.assign(hub, {myBets: moved(hub.myBets), otherBets: moved(hub.otherBets)});
        hub.week = {...hub.week, id: weekId};
      } else T.markReplayWatched();
      if (name === 'stretchFinish') {
        // every game over, every bet settled; its chips have been thrown before
        const facts = Object.values(hub.games).map((game) => ({
          ...game,
          state: game.state === 'live' ? 'final' : game.state,
          players: null,
        }));
        const bankrolls = {...hub.bankrolls};
        const settled = (bets) =>
          bets.map((bet) => {
            if (bet.status !== 'open') return bet;
            const graded = T.settleBet(bet, facts, Date.now());
            // a player's number is not in these facts: called off
            const after = graded.status === 'open' ? {...bet, status: 'push'} : graded;
            bankrolls[bet.memberId] += {won: after.payout, push: bet.stake}[after.status] ?? 0;
            return after;
          });
        hub.games = Object.fromEntries(facts.map((game) => [game.id, game]));
        hub.myBets = settled(hub.myBets);
        hub.otherBets = settled(hub.otherBets);
        hub.bankrolls = bankrolls;
        hub.chips = bankrolls[hub.memberId];
        T.unseenResults().forEach((bet) => T.markSeen(bet.id));
        T.markFinishWatched();
      }
      navigator.resetTo(home, {screen: 'stretch'});
      break;
    }
    case 'homeStretch':
      loadSample('mondayNight');
      T.markTurnoverWatched();
      navigator.resetTo(home);
      break;
    // betting has just closed: waiting on Home, then face down on the table (pace holds it) and as it ends. Without WebGL
    // the still version of all of it
    case 'homeTurnover':
      loadSample('turnover');
      navigator.resetTo(home);
      break;
    case 'turnover':
    case 'turnoverEnd':
    case 'turnoverStill':
    case 'turnoverFifty': {
      loadSample(name === 'turnoverFifty' ? 'mondayNightFifty' : 'turnover');
      navigator.resetTo(home, {screen: 'turnover'});
      if (name !== 'turnoverEnd') break;
      const skipOnceLaid = () => {
        if (document.querySelector('#leaveTurnover')) return;
        if (document.querySelector('#screen-turnover canvas[data-ready]'))
          document.querySelector('#skipTurnover')?.click();
        requestAnimationFrame(skipOnceLaid);
      };
      requestAnimationFrame(skipOnceLaid);
      break;
    }
    case 'bracketProjected':
      navigator.resetTo(home, {screen: 'standings'}, {screen: 'bracket'});
      break;
    case 'bracket':
    case 'bracketClosed':
      loadSample(name === 'bracket' ? 'playoffs' : 'playoffsClosed');
      // the show of my round has been watched: until then nothing but its skeleton is here
      T.markClinchWatched(T.beatWaiting());
      T.markBankrollsWatched();
      navigator.resetTo(home, {screen: 'standings'}, {screen: 'bracket'});
      break;
    case 'champion':
      loadSample('championship');
      T.markCrownWatched(hub.week.seasonId);
      navigator.resetTo(home, {screen: 'standings'}, {screen: 'bracket'});
      break;
    // the next season has opened. Unwatched, the crowning waits; pace holds it at its first moment, the cup in the dark
    case 'homeCrown':
    case 'crowning':
    case 'crowningMine':
    case 'crowningTheirs':
    case 'trophyCrown': {
      const seasonId = loadSeasonOver(name === 'crowningTheirs' ? 'seasonOverLost' : 'seasonOver');
      if (name !== 'homeCrown' && name !== 'crowning') T.markCrownWatched(seasonId);
      if (name === 'homeCrown') navigator.resetTo(home);
      else if (name === 'trophyCrown') showFreshProfile();
      else navigator.resetTo(home, {screen: 'crowning', seasonId});
      break;
    }
    // out of the bracket, playing for the Plate: before a week of it is final, ahead, behind, as it stands, and with too
    // few members for one
    case 'homePlateStart':
    case 'homePlateLeading':
    case 'homePlateBehind':
    case 'homePlateClosed':
    case 'homePlateNone':
    case 'plate':
    case 'plateClosed':
    case 'standingsPlate': {
      const by = {
        ...{homePlateStart: 'plateStart', homePlateBehind: 'plateBehind', homePlateNone: 'threePlayoffs'},
        ...{homePlateClosed: 'plateClosed', plateClosed: 'plateClosed'},
      };
      loadSample(by[name] ?? 'plateLeading');
      T.markBankrollsWatched();
      T.recapOffered.value = {weekId: hub.week.id};
      // no game of mine is on: then the places lead
      hub.myBets = hub.myBets.filter((bet) => bet.settledAt);
      if (name === 'homePlateNone') hub.feed = [];
      if (name.startsWith('home')) navigator.resetTo(home);
      else if (name === 'standingsPlate') navigator.resetTo(home, {screen: 'standings'});
      else navigator.resetTo(home, {screen: 'standings'}, {screen: 'plate'});
      break;
    }
    // it is won: waiting on Home, the plate still ringing on the counter (pace holds it), and both ways it ends
    case 'homePlateWaiting':
    case 'plateWon':
    case 'plateWonMine':
    case 'plateWonTheirs':
    case 'trophyPlate': {
      const seasonId = loadSeasonOver(name === 'plateWonTheirs' ? 'plateLost' : 'plateWon');
      T.markCrownWatched(seasonId);
      if (/Mine|Theirs|trophy/.test(name)) T.markPlateWatched(seasonId);
      if (name === 'homePlateWaiting') navigator.resetTo(home);
      else if (name === 'trophyPlate') showFreshProfile();
      else navigator.resetTo(home, {screen: 'plateWon', seasonId});
      break;
    }
    case 'bracketCrown':
      loadSample('championship');
      navigator.resetTo(home, {screen: 'standings'}, {screen: 'bracket'});
      break;
    // what the playoffs have just done to me, told once: a place, a round won, a round lost
    case 'homeQualified':
    case 'homeWentThrough':
    case 'homeWentOut': {
      loadSample('playoffs');
      hub.bracket = T.playoffs(
        T.buildState('playoffs', 1, Date.now()),
        {homeQualified: 0, homeWentThrough: 1, homeWentOut: 2}[name],
      );
      if (name === 'homeWentOut') loseMySemifinal();
      navigator.resetTo(home);
      break;
    }
    // its show on the bracket: held before its first flap, with nothing but a way to skip it
    case 'clinch':
    case 'clinchThrough':
      loadSample('playoffs');
      hub.bracket = T.playoffs(T.buildState('playoffs', 1, Date.now()), name === 'clinch' ? 0 : 1);
      navigator.resetTo(home, {screen: 'clinch'});
      break;
    // Tuesday of the playoffs, everything at once: results nobody has seen, a round decided by them and the week's recap.
    // Then with the results seen, and with the recap seen too
    case 'homeTuesday':
    case 'homeTuesdayOut':
    case 'homeTuesdaySeen': {
      loadSample('playoffs');
      const isOut = name === 'homeTuesdayOut';
      if (isOut) {
        hub.bracket = T.playoffs(T.buildState('playoffs', 1, Date.now()), 2);
        loseMySemifinal();
      }
      const week = hub.week.number - 1;
      const history = structuredClone(T.buildState('newWeek', 1, Date.now()).histories[hub.memberId]);
      const {weeks} = history.seasons.sample;
      const lastRound = hub.bracket.findLast(
        ({winnerId, ...match}) => winnerId && [match.higherSeedId, match.lowerSeedId].includes(hub.memberId),
      );
      const isHigher = lastRound.higherSeedId === hub.memberId;
      const [mine, theirs] = isHigher
        ? [lastRound.higherSeedProfit, lastRound.lowerSeedProfit]
        : [lastRound.lowerSeedProfit, lastRound.higherSeedProfit];
      const {recap} = weeks[5];
      Object.assign(recap, {
        profit: mine,
        season: null,
        match: {
          opponentId: isHigher ? lastRound.lowerSeedId : lastRound.higherSeedId,
          isWon: !isOut,
          profit: mine,
          opponentProfit: theirs,
          roundsLeft: 3 - lastRound.round,
        },
      });
      delete recap.tier;
      weeks[week] = {...weeks[5], number: week, recap};
      T.sampleHold.histories = {[hub.memberId]: history};
      hub.history = {...hub.history, [hub.memberId]: history};
      hub.week = {...hub.week, id: 'tuesday-' + Math.random(), opensAt: Date.now() - 3 * 3_600_000};
      hub.chips = 1000;
      hub.myBets = name === 'homeTuesdaySeen' ? [] : justSettled().slice(0, 3);
      T.recapOffered.value = {weekId: ''};
      navigator.resetTo(home);
      break;
    }
    // my rival: the draw before its first name, and once it has locked; last week's verdict before a figure is up, and
    // when it put me ahead, with the draw behind it; and a group of three
    case 'homeRivalDraw':
    case 'homeRivalDrawn':
    case 'homeRivalVerdict':
    case 'homeRivalTurned':
    case 'homeRivalThree': {
      const isVerdict = /Verdict|Turned/.test(name);
      // a week for each scene, so that two in a row are two draws
      const week = {...loaded.week, id: 'sample-w6-' + name};
      if (isVerdict) {
        const {histories} = T.buildState('midSeason', 1, Date.now());
        T.sampleHold.histories = histories;
        hub.history = histories;
        week.opensAt = Date.now() - 3 * 3_600_000;
        const [{memberId}] = histories[hub.memberId].seasons.sample.weeks[5].rivals;
        hub.headToHead = hub.headToHead.map((one) =>
          one.opponentId === memberId ? {...one, wins: 3, losses: 2, ties: 0} : one,
        );
      }
      if (name === 'homeRivalThree') {
        const others = loaded.standings.map((one) => one.memberId).filter((id) => id !== hub.memberId);
        week.pairings = [{memberIds: [hub.memberId, others[2], others[3]]}];
      }
      showHome({week});
      if (/Drawn|Turned/.test(name)) {
        const skip = () => {
          const button = document.querySelector('#skipRival');
          if (button) button.click();
          else requestAnimationFrame(skip);
        };
        requestAnimationFrame(skip);
      }
      break;
    }
    case 'homeFirstWeek':
      showHome({
        week: {...loaded.week, number: 1},
        chips: 1000,
        myBets: [],
        standings: loaded.standings.map((one) => ({...one, wins: 0, losses: 0, ties: 0, previousRank: null})),
      });
      break;
    case 'homeAlone':
    case 'homeThree':
      showHome(fewMembers(name === 'homeAlone' ? 1 : 3));
      break;
    // joined in week 3
    case 'homeJoinedLate':
      showHome({...fewMembers(5), week: {...loaded.week, number: 3}, members: joinedNow(hub.members)});
      break;
    case 'homeResultsWaiting':
      showHome({myBets: [...justSettled(), ...loaded.myBets.filter((bet) => !bet.settledAt)]});
      break;
    // last week's results and this week's, none of them seen yet
    case 'betsResultsWaiting':
    case 'profileResultsWaiting':
      hub.myBets = [
        ...justSettled().filter((bet) => /w[56]$/.test(bet.weekId)),
        ...loaded.myBets.filter((bet) => !bet.settledAt || !/w[56]$/.test(bet.weekId)),
      ];
      navigator.resetTo(home, {screen: name === 'betsResultsWaiting' ? 'bets' : 'profile'});
      break;
    // a game that is over with my result unseen, that bet's own ticket, and what last week did to the season
    case 'gameResultsWaiting':
      hub.myBets = [...justSettled(), ...loaded.myBets.filter((bet) => !bet.settledAt)];
      navigator.resetTo(home, {screen: 'odds'}, {screen: 'game', gameId: 'nfl-gb-det'});
      break;
    case 'ticketResultsWaiting':
      hub.myBets = [...justSettled(), ...loaded.myBets.filter((bet) => !bet.settledAt)];
      navigator.resetTo(home, {screen: 'bets'});
      void T.openTicket(hub.myBets[0].id);
      break;
    case 'seasonResultsWaiting':
      hub.myBets = justSettled();
      T.standingsView.tab = 'season';
      navigator.resetTo(home, {screen: 'standings'});
      break;
    case 'homeBroke':
      showHome({chips: 0, myBets: loaded.myBets.filter((bet) => bet.status === 'lost')});
      break;
    case 'homeClosed':
      loadSample('bettingClosed');
      T.markBankrollsWatched();
      navigator.resetTo(home);
      break;
    // the longest numbers a week can make
    case 'standingsFortune':
    case 'memberFortune': {
      loadSample('bettingClosed');
      T.markBankrollsWatched();
      const {memberId} = loaded.standings[0];
      hub.bankrolls = {...hub.bankrolls, [memberId]: 1000000};
      if (name === 'standingsFortune') navigator.resetTo(home, {screen: 'standings'});
      else navigator.resetTo(home, {screen: 'member', memberId});
      break;
    }
    case 'homePlayoffs': {
      const [first, , , , fifth] = loaded.standings.map((one) => one.memberId);
      const match = {round: 1, higherSeedProfit: 210, lowerSeedProfit: 90, winnerId: null};
      showHome({
        // whoever is in the bracket has a match, and no rival
        week: {...loaded.week, number: 8, stage: 'playoffs', pairings: []},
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
    // one of each size, unseen: a tap ends it, the next one leaves
    case 'resultNod':
    case 'resultPayday':
    case 'resultParlay':
    case 'resultLongshot':
    case 'resultAllIn':
    case 'resultParlayLost':
    case 'resultsMany': {
      const lost = [...COVERS.slice(0, 2), ['spread', 'home', -6.5, -110, 20, 26, 'lost']];
      const bets = {
        resultNod: () => [settledBet('nod', [['moneyline', 'home', null, -180, 17, 27]], 25)],
        resultPayday: () => [settledBet('payday', COVERS.slice(0, 1), 150, {boostPercent: 30})],
        resultParlay: () => [settledBet('parlay', COVERS, 50)],
        resultLongshot: () => [settledBet('longshot', [['moneyline', 'away', null, 650, 27, 24]], 50)],
        resultAllIn: () => [settledBet('allin', [['spread', 'home', -2.5, -110, 24, 27]], 640, {isAllIn: true})],
        resultParlayLost: () => [settledBet('sunk', lost, 40)],
        resultsMany: () =>
          Array.from({length: 28}, (_, index) =>
            index === 9
              ? settledBet('parlay', COVERS, 50)
              : settledBet('one', [COVERS[index % 4], lost[2]].slice(index % 2, (index % 2) + 1), 25 + 5 * index),
          ),
      }[name]();
      hub.myBets = bets;
      hub.chips = 1340 + bets.reduce((sum, bet) => sum + (bet.status === 'won' ? bet.payout : 0), 0);
      // a lone one by its id: the screen starts over when it is asked for another
      navigator.resetTo(home, {screen: 'result', ...(bets.length === 1 && {betId: bets[0].id})});
      break;
    }
    // my win, tailed from someone, that three rode with and one faded
    case 'resultFollowed':
      loadSample('followedWin');
      navigator.resetTo(home, {screen: 'result', betId: hub.myBets.find((bet) => bet.status === 'won').id});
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
    // the line after a bet, and the sheet in each state notifications can be in, on an iPhone and once on another phone
    case 'slipKnowResults':
      T.notifications.offer = 'waiting';
      navigator.resetTo(home, {screen: 'slip'});
      pick(1);
      T.setStake(50);
      T.slip.tickets = [{key: T.slip.picks[0].key, phase: 'accepted', betId: null, code: null}];
      break;
    case 'notificationsOff':
    case 'notificationsAsking':
    case 'notificationsProblem':
    case 'notificationsOn':
    case 'notificationsSent':
    case 'notificationsBlocked':
    case 'notificationsBlockedElsewhere':
    case 'notificationsNotOnHomeScreen':
    case 'notificationsTooOld':
    case 'notificationsUnsupported':
    case 'notificationsOffline':
    case 'notificationsNotYet': {
      const state = name.slice('notifications'.length);
      if (state !== 'BlockedElsewhere') pretendToBe(IPHONE + ' Version/26.0 Mobile/15E148 Safari/604.1');
      const isOn = {permission: 'granted', memberId: hub.memberId};
      const changes = {
        Asking: {step: 'question'},
        Problem: {problem: 'Couldn’t turn on notifications. No connection. Try again once you’re back online.'},
        On: {...isOn, choices: {...T.ALL_PUSH_KINDS, betsRevealed: false}},
        Sent: {...isOn, test: 'sent'},
        Blocked: {permission: 'denied'},
        BlockedElsewhere: {permission: 'denied'},
        NotOnHomeScreen: {support: 'notOnHomeScreen'},
        TooOld: {support: 'tooOld'},
        Unsupported: {support: 'unsupported'},
        NotYet: {publicKey: null},
      };
      Object.assign(T.notifications, changes[state]);
      hub.isOffline = state === 'Offline';
      navigator.resetTo(home, {screen: 'profile'});
      void T.openNotifications();
      break;
    }
    // a tapped notification that came too late
    case 'betsOfferOver':
    case 'betsResultsSeen':
    case 'standingsWeekOver': {
      const place = {betsOfferOver: 'bets', betsResultsSeen: 'result', standingsWeekOver: 'standings'}[name];
      const {tab, text} = T.ARRIVALS[place].passed;
      navigator.resetTo(home, {screen: tab});
      if (place === 'bets') hub.myBets = hub.myBets.filter((bet) => bet.status !== 'pending');
      // once the screen is there: leaving the last one takes its line away
      requestAnimationFrame(() => (T.notifications.note = {tab, text}));
      break;
    }
    case 'welcome':
    case 'signedOut':
      hub.status = 'signedOut';
      break;
    case 'welcomeSafari':
    case 'welcomeAdded':
      pretendToBe(IPHONE + ' Version/26.0 Mobile/15E148 Safari/604.1');
      firstRunSaved.value.hasSeenHomeScreenGuide = name === 'welcomeAdded';
      hub.status = 'signedOut';
      break;
    case 'welcomeInstagram':
      pretendToBe(IPHONE + ' Mobile/15E148 Instagram 400.0');
      hub.status = 'signedOut';
      break;
    case 'welcomeChrome':
      pretendToBe(IPHONE + ' CriOS/140.0 Mobile/15E148 Safari/604.1');
      hub.status = 'signedOut';
      break;
    case 'chooseUsername':
      hub.status = 'choosingUsername';
      break;
    // in week 4, the last with a way into the playoffs: the most there is to say
    case 'postedLate':
      Object.assign(hub, {chips: 1000, week: {...loaded.week, number: 4}, members: joinedNow(hub.members)});
      firstRunSaved.value.hasSeenPractice = false;
      firstRun.username = 'CouchCommish';
      firstRun.stage = 'posted';
      break;
    case 'posted':
    case 'practice':
      firstRunSaved.value.hasSeenPractice = false;
      firstRun.username = 'CouchCommish';
      firstRun.stage = name;
      break;
    case 'betsSettled':
      navigator.resetTo(home, {screen: 'bets'});
      showBetsTab(1);
      break;
    case 'betsOffer':
      offeredBet();
      navigator.resetTo(home, {screen: 'bets'});
      showBetsTab(0);
      break;
    case 'ticket':
      navigator.resetTo(home, {screen: 'bets'});
      showBetsTab(0);
      void T.openTicket(hub.myBets.find((bet) => bet.status === 'open' && !bet.isShared).id);
      break;
    // on somebody else's pick
    case 'ticketTailed':
      navigator.resetTo(home, {screen: 'bets'});
      showBetsTab(0);
      void T.openTicket(hub.myBets.find((bet) => bet.status === 'open' && bet.tailedBetId).id);
      break;
    case 'trophyHeld':
      showTrophy(0);
      break;
    case 'pastSeasonHeld':
      showTrophy(-1);
      break;
    case 'username':
      navigator.resetTo(home, {screen: 'profile'});
      void T.openUsername();
      break;
    // betting has closed, and nobody's chips have turned over for me yet
    case 'memberClosed':
      loadSample('bettingClosed');
      navigator.resetTo(home, {screen: 'member', memberId: loaded.standings[0].memberId});
      break;
    case 'member':
      // someone with a bet to tail, a photo, and picks I have followed
      withPhotos();
      navigator.resetTo(home, {
        screen: 'member',
        memberId: hub.otherBets.find((bet) => bet.status === 'open' && bet.isShared).memberId,
      });
      break;
    // Tuesday: a week has just gone final. Then its recap from the first beat, at its last one, a week that did not count,
    // one that lost everything, and one of the playoffs with the longest names there are
    case 'homeRecap':
    case 'recap':
    case 'recapLast':
    case 'recapUncounted':
    case 'recapBusted':
    case 'recapPlate':
    case 'recapPlayoffs': {
      const history = structuredClone(T.buildState('newWeek', 1, Date.now()).histories[hub.memberId]);
      const {weeks} = history.seasons.sample;
      const told = weeks[5].recap;
      const {field} = told;
      if (name === 'recapBusted') {
        const place = field.length;
        Object.assign(told, {place, profit: -1000, field: [...field.slice(0, -1), -1000], best: null, swing: null});
        told.beat = [];
        delete told.tier;
        told.season = {...told.season, rank: 9, previousRank: 4, isInPlayoffPosition: false};
      }
      if (name === 'recapPlate') {
        told.season = null;
        told.plate = {rank: 2, previousRank: 5, members: 14, isOver: false};
      }
      if (name === 'recapPlayoffs') {
        const opponentId = told.winner.memberId;
        hub.members = hub.members.map((one) => (one.id === opponentId ? {...one, username: 'ParlayPenguinMMM'} : one));
        told.match = {opponentId, isWon: false, profit: told.profit, opponentProfit: field[0], roundsLeft: 1};
        told.season = null;
      }
      T.sampleHold.histories = {[hub.memberId]: history};
      hub.history = {...hub.history, [hub.memberId]: history};
      hub.week = {...loaded.week, opensAt: Date.now() - 3 * 3_600_000};
      T.recapOffered.value = {weekId: ''};
      // from Home: a recap already on screen keeps the beats it opened with
      navigator.resetTo(home);
      if (name !== 'homeRecap')
        requestAnimationFrame(() =>
          navigator.resetTo(home, {screen: 'recap', seasonId: 'sample', number: name === 'recapUncounted' ? 4 : 5}),
        );
      if (name === 'recapLast' || name === 'recapPlate' || name === 'recapPlayoffs') {
        const goOn = () => {
          const button = document.querySelector('#advanceRecap');
          if (button?.textContent.trim() === 'Done') return;
          button?.click();
          requestAnimationFrame(goOn);
        };
        requestAnimationFrame(() => requestAnimationFrame(goOn));
      }
      break;
    }
    case 'ticketWon':
      navigator.resetTo(home, {screen: 'bets'});
      showBetsTab(1);
      void T.openTicket(hub.myBets.find((bet) => bet.isAllIn && bet.status === 'won').id);
      break;
    default:
      throw new Error('unknown scene ' + name);
  }
  // the show of a place won would come first, by itself
  const beat = T.myBeat();
  if (beat && !name.startsWith('clinch')) T.markClinchWatched(beat);
  // my rival's verdict and draw play in their own scenes; everywhere else they have been watched
  if (!/^homeRival(Draw|Verdict|Turned)/.test(name)) {
    T.markRivalShowWatched('verdict');
    T.markRivalShowWatched('draw');
  }
  // Home keeps the order it opened with: here it opens anew, whatever scene came before
  document.dispatchEvent(new Event('visibilitychange'));
  return name;
}

/** every scene the crawlers and the fit test visit */
const ALL_SCENES = [
  'home',
  'homeFeed',
  'odds',
  'oddsFeatured',
  'oddsPicked',
  'bets',
  'standings',
  'profile',
  'game',
  'gameBaseball',
  'card',
  'cardUnderWay',
  'homeCardIn',
  'cardReading',
  'cardRead',
  'cardFifty',
  'cardNone',
  'slip',
  'slipAccepted',
  'slipParlay',
  'slipParlayPlaced',
  'gameSameGame',
  'slipSameGame',
  'picksSameGame',
  'slipSameGameTied',
  'picksSameGameTied',
  'slipBoost',
  'slipOddsChanged',
  'slipLineClosed',
  'slipOtherSide',
  'slipHeld',
  'slipOffer',
  'slipLive',
  'slipFavorite',
  'terms',
  'slipEmpty',
  'picks',
  'picksShared',
  'allIn',
  'settings',
  'slipKnowResults',
  'notificationsOff',
  'notificationsAsking',
  'notificationsProblem',
  'notificationsOn',
  'notificationsSent',
  'notificationsBlocked',
  'notificationsBlockedElsewhere',
  'notificationsNotOnHomeScreen',
  'notificationsTooOld',
  'notificationsUnsupported',
  'notificationsOffline',
  'notificationsNotYet',
  'betsOfferOver',
  'betsResultsSeen',
  'standingsWeekOver',
  'welcome',
  'signedOut',
  'welcomeSafari',
  'welcomeAdded',
  'welcomeInstagram',
  'welcomeChrome',
  'chooseUsername',
  'posted',
  'postedLate',
  'practice',
  'standingsSeason',
  'standingsClosed',
  'standingsFifty',
  'standingsFortune',
  'memberFortune',
  'stretch',
  'stretchFifty',
  'stretchDuel',
  'stretchReplay',
  'stretchFinish',
  'homeStretch',
  'homeTurnover',
  'turnover',
  'turnoverEnd',
  'turnoverStill',
  'turnoverFifty',
  'bracketProjected',
  'bracket',
  'bracketClosed',
  'champion',
  'bracketCrown',
  'homeCrown',
  'crowning',
  'crowningMine',
  'crowningTheirs',
  'trophyCrown',
  'homePlateStart',
  'homePlateLeading',
  'homePlateBehind',
  'homePlateClosed',
  'homePlateNone',
  'plate',
  'plateClosed',
  'standingsPlate',
  'homePlateWaiting',
  'plateWon',
  'plateWonMine',
  'plateWonTheirs',
  'trophyPlate',
  'homeQualified',
  'homeWentThrough',
  'homeWentOut',
  'clinch',
  'clinchThrough',
  'homeTuesday',
  'homeTuesdayOut',
  'homeTuesdaySeen',
  'homeRivalDraw',
  'homeRivalDrawn',
  'homeRivalVerdict',
  'homeRivalTurned',
  'homeRivalThree',
  'homeFirstWeek',
  'homeAlone',
  'homeThree',
  'homeJoinedLate',
  'homeResultsWaiting',
  'betsResultsWaiting',
  'profileResultsWaiting',
  'gameResultsWaiting',
  'ticketResultsWaiting',
  'seasonResultsWaiting',
  'homeBroke',
  'homeClosed',
  'homePlayoffs',
  'homeBeforeSeason',
  'results',
  'resultWon',
  'resultLost',
  'resultNod',
  'resultPayday',
  'resultParlay',
  'resultLongshot',
  'resultAllIn',
  'resultFollowed',
  'resultParlayLost',
  'resultsMany',
  'gameProps',
  'gameFinal',
  'betsSettled',
  'betsOffer',
  'ticket',
  'ticketTailed',
  'trophyHeld',
  'pastSeasonHeld',
  'groupAdd',
  'group',
  'groupMine',
  'groupLocked',
  'groupPlaced',
  'groupFull',
  'groupGone',
  'picksGroup',
  'slipGroup',
  'username',
  'member',
  'memberClosed',
  'ticketWon',
  'homeRecap',
  'recap',
  'recapLast',
  'recapUncounted',
  'recapBusted',
  'recapPlayoffs',
  'recapPlate',
];

/** `CRAWL_SCENES=game,slip` runs a suite over those alone, while working on them */
const asked = globalThis.process?.env.CRAWL_SCENES?.split(',');
export const SCENES = asked ? ALL_SCENES.filter((scene) => asked.includes(scene)) : ALL_SCENES;

/** The scenes with a control that is there only while 3D plays (a way to skip it, or to watch it again). Every other one
    has the same controls with WebGL off, where scenes are far lighter: the suites that visit them all go without it, and
    then to these with it. */
export const WEBGL_SCENES = SCENES.filter((scene) =>
  ['allIn', 'crowning', 'plateWon', 'plateWonMine', 'turnover', 'turnoverEnd'].includes(scene),
);
