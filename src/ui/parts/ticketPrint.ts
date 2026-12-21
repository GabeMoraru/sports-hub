/* What a ticket says, in the words and numbers it prints: from a placed bet, or from a slip still being filled. */
import {formatPrice, formatSpread, parlayPrice} from '../../model/odds.ts';
import type {Bet, BetLeg, MarketKind, SelectionSide} from '../../model/types.ts';

export type TicketState = 'draft' | 'pending' | 'open' | 'won' | 'lost' | 'push' | 'void';

export interface TicketPrint {
  /** the big line: "Chiefs -3.5", "3-leg parlay" */
  pick: string;
  price: string;
  /** under it: "Spread, NE @ KC", or a parlay's picks */
  detail: string;
  /** the last price, while the ticket shows a new one */
  previousPrice?: string;
  /** the machine's line at the top */
  serial: string;
  /** printed large and faint behind the pick: S, O, U, M, P */
  code: string;
  stake: number;
  /** profit while it can still win; the whole amount paid once it has */
  figure: number;
  figureLabel: string;
  state: TicketState;
}

const KIND_NAMES: Record<MarketKind, string> = {
  spread: 'Spread',
  total: 'Total',
  moneyline: 'Moneyline',
  playerProp: 'Player prop',
};
const KIND_CODES: Record<MarketKind, string> = {spread: 'S', total: 'O', moneyline: 'M', playerProp: 'P'};
export const codeOf = (kind: MarketKind, side: SelectionSide) =>
  kind === 'total' && side === 'under' ? 'U' : KIND_CODES[kind];
export const detailOf = (kind: MarketKind, gameLabel: string) => `${KIND_NAMES[kind]}, ${gameLabel}`;

export const stateOfBet = (bet: Pick<Bet, 'status'>): TicketState => {
  if (bet.status === 'pending' || bet.status === 'oddsChanged') return 'pending';
  return bet.status === 'rejected' ? 'void' : bet.status;
};

const FIGURE_LABELS: Record<TicketState, string> = {
  draft: 'To win',
  pending: 'To win',
  open: 'To win',
  won: 'Paid',
  lost: 'Paid',
  push: 'Returned',
  void: 'Returned',
};
function figureOf(bet: Pick<Bet, 'stake' | 'payout'>, state: TicketState) {
  if (state === 'won') return bet.payout;
  if (state === 'lost') return 0;
  return state === 'push' || state === 'void' ? bet.stake : bet.payout - bet.stake;
}

/** the last six of the bet's id: enough to tell two tickets apart */
const serialOf = (bet: Pick<Bet, 'id'>) => 'No. ' + bet.id.replace(/\W/g, '').slice(-6).toUpperCase();

const priceOf = (legs: readonly BetLeg[]) =>
  formatPrice(legs.length === 1 ? legs[0].price : parlayPrice(legs.map((leg) => leg.price)));

/** a bet of mine, or another member's once its stake may be seen */
export function printOfBet(bet: Pick<Bet, 'id' | 'legs' | 'stake' | 'payout' | 'status'>): TicketPrint {
  const [first] = bet.legs;
  if (!first) throw new Error(`Bet ${bet.id} has no legs`);
  const state = stateOfBet(bet);
  const isParlay = bet.legs.length > 1;
  return {
    pick: isParlay ? `${bet.legs.length}-leg parlay` : first.label,
    price: priceOf(bet.legs),
    detail: isParlay ? bet.legs.map((leg) => leg.label).join(', ') : detailOf(first.marketKind, first.gameLabel),
    serial: serialOf(bet),
    code: isParlay ? String(bet.legs.length) : codeOf(first.marketKind, first.side),
    stake: bet.stake,
    figure: figureOf(bet, state),
    figureLabel: FIGURE_LABELS[state],
    state,
  };
}

/** "-3.5 -110": a pick's numbers as one line, for "was …" */
export const numbersOf = (kind: MarketKind, line: number | null, price: number) =>
  [line === null ? '' : kind === 'spread' ? formatSpread(line) : String(line), formatPrice(price)]
    .filter(Boolean)
    .join(' ');
