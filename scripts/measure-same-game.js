// How often two picks from one game come in together, from real finals, box scores and the lines they closed at. The bounds in
// src/model/sameGame.ts rest on it, and test/model-same-game.js holds them to what it writes.
//   node scripts/measure-same-game.js read <folder> <league> <from YYYYMMDD> <to> [most games]
//   node scripts/measure-same-game.js measure <folder>
// `read` asks ESPN for one game at a time, about two requests a second, newest first, and goes on where it stopped. The
// folder is a cache outside the repository; only the correlations are kept, in test/fixtures/same-game-correlations.json.
import {appendFileSync, existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseBoxScore} from '../functions/src/feeds/espn-boxscore.ts';
import {fairChance, impliedChance, isValidPrice} from '../src/model/odds.ts';
import {chanceOfBoth, isLopsided} from '../src/model/sameGame.ts';

const PATHS = {
  nba: ['basketball', 'nba', ''],
  nfl: ['football', 'nfl', ''],
  mlb: ['baseball', 'mlb', ''],
  ncaab: ['basketball', 'mens-college-basketball', '&groups=50'],
  ncaaf: ['football', 'college-football', '&groups=80'],
};
const WAIT_MS = 450;
const DAY = 86_400_000;

let lastReadAt = 0;
async function readJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = Math.max(lastReadAt + WAIT_MS - Date.now(), attempt * 5000);
    await new Promise((resolve) => setTimeout(resolve, wait));
    lastReadAt = Date.now();
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(20_000)});
      if (response.ok) return await response.json();
      if (response.status === 404) return null;
      console.log(response.status, url);
    } catch (error) {
      console.log(String(error), url);
    }
  }
  return null;
}

async function readGames(folder, league, from, to, most = Infinity) {
  const [sport, path, query] = PATHS[league];
  const site = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${path}`;
  const core = `https://sports.core.api.espn.com/v2/sports/${sport}/leagues/${path}/events`;
  const file = join(folder, league + '.jsonl');
  const known = new Set(readKept(file).map(({id}) => id));
  const dayOf = (text) => Date.UTC(+text.slice(0, 4), +text.slice(4, 6) - 1, +text.slice(6));
  let count = 0;
  for (let day = dayOf(to); day >= dayOf(from) && count < most; day -= DAY) {
    const date = new Date(day).toISOString().slice(0, 10).replaceAll('-', '');
    const board = await readJson(`${site}/scoreboard?dates=${date}${query}&limit=400`);
    for (const {id, season, competitions} of board?.events ?? []) {
      const [game] = competitions;
      // no preseason: its lines and its players are another game's
      if (count >= most || known.has(id) || !game.status.type.completed || season?.type === 1) continue;
      const summary = await readJson(`${site}/summary?event=${id}`);
      const odds = (await readJson(`${core}/${id}/competitions/${id}/odds`))?.items ?? [];
      // DraftKings, or ESPN's own book for the seasons before
      const line = ['100', '58'].map((book) => odds.find((one) => one.provider?.id === book)).find(Boolean);
      if (!summary?.boxscore || !line) continue;
      const hasProps = !path.includes('college') && line.provider.id === '100';
      const props = hasProps && (await readJson(`${core}/${id}/competitions/${id}/odds/100/propBets?limit=1000`));
      const teamOf = {};
      for (const {team, statistics = []} of summary.boxscore.players ?? [])
        for (const {athletes = []} of statistics)
          for (const {athlete} of athletes) if (athlete?.id) teamOf[athlete.id] = team.id;
      const [home, away] = ['home', 'away'].map((side) => game.competitors.find((one) => one.homeAway === side));
      const {homeTeamOdds, awayTeamOdds} = line;
      const kept = {
        ...{id, d: date, h: [home.team.id, +home.score], a: [away.team.id, +away.score], team: teamOf},
        o: {
          ...{s: line.spread, t: line.overUnder, oo: line.overOdds, uo: line.underOdds},
          ...{hm: homeTeamOdds?.moneyLine, am: awayTeamOdds?.moneyLine},
          ...{hs: homeTeamOdds?.spreadOdds, as: awayTeamOdds?.spreadOdds},
        },
        box: parseBoxScore(league, summary).players,
        props:
          props?.items?.map(({athlete, type, current, odds: price}) => [
            athlete?.$ref?.match(/athletes\/(\d+)/)?.[1],
            type?.id,
            type?.name,
            current?.target?.value,
            price?.american?.value,
          ]) ?? null,
      };
      appendFileSync(file, JSON.stringify(kept) + '\n');
      count++;
    }
  }
  console.log(`${league}: ${count} more games`);
}
const readKept = (file) =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((row) => JSON.parse(row))
    : [];

// ---- measuring

/** ESPN's ids of the props the app offers both ways */
const PROP_STATS = {
  nba: {1: 'points', 2: 'assists', 3: 'rebounds', 4: 'threes', 90: 'pointsReboundsAssists'},
  mlb: {46: 'strikeouts', 52: 'totalBases', 53: 'hits'},
  nfl: {8: 'passingYards', 10: 'passingTouchdowns', 12: 'rushingYards', 13: 'receivingYards', 14: 'receptions'},
};
const resultOf = (margin) => (margin > 0 ? 1 : margin < 0 ? 0 : null);
const flipped = ({chance, result, ...leg}) => ({
  ...leg,
  chance: 1 - chance,
  result: result === null ? null : 1 - result,
});

/** a game's picks: `chance` is the fair one, `result` 1, 0 or null for a push */
function legsOf(league, {h, a, o, box, props, team}) {
  const chanceOf = (price, other) => (isValidPrice(price) && isValidPrice(other) ? fairChance(price, other) : null);
  const homeSides = [{size: Math.abs(o.s), chance: chanceOf(o.hs, o.as) ?? 0.5, result: resultOf(h[1] - a[1] + o.s)}];
  const winner = chanceOf(o.hm, o.am);
  if (winner) homeSides.push({size: Math.abs(o.s), chance: winner, result: resultOf(h[1] - a[1])});
  // the ones no same game parlay is offered on
  if (isLopsided(o.s, winner ?? 0.5)) homeSides.length = 0;
  const total = {size: o.t, chance: chanceOf(o.oo, o.uo) ?? 0.5, result: resultOf(h[1] + a[1] - o.t)};
  const found = new Map();
  for (const [playerId, typeId, , line, price] of props ?? []) {
    const stat = PROP_STATS[league]?.[typeId];
    if (!stat || !playerId || line === undefined) continue;
    const key = [playerId, stat, line].join();
    if (!found.has(key)) found.set(key, {playerId, stat, line, prices: []});
    found.get(key).prices.push(/even/i.test(price) ? 100 : Number(price));
  }
  const mainLines = new Map();
  for (const {playerId, stat, line, prices} of found.values()) {
    const player = box[playerId];
    if (prices.length !== 2 || !player?.played || (league === 'mlb' && player.isStarter === false)) continue;
    const value = player.stats[stat];
    // the NFL's old props have their lines but not their prices: they are set to be even
    const chance = chanceOf(...prices) ?? (league === 'nfl' ? 0.5 : null);
    const cut = isValidPrice(prices[0]) ? impliedChance(prices[0]) + impliedChance(prices[1]) : 1.05;
    if (value === undefined || chance === null || cut < 1 || cut > 1.2) continue;
    const leg = {playerId, stat, size: line, team: team[playerId], chance, result: resultOf(value - line)};
    const key = playerId + stat;
    const usual = mainLines.get(key);
    if (!usual || Math.abs(chance - 0.5) < Math.abs(usual.chance - 0.5)) mainLines.set(key, leg);
  }
  return {homeSides, total, players: [...mainLines.values()]};
}

/** every pair of a league by name, each an `[a, b]` whose results are to be compared */
function pairsOf(league, games) {
  const pairs = new Map();
  const add = (name, game, first, second) => {
    if (first.result === null || second.result === null) return;
    if (!pairs.has(name)) pairs.set(name, []);
    pairs.get(name).push({game: game.id, a: first, b: second});
  };
  for (const game of games) {
    const {homeSides, total, players} = legsOf(league, game);
    // for a side and the total: the favorite and the over
    for (const side of homeSides) if (game.o.s) add('side+total', game, game.o.s < 0 ? side : flipped(side), total);
    for (const [index, player] of players.entries()) {
      const isHome = player.team === game.h[0];
      if (!isHome && player.team !== game.a[0]) continue;
      for (const side of homeSides) add('side+' + player.stat, game, isHome ? side : flipped(side), player);
      add('total+' + player.stat, game, total, player);
      for (const other of players.slice(index + 1)) {
        if (other.playerId === player.playerId) continue;
        const [first, second] = player.stat < other.stat ? [player, other] : [other, player];
        const relation = player.team === other.team ? 'teammates' : 'opponents';
        add(`${relation}:${first.stat}+${second.stat}`, game, first, second);
      }
    }
  }
  return pairs;
}

/** the chances moved together until they add up to what happened: a book's lean to one side is no correlation */
function calibrated(chances, happened) {
  let [low, high] = [-3, 3];
  const moved = (by) => chances.map((chance) => 1 / (1 + Math.exp(-Math.log(chance / (1 - chance)) - by)));
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (moved(middle).reduce((sum, chance) => sum + chance, 0) < happened) low = middle;
    else high = middle;
  }
  return moved(low);
}

const FEWEST_PAIRS = 60;
/** the correlation that explains how often both came in, and its error, counting a game's many pairs as one */
function correlationOf(pairs) {
  if (pairs.length < FEWEST_PAIRS) return null;
  const [first, second] = ['a', 'b'].map((leg) =>
    calibrated(
      pairs.map((pair) => pair[leg].chance),
      pairs.reduce((sum, pair) => sum + pair[leg].result, 0),
    ),
  );
  const both = pairs.reduce((sum, {a, b}) => sum + a.result * b.result, 0);
  const expected = (correlation) =>
    first.reduce((sum, chance, index) => sum + chanceOfBoth(chance, second[index], correlation), 0);
  let [low, high] = [-0.95, 0.95];
  for (let step = 0; step < 11; step++) {
    const middle = (low + high) / 2;
    if (expected(middle) < both) low = middle;
    else high = middle;
  }
  const correlation = (low + high) / 2;
  const slope = (expected(correlation + 0.02) - expected(correlation - 0.02)) / 0.04;
  const byGame = new Map();
  pairs.forEach(({game, a, b}, index) => {
    const [p, q] = [first[index], second[index]];
    const surprise = (a.result - p) * (b.result - q) - (chanceOfBoth(p, q, correlation) - p * q);
    byGame.set(game, (byGame.get(game) ?? 0) + surprise);
  });
  const error = Math.sqrt([...byGame.values()].reduce((sum, one) => sum + one * one, 0)) / slope;
  return {correlation, error, games: byGame.size};
}

/** The same pair among small lines and big ones: a quarterback goes together with his first receiver more than with his third,
    and a bettor picks. */
function groupsOf(pairs) {
  const thirds = ['a', 'b'].flatMap((leg) => {
    const inOrder = pairs.toSorted((one, other) => one[leg].size - other[leg].size);
    return [0, 1, 2].map((third) => inOrder.slice((third * pairs.length) / 3, ((third + 1) * pairs.length) / 3));
  });
  const halfOf = (leg) => pairs.map((pair) => pair[leg].size).sort((x, y) => x - y)[pairs.length >> 1];
  const [halfA, halfB] = [halfOf('a'), halfOf('b')];
  return [...thirds, pairs.filter(({a, b}) => a.size >= halfA && b.size >= halfB)];
}

function measure(folder) {
  const measured = {};
  for (const league of Object.keys(PATHS)) {
    const kept = readKept(join(folder, league + '.jsonl')).filter(({o}) => o && Number.isFinite(o.s) && o.t > 0);
    const games = [...new Map(kept.map((game) => [game.id, game])).values()];
    measured[league] = {};
    console.log(`\n${league}: ${games.length} games`);
    for (const [name, pairs] of [...pairsOf(league, games)].sort()) {
      const whole = correlationOf(pairs);
      if (!whole) continue;
      const {correlation, error} = whole;
      // the range of the whole, widened to any group's own figure (known less well, so taken as it is)
      const groups = groupsOf(pairs).flatMap((group) => correlationOf(group)?.correlation ?? []);
      const round = (value) => Math.round(value * 1000) / 1000;
      const low = round(Math.min(correlation - 1.96 * error, ...groups));
      const high = round(Math.max(correlation + 1.96 * error, ...groups));
      measured[league][name] = {games: whole.games, pairs: pairs.length, correlation: round(correlation), low, high};
      console.log(
        `${name.padEnd(48)} ${String(pairs.length).padStart(7)} pairs  ${correlation.toFixed(2)} ± ${(1.96 * error).toFixed(2)}  ${low.toFixed(2)} to ${high.toFixed(2)}`,
      );
    }
  }
  writeFileSync(
    new URL('../test/fixtures/same-game-correlations.json', import.meta.url),
    JSON.stringify(measured, null, 2) + '\n',
  );
}

const [command, folder, league, from, to, most] = process.argv.slice(2);
if (command === 'read' && PATHS[league] && from && to)
  await readGames(folder, league, from, to, most ? Number(most) : undefined);
else if (command === 'measure' && folder) measure(folder);
else throw new Error('read <folder> <league> <from> <to> [most games], or measure <folder>');
