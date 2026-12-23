// Plays whole seasons on the real rules (src/model/) with made-up members and games, to see how open the season stays:
//   node scripts/simulate-season.js [seasons=2000] [members=12] [seed=1]
// Every bet goes through decideBet, settleBet and the ledger. What is assumed, not measured: how members bet (createMember)
// and how often a line is wrong (createSchedule). The rest follows from the rules.
import {decideBet} from '../src/model/betting.ts';
import {CHIPS_FOR_A_COUNTED_WEEK, countingChipsOf, GAME_LIMIT} from '../src/model/limits.ts';
import {createBracket, championOf, playRound, playWeek, rankStandings, REGULAR_WEEKS} from '../src/model/season.ts';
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
    const sum = Math.max(Math.abs(margin), Math.round(total + totalError + bell() * MARGIN_SPREAD));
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
  const shortest = ({selections}) => Math.min(...selections.map(({price}) => price));
  schedule.heavyFavorites = schedule.markets
    .filter(({kind}) => kind === 'moneyline')
    .sort((a, b) => shortest(a) - shortest(b))
    .slice(0, 8)
    .map((market) => ({market, side: market.selections.find(({price}) => price === shortest(market)).side}));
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
});
/** bets the least a week needs, `stake` each time (five bets, or more until it counts), and hopes the others lose */
const createSitter = (id, stake, onFavorites) => ({
  id,
  onFavorites,
  isSitter: true,
  stake,
  eye: 0.5,
  bets: 5,
  parlayShare: 0,
  allInShare: 0,
  missedShare: 0,
});

function playMemberWeek(member, schedule) {
  const memberId = member.id;
  if (chance(member.missedShare)) return {memberId, profit: 0, settledBets: 0, countingChips: 0};
  const ledger = [weeklyBankrollEntry(memberId, WEEK.id, NOW)];
  const bets = [];
  let bankroll = bankrollOf(ledger, memberId, WEEK.id);
  const isAllInWeek = chance(member.allInShare);
  let boosts = member.isSitter ? 0 : 3;
  // everyone bets until their week counts. More tries than bets: some are refused (the same game again, a limit).
  const wantsMore = () => bets.length < member.bets || countingChipsOf(bets) < CHIPS_FOR_A_COUNTED_WEEK;
  for (let tries = member.bets * 2 + 20; tries > 0 && wantsMore() && bankroll >= 25; tries--) {
    const legCount = chance(member.parlayShare) ? whole(2, 4) : 1;
    const picks = Array.from({length: legCount}, () => {
      if (member.onFavorites) {
        const {market, side} = pick(schedule.heavyFavorites);
        return [market, side];
      }
      const {market, sides} = pick(schedule.picks);
      return [market, sides[chance(member.eye) ? 0 : 1]];
    });
    const isAllIn = isAllInWeek && bets.length === 4;
    const stake = isAllIn
      ? bankroll
      : member.isSitter
        ? Math.min(bankroll, member.stake)
        : Math.min(bankroll, whole(25, member.stake + 50));
    const useBoost = boosts > 0 && legCount === 1 && stake >= 75;
    const slip = makeSlip(picks, {stake, isAllIn, useBoost});
    const {markets, games} = schedule;
    const context = {memberId, week: WEEK, now: NOW, markets, games, weekBets: bets, bankroll};
    const decision = decideBet(slip, context);
    if (!decision.ok) continue;
    if (useBoost) boosts--;
    ledger.push(...ledgerFor(decision.bet, [], NOW));
    bets.push(decision.bet);
    bankroll = bankrollOf(ledger, memberId, WEEK.id);
  }
  const settled = bets.map((bet) => settleBet(bet, schedule.facts, NOW));
  for (const bet of settled) ledger.push(...ledgerFor(bet, ledger, NOW));
  return summarizeWeek(memberId, WEEK.id, WEEK.bettingClosesAt, settled, ledger);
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
  return {leader, champion: championOf(bracket), topThree: standings.slice(0, 3).map((row) => row.memberId)};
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

// is doing next to nothing a winning plan?
const sitterSeasons = Math.ceil(seasons / 5);
/** the smallest stake that makes a week count in five bets at -110; favorites need all a game takes, and more bets */
const LEAST_STAKE = Math.ceil((CHIPS_FOR_A_COUNTED_WEEK / 5) * 1.1);
for (const [stake, onFavorites] of [
  [LEAST_STAKE, false],
  [GAME_LIMIT, true],
  [200, false],
]) {
  let titles = 0;
  let topThrees = 0;
  for (let season = 0; season < sitterSeasons; season++) {
    const members = Array.from({length: memberCount}, (_, i) => createMember(i));
    members[0] = createSitter(members[0].id, stake, onFavorites);
    const {champion, topThree} = playSeason(members);
    titles += Number(champion === members[0].id);
    topThrees += Number(topThree.includes(members[0].id));
  }
  const share = `${percent(titles, sitterSeasons)} titles, ${percent(topThrees, sitterSeasons)} top 3`;
  console.log(
    `One member betting ${stake} at a time${onFavorites ? ' on heavy favorites' : ''}, no more than a week needs: ${share} (${sitterSeasons} seasons)`,
  );
}
console.log(`Took ${((performance.now() - startedAt) / 1000).toFixed(1)} s`);
