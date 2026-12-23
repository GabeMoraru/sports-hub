/* What must hold whatever happens. Each check does its own sums from the script, the bets and the ledger, never with the
   code it checks. */
import assert from 'node:assert/strict';
import type {CardPicks, CardSide, CardTable, DailyCard} from '../../src/model/dailyCard.ts';
import type {RivalRecord} from '../../src/model/rival.ts';
import type {LedgerEntry, Member, PlayoffMatch, Standing, WeekResult} from '../../src/model/types.ts';
import {weekTable} from '../../src/model/table.ts';
import type {PublicBet} from '../../src/model/visibility.ts';
import {readAll, SECOND, type StoredBet, type StoredWeek} from '../src/server.ts';
import {firestore, phoneOf, setRulesClock} from './emulators.ts';
import type {ScriptedGame, World} from './world.ts';

type Chips = {memberId: string; chips: number};
const ofWeek = (name: string, weekId: string) => firestore.collection(name).where('weekId', '==', weekId);
const sum = (numbers: readonly number[]) => numbers.reduce((total, one) => total + one, 0);

export async function readWeek(weekId: string) {
  const [bets, ledger, bankrolls] = await Promise.all([
    readAll<StoredBet>(ofWeek('bets', weekId)),
    readAll<LedgerEntry>(ofWeek('ledger', weekId)),
    readAll<Chips>(firestore.collection(`weeks/${weekId}/bankrolls`)),
  ]);
  return {bets, ledger, bankrolls};
}
type WeekNow = Awaited<ReturnType<typeof readWeek>>;

/** what a bet has done to its bettor's chips, by its own words */
function chipsMoved({isPractice, status, stake, payout}: StoredBet): number {
  if (isPractice || ['push', 'void', 'rejected'].includes(status)) return 0;
  return status === 'won' ? payout - stake : -stake;
}

/** bankroll = ledger = 1,000 and what every bet says it did */
export function checkChips({bets, ledger, bankrolls}: WeekNow, when: string) {
  for (const {memberId, chips} of bankrolls) {
    const own = <Item extends {memberId: string}>(items: readonly Item[]) =>
      items.filter((item) => item.memberId === memberId);
    assert.equal(chips, sum(own(ledger).map((entry) => entry.chips)), `${memberId}'s ledger, ${when}`);
    assert.equal(chips, 1000 + sum(own(bets).map(chipsMoved)), `${memberId}'s bets, ${when}`);
    // a correction takes back chips that may already be on another bet
    const isCorrected = own(ledger).some(({kind}) => kind === 'correction');
    assert.ok(chips >= 0 || isCorrected, `${memberId} has ${chips} chips, ${when}`);
  }
}

/** by the script's clock, not by what the bet or the game document says */
export function checkTimes(world: World, week: StoredWeek, bets: readonly StoredBet[]) {
  for (const {id, legs, placedAt, status} of bets) {
    // a bet placed at the last moment is one placed before the closing the script knows
    assert.ok(placedAt < week.bettingClosesAt && placedAt >= week.opensAt, `${id} was placed outside its week`);
    if (status === 'rejected') continue;
    for (const {gameId, phase} of legs) {
      const {startsAt, endsAt} = world.games.get(gameId)!;
      if (phase === 'pregame') assert.ok(placedAt < startsAt, `${id} was placed after the start of ${gameId}`);
      else assert.ok(placedAt >= startsAt && placedAt < endsAt, `${id} was not placed during ${gameId}`);
    }
  }
}

/** Another member's phone, through the rules: what it is shown, and all it is refused. */
export async function checkSecrets(world: World, week: StoredWeek, viewerId: string, truth: WeekNow) {
  await setRulesClock(world.now);
  const viewer = phoneOf(viewerId);
  const isClosed = world.now >= week.bettingClosesAt;
  const other = truth.bankrolls.find(({memberId}) => memberId !== viewerId);
  const shown = await viewer.list<PublicBet>('publicBets', {where: ['weekId', week.id]});
  assert.ok(shown, 'a member may read the public copies');
  const bankrolls = await viewer.list<Chips>(`weeks/${week.id}/bankrolls`);
  const theirBankroll = other && (await viewer.document<Chips>(`weeks/${week.id}/bankrolls/${other.memberId}`));
  const theirs = truth.bets.find(({memberId}) => memberId !== viewerId);
  if (theirs) {
    assert.equal(await viewer.document('bets/' + theirs.id), null, "another member's bet");
    assert.equal(await viewer.list('bets', {where: ['memberId', theirs.memberId]}), null, "another member's bets");
    assert.equal(await viewer.list('ledger', {where: ['memberId', theirs.memberId]}), null, "another's ledger");
  }
  assert.equal(await viewer.list('bets'), null, "everyone's bets");
  for (const note of ['server/clock', 'server/memberCount', 'settlements/1', 'identities/1'])
    assert.equal(await viewer.document(note), null, note);

  if (!isClosed) {
    assert.equal(bankrolls, null, "everyone's chips before the closing");
    if (other) assert.equal(theirBankroll, null, "another's chips before the closing");
  }
  const isUnderWay = (gameId: string) => {
    const game = world.games.get(gameId)!;
    return world.now >= game.startsAt || !!game.trouble;
  };
  for (const copy of shown) {
    const bet = truth.bets.find(({id}) => id === copy.id);
    assert.ok(bet, `${copy.id} is shown and does not exist`);
    assert.ok(!['pending', 'oddsChanged', 'rejected'].includes(bet.status), `${copy.id} is shown ${bet.status}`);
    if (isClosed) continue;
    for (const secret of ['stake', 'payout', 'isAllIn', 'isPractice'] as const)
      assert.equal(copy[secret], null, `${copy.id} shows its ${secret} before the closing`);
    assert.ok(bet.isShared || bet.legs.every(({gameId}) => isUnderWay(gameId)), `${copy.id} is shown too early`);
  }
}

// ---- once a week is final

const paidOn = (price: number) => (price > 0 ? price / 100 : 100 / -price);
/** what it pays, worked out in plain decimals: rounding down to a chip */
function payoutByHand({stake, boostPercent, legs}: StoredBet): number {
  const running = legs.filter(({result}) => result === 'won' || result === 'open' || result === 'lost');
  const decimal = running.reduce((product, {price}) => product * (1 + paidOn(price)), 1);
  const earning = stake + (Math.min(stake, 100) * boostPercent) / 100;
  return stake + Math.floor((decimal - 1) * earning + 1e-7);
}

function gradeByHand(world: World, leg: StoredBet['legs'][number], game: ScriptedGame, at: number) {
  const {home, away} = world.scoreOf(game, at);
  const {marketKind, side, line, prop} = leg;
  let margin: number;
  if (prop) {
    const player = game.players[prop.playerId];
    if (!player.played) return 'void';
    const isCorrected = game.correction && at >= game.correction.at;
    margin = player.stats.points! + (isCorrected ? game.correction!.points : 0) - line!;
  } else if (marketKind === 'total') margin = home + away - line!;
  else margin = (side === 'home' ? home - away : away - home) + (line ?? 0);
  if (side === 'under') margin = -margin;
  return margin > 0 ? 'won' : margin < 0 ? 'lost' : 'push';
}

/** every bet graded again from the script. `gradedAt`: up to when a correction counts */
export function checkGrades(world: World, bets: readonly StoredBet[], gradedAt: number) {
  let pastPosted = 0;
  for (const bet of bets) {
    assert.ok(!bet.isUnsettled, `${bet.id} is still ${bet.status} in a final week`);
    if (bet.status === 'rejected') continue;
    for (const leg of bet.legs) {
      const game = world.games.get(leg.gameId)!;
      const isCalledOff = !!game.trouble && game.trouble.until > gradedAt;
      // a parlay already lost does not wait for the rest of its games
      const isDecided = bet.status === 'lost' && leg.result === 'open';
      if (isCalledOff)
        assert.ok(isDecided || leg.result === 'void', `${bet.id} on ${game.id}, which was never finished`);
      else if (leg.result === 'void' && leg.phase === 'live') {
        // past posting: there has to be a score shortly before the bet stood
        const isEarned = game.scores.some(({at}) => at <= bet.placedAt && bet.acceptedAt! - at < 180 * SECOND);
        assert.ok(isEarned, `${bet.id} was voided for no score`);
        pastPosted++;
      } else assert.equal(leg.result, gradeByHand(world, leg, game, gradedAt), `${bet.id}: ${leg.label}`);
    }
    if (bet.legs.every(({result}) => result === 'void' || result === 'push')) continue;
    assert.equal(bet.payout, payoutByHand(bet), `${bet.id}'s payout`);
    const isLost = bet.legs.some(({result}) => result === 'lost');
    assert.equal(bet.status, isLost ? 'lost' : 'won', `${bet.id}'s status`);
  }
  return pastPosted;
}

/** The week's cards graded from the script, and its table counted by hand; how many cards there were. */
export async function checkCards(world: World, week: StoredWeek, gradedAt: number): Promise<number> {
  const cards = await readAll<DailyCard>(ofWeek('cards', week.id));
  if (!cards.length) return 0;
  const {isFinal, rows, carried} = (await firestore.doc('cardTables/' + week.id).get()).data() as CardTable;
  assert.ok(isFinal, `${week.id}'s cards are closed`);
  const picks = await readAll<CardPicks>(firestore.collection(`weeks/${week.id}/cardPicks`));
  const runs = new Map(carried.map(({memberId, run}) => [memberId, run]));
  const right = new Map<string, number>();
  for (const {id, games} of cards)
    for (const {gameId, homeLine, result, takers} of games) {
      const game = world.games.get(gameId)!;
      const {home, away} = world.scoreOf(game, gradedAt);
      const margin = home - away + (homeLine ?? 0);
      const byHand =
        game.trouble && game.trouble.until > gradedAt ? 'off' : ['away', 'off', 'home'][Math.sign(margin) + 1];
      assert.equal(result, byHand, `${gameId} on the card of ${id}`);
      if (!takers) continue;
      for (const {memberId, sides} of picks) {
        const shown: CardSide[] = (['home', 'away'] as const).filter((side) => takers[side].includes(memberId));
        assert.deepEqual(shown, sides[gameId] ? [sides[gameId]] : [], `${memberId}'s side of ${gameId}`);
        if (byHand === 'off' || !shown.length) continue;
        const isRight = shown[0] === byHand;
        runs.set(memberId, isRight ? (runs.get(memberId) ?? 0) + 1 : 0);
        right.set(memberId, (right.get(memberId) ?? 0) + Number(isRight));
      }
    }
  for (const {memberId, run, right: counted} of rows)
    assert.deepEqual(
      [run, counted],
      [runs.get(memberId), right.get(memberId) ?? 0],
      `${memberId}'s cards in ${week.id}`,
    );
  return cards.length;
}

/** what a bet adds to the 600 chips a week needs: its stake, or what it would have won at the prices it took if less */
function countingByHand({stake, legs}: StoredBet): number {
  const decimal = legs.reduce((product, {price}) => product * (1 + paidOn(price)), 1);
  return Math.min(stake, Math.floor((decimal - 1) * stake + 1e-7));
}
const isCounted = (bets: readonly StoredBet[]) => bets.length >= 5 && sum(bets.map(countingByHand)) >= 600;

/** everyone against everyone whose week counts */
export function checkResults(week: StoredWeek, {bets, ledger}: WeekNow, members: readonly Member[]) {
  const results = week.results!;
  assert.deepEqual(results.map(({memberId}) => memberId).toSorted(), members.map(({id}) => id).toSorted());
  const profitOf = (id: string) =>
    sum(ledger.filter((one) => one.memberId === id && one.kind !== 'weeklyBankroll').map(({chips}) => chips));
  // the two biggest bets voided once betting had closed count as well, unless placed after the score
  const settled = (id: string) => {
    const own = bets.filter((bet) => bet.memberId === id && !bet.isPractice);
    const decided = own.filter(({status}) => ['won', 'lost', 'push'].includes(status));
    const lateVoids = own
      .filter(({status, settledAt}) => status === 'void' && settledAt! >= week.bettingClosesAt)
      .filter(({legs}) => !legs.some(({phase, isPastPosted}) => phase === 'live' && isPastPosted))
      .toSorted((a, b) => countingByHand(b) - countingByHand(a));
    return decided.length ? [...decided, ...lateVoids.slice(0, 2)] : [];
  };
  const field = members.filter(({id}) => isCounted(settled(id)));
  for (const result of results) {
    const {memberId} = result;
    assert.equal(result.profit, profitOf(memberId), `${memberId}'s profit in ${week.id}`);
    assert.equal(result.isCounted, isCounted(settled(memberId)), `whether ${memberId}'s ${week.id} counts`);
    if (!result.isCounted || field.length < 2) continue;
    const others = field.filter(({id}) => id !== memberId).map(({id}) => profitOf(id));
    const {wins, losses, ties} = result;
    const byHand = {
      wins: others.filter((one) => one < result.profit).length,
      losses: others.filter((one) => one > result.profit).length,
      ties: others.filter((one) => one === result.profit).length,
    };
    assert.deepEqual({wins, losses, ties}, byHand, `${memberId}'s record in ${week.id}`);
  }
}

/** the week's draw: everyone in it once, by twos and at most one three, and nobody who has a playoff match */
export function checkPairings({id, pairings}: StoredWeek, bracket: readonly PlayoffMatch[], here: ReadonlySet<string>) {
  const drawn = pairings!.flatMap(({memberIds}) => memberIds);
  assert.equal(new Set(drawn).size, drawn.length, `someone is drawn twice in ${id}`);
  assert.equal(pairings!.filter(({memberIds}) => memberIds.length !== 2).length, drawn.length % 2, `${id}'s draw`);
  const isPlaying = (memberId: string) =>
    bracket.some((match) => !match.winnerId && [match.higherSeedId, match.lowerSeedId].includes(memberId));
  for (const memberId of drawn) assert.ok(here.has(memberId) && !isPlaying(memberId), `${memberId} is drawn in ${id}`);
  // the regulars bet every week
  assert.ok(drawn.length > 1, `nobody is drawn in ${id}`);
}

/** what a member's history says of their rivals is those rivals' own result */
export function checkRivals({id, pairings, results}: StoredWeek, memberId: string, rivals: readonly RivalRecord[]) {
  const group = pairings!.find(({memberIds}) => memberIds.includes(memberId))?.memberIds ?? [];
  const stillHere = group.filter((one) => one !== memberId && results!.some((result) => result.memberId === one));
  assert.deepEqual(rivals.map((one) => one.memberId).toSorted(), stillHere.toSorted(), `${memberId}'s rivals in ${id}`);
  for (const rival of rivals)
    assert.equal(rival.profit, results!.find((one) => one.memberId === rival.memberId)!.profit, `${id}, ${memberId}`);
}

/** the season's order, from the weeks' results alone */
export function checkStandings(
  standings: readonly Standing[],
  weeks: readonly StoredWeek[],
  members: readonly Member[],
) {
  assert.deepEqual(standings.map(({memberId}) => memberId).toSorted(), members.map(({id}) => id).toSorted());
  const shareOf = (own: WeekResult | undefined) => {
    if (!own?.settledBets) return 0.4;
    const games = own.wins + own.losses + own.ties;
    const share = games ? (own.wins + own.ties / 2) / games : 0.4;
    return own.isCounted ? share : Math.min(0.4, share);
  };
  let before = Infinity;
  standings.forEach(({memberId, rank, weekShares}, index) => {
    const own = weeks.map(({results}) => results!.find((one) => one.memberId === memberId));
    const byHand = sum(own.map(shareOf));
    assert.ok(Math.abs(byHand - weekShares) < 1e-6, `${memberId}: ${weekShares} is ${byHand} by hand`);
    assert.equal(rank, index + 1);
    assert.ok(weekShares <= before + 1e-9, 'the standings are in order');
    before = weekShares;
  });
}

/** what a member's phone makes of the closed week is what the server says */
export async function checkPhoneTable(world: World, week: StoredWeek, viewerId: string, truth: WeekNow) {
  await setRulesClock(world.now);
  const viewer = phoneOf(viewerId);
  const [members, others, own, bankrolls] = await Promise.all([
    viewer.list<Member>('members'),
    viewer.list<PublicBet>('publicBets', {where: ['weekId', week.id]}),
    viewer.list<PublicBet>('bets', {where: ['memberId', viewerId]}),
    viewer.list<Chips>(`weeks/${week.id}/bankrolls`),
  ]);
  assert.ok(members && others && own && bankrolls, 'after the closing a member may read all of it');
  const rows = weekTable({
    weekId: week.id,
    memberIds: members.map(({id}) => id),
    bets: [...others.filter(({memberId}) => memberId !== viewerId), ...own],
    bankrolls: Object.fromEntries(bankrolls.map(({memberId, chips}) => [memberId, chips])),
    bettingClosesAt: week.bettingClosesAt,
    isClosed: true,
  });
  for (const row of rows) {
    const {chips} = truth.bankrolls.find(({memberId}) => memberId === row.memberId) ?? {chips: null};
    assert.equal(row.chips, chips, `${row.memberId}'s chips on ${viewerId}'s phone`);
    const result = week.results?.find(({memberId}) => memberId === row.memberId);
    if (!result || chips === null) continue;
    assert.equal(row.profit, result.profit, `${row.memberId}'s profit on ${viewerId}'s phone`);
    assert.equal(row.canCount, result.isCounted, `whether ${row.memberId}'s week counts, on ${viewerId}'s phone`);
    const {wins, losses, ties} = result;
    if (result.isCounted) assert.deepEqual(row.record, {wins, losses, ties}, `${row.memberId}'s record on the phone`);
  }
}
