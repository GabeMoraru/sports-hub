/* Why a bet won or lost, in one line a bettor would say: "Lions by 7, and you needed 4". And how a pick stands while its
   game is on. A sentence is only made from a score that agrees with the grade: while a corrected score is on its way,
   the plain result is said instead. */
import {STAT_NAMES, statNoun} from './labels.ts';
import {gradeLeg, legMargin, propMargin} from './settlement.ts';
import type {Bet, BetLeg, Game, LegResult} from './types.ts';

type ScoredGame = Pick<Game, 'id' | 'league' | 'state' | 'homeScore' | 'awayScore' | 'home' | 'away'>;

const RESULT_WORDS: Record<LegResult, string> = {
  open: 'Still to be settled',
  won: 'Graded a win',
  lost: 'Graded a loss',
  push: 'Graded a push',
  void: 'Called off',
};

const count = (number: number, noun: string) => `${number} ${noun}${number === 1 ? '' : 's'}`;
const scoringUnit = (leg: Pick<BetLeg, 'league'>) => (leg.league === 'mlb' ? 'run' : 'point');
/** the smallest whole number past the line, and the largest one short of it */
const firstOver = (line: number) => Math.floor(line) + 1;
const lastUnder = (line: number) => Math.ceil(line) - 1;

/** the player's own number, when the bet kept it and it agrees with the grade; else null */
function propReasonByNumber({side, line, prop, result, statValue}: BetLeg): string | null {
  if (!prop || line === null || statValue === undefined || result === 'push') return null;
  if (Math.sign(propMargin({side, line}, statValue)) !== (result === 'won' ? 1 : -1)) return null;
  const had = `${prop.playerName} had ${statValue} ${statNoun(prop.stat, statValue)}`;
  if (side === 'under') return `${had}, and you needed ${lastUnder(line)} or fewer`;
  return `${had}, and you needed ${side === 'yes' ? Math.ceil(line) : firstOver(line)}`;
}

function propReason(leg: BetLeg): string {
  const {side, line, prop, result} = leg;
  if (!prop) throw new Error('A player prop needs its player');
  const {playerName, stat} = prop;
  if (result === 'void') return `${playerName} didn’t play`;
  if (stat === 'homeRuns' && line === null)
    return result === 'won' ? `${playerName} hit a home run` : `${playerName} didn’t hit a home run`;
  if (stat === 'anytimeTouchdown' || line === null)
    return result === 'won' ? `${playerName} scored` : `${playerName} didn’t score`;
  const byNumber = propReasonByNumber(leg);
  if (byNumber) return byNumber;
  const noun = STAT_NAMES[stat].toLowerCase();
  if (result === 'push') return `${playerName} finished on exactly ${line} ${noun}`;
  if (side === 'under') return `${playerName} ${result === 'won' ? 'stayed under' : 'went over'} ${line} ${noun}`;
  const needed = side === 'yes' ? Math.ceil(line) : firstOver(line);
  return `${playerName} ${result === 'won' ? 'got to' : 'fell short of'} ${needed} ${noun}`;
}

function totalReason(leg: BetLeg, points: number): string {
  const line = leg.line ?? 0;
  const scored = count(points, scoringUnit(leg));
  if (leg.result === 'push') return `Exactly ${scored}`;
  return leg.side === 'over'
    ? `${scored}, and you needed ${firstOver(line)}`
    : `${scored}, and you needed ${lastUnder(line)} or fewer`;
}

function winnerReason(leg: BetLeg, game: ScoredGame, homeScore: number, awayScore: number): string {
  const [mine, theirs] = leg.side === 'home' ? [game.home, game.away] : [game.away, game.home];
  const lead = leg.side === 'home' ? homeScore - awayScore : awayScore - homeScore;
  const score = `${Math.max(homeScore, awayScore)}-${Math.min(homeScore, awayScore)}`;
  const line = leg.marketKind === 'spread' ? (leg.line ?? 0) : 0;
  if (leg.result === 'push') return lead === 0 ? `It ended level, ${score}` : `Decided by exactly ${Math.abs(lead)}`;
  if (line === 0)
    return lead === 0 ? `It ended level, ${score}` : `${mine.name} ${lead > 0 ? 'won' : 'lost'}, ${score}`;
  if (line > 0) {
    const given = `and you had ${count(line, scoringUnit(leg))}`;
    if (lead === 0) return `It ended level, ${given}`;
    return `${mine.name} ${lead > 0 ? 'won' : 'lost'} by ${Math.abs(lead)}, ${given}`;
  }
  const needed = firstOver(-line);
  if (lead === 0) return `It ended level, and you needed ${mine.name} by ${needed}`;
  return lead > 0
    ? `${mine.name} by ${lead}, and you needed ${needed}`
    : `${theirs.name} by ${-lead}, and you needed ${mine.name} by ${needed}`;
}

/** no full stop: it may stand alone or in a longer line. `game`: its final copy, or null when it is not known */
export function legReason(leg: BetLeg, game: ScoredGame | null): string {
  if (leg.result === 'open') return RESULT_WORDS.open;
  const isCalledOff = game?.state === 'canceled' || game?.state === 'postponed';
  if (leg.result === 'void' && isCalledOff) return `${leg.gameLabel} was ${game.state}`;
  if (leg.marketKind === 'playerProp') return propReason(leg);
  if (leg.result === 'void')
    return leg.phase === 'live' ? 'Placed after the score, so it was called off' : RESULT_WORDS.void;
  if (!game || game.homeScore === null || game.awayScore === null) return RESULT_WORDS[leg.result];
  if (gradeLeg(leg, {...game, players: null}) !== leg.result) return RESULT_WORDS[leg.result];
  if (leg.marketKind === 'total') return totalReason(leg, game.homeScore + game.awayScore);
  return winnerReason(leg, game, game.homeScore, game.awayScore);
}

/** a settled bet's line. A lost parlay names the leg that sank it, the first one in the ticket's order. */
export function betReason(bet: Pick<Bet, 'legs' | 'status'>, gameById: (gameId: string) => ScoredGame | null): string {
  if (bet.status === 'rejected') return 'The line locked before your bet was in';
  const reasonOf = (leg: BetLeg) => legReason(leg, gameById(leg.gameId));
  if (bet.legs.length === 1) return reasonOf(bet.legs[0]);
  const won = bet.legs.filter((leg) => leg.result === 'won').length;
  if (bet.status === 'won')
    return won === bet.legs.length
      ? won === 2
        ? 'Both legs hit'
        : `All ${won} legs hit`
      : `${won} of ${bet.legs.length} legs hit, and the rest dropped off the ticket`;
  const sunkBy = bet.legs.find((leg) => leg.result === 'lost');
  if (!sunkBy) return bet.status === 'push' ? 'No leg won and none lost' : 'Every leg was called off';
  return `${won} of ${bet.legs.length} legs hit. ${reasonOf(sunkBy)}`;
}

/** how a pick stands on the score right now; null when the score can't say (a player prop, no score yet) */
export function legStandingNow(leg: BetLeg, game: ScoredGame): string | null {
  const margin = legMargin(leg, {...game, state: 'final', players: null});
  if (margin === null || game.homeScore === null || game.awayScore === null) return null;
  if (leg.marketKind === 'total') {
    const points = game.homeScore + game.awayScore;
    const line = leg.line ?? 0;
    const unit = scoringUnit(leg);
    if (leg.side === 'over')
      return margin > 0
        ? `Over, with ${count(points, unit)}`
        : `Needs ${count(firstOver(line) - points, `more ${unit}`)}`;
    if (margin < 0) return `Went over, with ${count(points, unit)}`;
    return margin === 0 ? 'On the number' : `Room for ${count(lastUnder(line) - points, `more ${unit}`)}`;
  }
  if (leg.marketKind === 'moneyline')
    return margin === 0 ? 'Level' : `${margin > 0 ? 'Ahead' : 'Behind'} by ${Math.abs(margin)}`;
  return margin === 0 ? 'On the number' : `${margin > 0 ? 'Covering' : 'Short'} by ${Math.abs(margin)}`;
}
