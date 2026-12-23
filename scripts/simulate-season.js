// Plays whole seasons on the real rules (src/model/) with made-up members and games, to see how open the season stays:
//   node scripts/simulate-season.js [seasons=2000] [members=12] [seed=1]
// Every bet goes through decideBet, settleBet and the ledger. What is assumed, not measured: how members bet (createMember)
// and how often a line is wrong (createSchedule). The rest follows from the rules.
import {readFileSync} from 'node:fs';
import {decideBet} from '../src/model/betting.ts';
import {
  BETS_FOR_A_COUNTED_WEEK,
  BOOSTS_PER_WEEK,
  CHIPS_FOR_A_COUNTED_WEEK,
  countedOn,
  GAME_LIMIT,
  MIN_STAKE,
  WEEKLY_BANKROLL,
} from '../src/model/limits.ts';
import {
  createBracket,
  championOf,
  isCountedWeek,
  playRound,
  playWeek,
  rankStandings,
  REGULAR_WEEKS,
} from '../src/model/season.ts';
import {bankrollOf, ledgerFor, settleBet, summarizeWeek, weeklyBankrollEntry} from '../src/model/settlement.ts';
import {createRandom, makeFacts, makeGame, makeMarket, makeSlip, NOW, WEEK} from '../test/support/model.js';

const [seasons = 2000, memberCount = 12, seed = 1] = process.argv.slice(2).map(Number);
const SEASONS_TOGETHER = 4;
const GAMES_A_WEEK = 16;
const random = createRandom(seed);
const {next, whole, pick, chance} = random;
const bell = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());

const MARGIN_SPREAD = 12.5;
/** how far off a line is, in points: what a sharp bettor can use */
const LINE_ERROR = 1.5;
const FAVORITE_WITH_OVER = JSON.parse(
  readFileSync(new URL('../test/fixtures/same-game-correlations.json', import.meta.url), 'utf8'),
).nfl['side+total'].high;
const normalShare = (z) => 1 / (1 + Math.exp(-1.702 * z));
const priceFor = (share) => {
  const withCut = Math.min(0.97, share * 1.045);
  const price = withCut >= 0.5 ? (-100 * withCut) / (1 - withCut) : (100 * (1 - withCut)) / withCut;
  return Math.max(-3000, Math.min(2000, Math.round(price)));
};

/** a week of games: their markets, and how they will end; `error` is what the line got wrong */
function createSchedule() {
  const schedule = {games: [], markets: [], picks: [], facts: []};
  for (let i = 0; i < GAMES_A_WEEK; i++) {
    const id = 'g' + i;
    const line = Math.round(bell() * 6 * 2) / 2;
    const total = whole(38, 54) + 0.5;
    const error = bell() * LINE_ERROR;
    const totalError = bell() * LINE_ERROR;
    const margin = Math.round(-line + error + bell() * MARGIN_SPREAD);
    // a favorite that covers and a high score go together as much as they were at most measured to
    const swing = ((margin + line) / MARGIN_SPREAD) * (line < 0 ? 1 : -1);
    const ownSwing = Math.sqrt(1 - FAVORITE_WITH_OVER ** 2) * bell();
    const totalSwing = (FAVORITE_WITH_OVER * swing + ownSwing) * MARGIN_SPREAD;
    const sum = Math.max(Math.abs(margin), Math.round(total + totalError + totalSwing));
    const homeScore = Math.round((sum + margin) / 2);
    const homeShare = normalShare(-line / MARGIN_SPREAD);
    schedule.games.push(makeGame(id));
    schedule.facts.push(makeFacts(id, homeScore, homeScore - margin));
    const spread = makeMarket(id, 'spread', line, {home: -110, away: -110});
    const winner = makeMarket(id, 'moneyline', null, {home: priceFor(homeShare), away: priceFor(1 - homeShare)});
    const points = makeMarket(id, 'total', total, {over: -110, under: -110});
    schedule.markets.push(spread, winner, points);
    const goodSide = error > 0 ? ['home', 'away'] : ['away', 'home'];
    schedule.picks.push({market: spread, sides: goodSide}, {market: winner, sides: goodSide});
    schedule.picks.push({market: points, sides: totalError > 0 ? ['over', 'under'] : ['under', 'over']});
  }
  return schedule;
}

/** `eye`: how often they find the better side of a line; half is a coin flip */
const createMember = (index) => ({
  id: 'm' + String(index).padStart(2, '0'),
  eye: 0.5 + next() * 0.15,
  bets: whole(5, 14),
  stake: whole(50, 200),
  parlayShare: next() * 0.4,
  allInShare: next() * 0.15,
  missedShare: next() * 0.12,
  planWeek: planCasually,
});

/** `count` different ones of a list */
function sample(list, count) {
  const left = [...list];
  return Array.from({length: Math.min(count, left.length)}, () => left.splice(whole(0, left.length - 1), 1)[0]);
}
const sideFor = ({market, sides}, eye) => [market, sides[chance(eye) ? 0 : 1]];
const profitOf = ({bankroll}) => bankroll - WEEKLY_BANKROLL;
const isCounted = ({counted}) => isCountedWeek(counted);

/**
 * A plan is asked before each game, the ones before it settled, and answers with a slip (`{picks, stake, isAllIn, useBoost}`) or
 * null. This one: so many bets, more until the week counts, whatever happens in between.
 */
function planCasually(member) {
  const isAllInWeek = chance(member.allInShare);
  return (now) => {
    const {bets, bankroll, gamesLeft, own, later, boostsUsed} = now;
    const wanted = Math.max(member.bets - bets.length, isCounted(now) ? 0 : 1);
    if (!chance((wanted / gamesLeft) * 1.2)) return null;
    const legCount = chance(member.parlayShare) ? whole(2, 4) : 1;
    const otherGames = sample(later, legCount - 1);
    const picks = [own, ...otherGames].map((some) => sideFor(pick(some), member.eye));
    const isAllIn = isAllInWeek && bets.length === 4;
    const stake = isAllIn ? bankroll : Math.min(bankroll, whole(25, member.stake + 50));
    return {picks, stake, isAllIn, useBoost: boostsUsed < BOOSTS_PER_WEEK && picks.length === 1 && stake >= 75};
  };
}

/** five coin flips, or more until the week counts, `stake` each time, and hopes the others lose */
const planLeast = (stake) => (member) => (now) =>
  isCounted(now) ? null : {picks: [sideFor(now.own[0], member.eye)], stake: Math.min(stake, now.bankroll)};

/** the same on the shortest prices there are, all a game takes each time */
const planFavorites = () => (now) => {
  const [{market}] = now.own.filter(({market: {kind}}) => kind === 'moneyline');
  const favorite = market.selections.toSorted((a, b) => a.price - b.price)[0];
  if (isCounted(now) || favorite.price > -150) return null;
  return {picks: [[market, favorite.side]], stake: Math.min(GAME_LIMIT, now.bankroll)};
};

/** The strongest plan found: coin flips with the boosts first, stakes raised while behind, the All In if two games before the
    end it is still far off, and nothing more once the week counts and is `target` up. */
const planStopAhead = (target) => (member) => (now) => {
  const {bankroll, gamesLeft, bets, own, boostsUsed} = now;
  const profit = profitOf(now);
  if (isCounted(now) && profit >= target) return null;
  const needed = Math.ceil(Math.max(target - profit, 25) * 1.1);
  const isAllIn = gamesLeft <= 2 && needed > GAME_LIMIT && bankroll > GAME_LIMIT && !bets.some((bet) => bet.isAllIn);
  const stake = isAllIn ? bankroll : Math.min(GAME_LIMIT, bankroll, Math.max(LEAST_STAKE, needed));
  const useBoost = boostsUsed < BOOSTS_PER_WEEK && stake >= 100;
  return {picks: [sideFor(own[0], member.eye)], stake, isAllIn, useBoost};
};

/** the same in same game parlays, on the favorite and the over */
const planSameGames = (target) => (member) => {
  const next = planStopAhead(target)(member);
  return (now) => {
    const slip = next(now);
    if (!slip || slip.isAllIn) return slip;
    const [spread, , points] = now.own;
    const favorite = spread.market.selections.find(({line, side}) => line < 0 || (line === 0 && side === 'home'));
    const picks = [
      [spread.market, favorite.side],
      [points.market, 'over'],
    ];
    // any price will do
    return {...slip, picks, useBoost: false, seenSameGamePrice: -100_000};
  };
};

/** a week game by game: what a bet pays is there for the next one */
function playMemberWeek(member, {games, markets, picks, facts}) {
  const memberId = member.id;
  const ledger = [weeklyBankrollEntry(memberId, WEEK.id, NOW)];
  let bets = [];
  const summary = () => summarizeWeek(memberId, WEEK.id, WEEK.bettingClosesAt, bets, ledger);
  if (chance(member.missedShare)) return summary();
  const nextSlip = member.planWeek(member);
  const picksOn = games.map(({id}) => picks.filter(({market}) => market.gameId === id));
  for (let index = 0; index < games.length; index++) {
    const bankroll = bankrollOf(ledger, memberId, WEEK.id);
    const slip =
      bankroll >= MIN_STAKE &&
      nextSlip({
        ...{bets, bankroll, own: picksOn[index], later: picksOn.slice(index + 1), gamesLeft: games.length - index},
        boostsUsed: bets.filter((bet) => bet.boostPercent > 0).length,
        counted: countedOn(bets, WEEK.bettingClosesAt, {isLookingAhead: true}),
      });
    if (slip) {
      const {picks: chosen, ...terms} = slip;
      const context = {memberId, week: WEEK, now: NOW, markets, games, weekBets: bets, bankroll};
      const decision = decideBet(makeSlip(chosen, terms), context);
      if (decision.ok) {
        ledger.push(...ledgerFor(decision.bet, [], NOW));
        bets.push(decision.bet);
      }
    }
    const played = facts.slice(0, index + 1);
    bets = bets.map((bet) => {
      const settled = settleBet(bet, played, NOW);
      if (settled !== bet) ledger.push(...ledgerFor(settled, ledger, NOW));
      return settled;
    });
  }
  return summary();
}

function playSeason(members) {
  const ids = members.map((member) => member.id);
  const play = (number, players) => {
    const schedule = createSchedule();
    return playWeek(
      'w' + number,
      players.map((member) => playMemberWeek(member, schedule)),
    );
  };
  const results = [];
  let standings = [];
  let leader = '';
  for (let number = 1; number <= REGULAR_WEEKS; number++) {
    results.push(...play(number, members));
    standings = rankStandings(ids, results, standings);
    if (number === 5) leader = standings[0].memberId;
  }
  const seeds = standings.filter((row) => row.isInPlayoffPosition).map((row) => row.memberId);
  let bracket = createBracket('s', seeds);
  for (let round = 1; 2 ** round <= seeds.length; round++) {
    const players = members.filter((member) => seeds.includes(member.id));
    bracket = playRound(bracket, seeds, round, play(REGULAR_WEEKS + round, players));
  }
  return {results, leader, champion: championOf(bracket), topThree: standings.slice(0, 3).map((row) => row.memberId)};
}

const percent = (count, of) => `${((100 * count) / of).toFixed(1)}%`;
const startedAt = performance.now();
let leaderWins = 0;
let topSeedNames = 0;
let repeatChances = 0;
let repeats = 0;
for (let season = 0, members, last; season < seasons; season++) {
  if (season % SEASONS_TOGETHER === 0) {
    members = Array.from({length: memberCount}, (_, i) => createMember(i));
    last = null;
  }
  const {leader, champion, topThree} = playSeason(members);
  leaderWins += Number(leader === champion);
  topSeedNames += Number(topThree[0] === champion);
  if (last) {
    repeatChances += 3;
    repeats += topThree.filter((id) => last.includes(id)).length;
  }
  last = topThree;
}
console.log(`${seasons} seasons of ${memberCount} members, seed ${seed}`);
console.log(
  `The week-5 leader won the title:            ${percent(leaderWins, seasons)} (a guess: ${percent(1, memberCount)})`,
);
console.log(`The top seed won the title:                 ${percent(topSeedNames, seasons)}`);
console.log(
  `A top-3 finisher was top 3 again next time: ${percent(repeats, repeatChances)} (by luck alone: ${percent(3, memberCount)})`,
);

/** the smallest stake that makes a week count in five bets at -110 */
const LEAST_STAKE = Math.ceil((CHIPS_FOR_A_COUNTED_WEEK / BETS_FOR_A_COUNTED_WEEK) * 1.1);
/** Can a plan without any eye for a line win? One member (or a few) follow it. `most`: titles for each of them over which the
    rules have become easier to beat than they were when this was measured. */
const PLANS = [
  {what: `${LEAST_STAKE} on a coin flip, no more than a week needs`, planWeek: planLeast(LEAST_STAKE), most: 0.24},
  {what: '200 on a coin flip, no more than a week needs', planWeek: planLeast(200), most: 0.24},
  {what: `${GAME_LIMIT} on favorites, no more than a week needs`, planWeek: planFavorites, most: 0.2},
  {what: 'three boosts, and stop once 200 up', planWeek: planStopAhead(200), most: 0.36},
  {what: 'three boosts, and stop once 200 up', planWeek: planStopAhead(200), followers: 4, most: 0.22},
  {what: 'same game parlays, and stop once 200 up', planWeek: planSameGames(200), most: 0.36},
];
const planSeasons = Math.ceil(seasons / 4);
for (const {what, planWeek, most, followers = 1} of PLANS) {
  let titles = 0;
  let topThrees = 0;
  let weeks = 0;
  let countedWeeks = 0;
  for (let season = 0; season < planSeasons; season++) {
    const members = Array.from({length: memberCount}, (_, i) => {
      const member = createMember(i);
      return i < followers ? {id: member.id, eye: 0.5, missedShare: 0, planWeek} : member;
    });
    const isFollower = (id) => members.findIndex((member) => member.id === id) < followers;
    const {results, champion, topThree} = playSeason(members);
    const own = results.filter(({memberId}) => isFollower(memberId));
    titles += Number(isFollower(champion));
    topThrees += topThree.filter(isFollower).length;
    weeks += own.length;
    countedWeeks += own.filter((week) => week.isCounted).length;
  }
  const each = planSeasons * followers;
  console.log(
    `${followers} on "${what}": ${percent(titles, each)} titles each, ${percent(topThrees, each)} top 3, ${percent(countedWeeks, weeks)} of weeks counted (${planSeasons} seasons)`,
  );
  if (countedWeeks < weeks / 2) throw new Error(`"${what}" hardly ever makes a week count: this proves nothing`);
  if (titles > most * each) throw new Error(`"${what}" wins more than ${percent(most, 1)} of the titles`);
}
console.log(`Took ${((performance.now() - startedAt) / 1000).toFixed(1)} s`);
