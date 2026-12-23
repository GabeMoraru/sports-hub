/* What a ticket says, in the words and numbers it prints: from a placed bet, or from a slip still being filled. */
import {formatPrice, formatSpread, priceOf} from '../../model/odds.ts';
import {signed} from './figures.ts';
import type {SlipView} from '../../app/betSlip.svelte.ts';
import type {Bet, MarketKind, SelectionSide} from '../../model/types.ts';

export type TicketState = 'draft' | 'pending' | 'open' | 'won' | 'lost' | 'push' | 'void';

export interface TicketPrint {
  /** the big line: "Chiefs -3.5", "3-leg parlay" */
  pick: string;
  price: string;
  /** under it: "Spread, NE @ KC", or a parlay's picks */
  detail: string;
  /** two picks from one game: printed under each other, bracketed to the game */
  sameGame?: {picks: string[]; gameLabel: string};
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
  /** ink that isn't an ending: "PLACED" */
  stamp?: string;
}

export const STAMPS: Partial<Record<TicketState, string>> = {won: 'WON', push: 'PUSH', void: 'VOID'};

/** How wide a figure is printed, in ems of its size. Both are set as large as they, and a stamp between them, have room for
    (Ticket.svelte, TicketStamp.svelte). */
export function widthInEms(chips: number): number {
  const digits = String(chips).length;
  return digits * 0.52 + Math.floor((digits - 1) / 3) * 0.26;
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

/** the one name of a live bet the book has not placed yet, wherever it shows */
export const HELD_WORDS = 'Held, not placed yet';

/** what a ticket's money says on one line: "150 to win 132" while it can win, then the profit: "+132, paid 282" */
export function moneyOf({state, stake, figure}: Pick<TicketPrint, 'state' | 'stake' | 'figure'>): string {
  const chips = (count: number) => count.toLocaleString('en-US');
  if (state === 'won') return `${signed(figure - stake)}, paid ${chips(figure)}`;
  if (state === 'lost') return signed(-stake);
  if (state === 'push' || state === 'void') return `${chips(stake)} returned`;
  return `${chips(stake)} to win ${chips(figure)}`;
}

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
export const serialOf = ({id}: Pick<Bet, 'id'>) => 'No. ' + id.replace(/\W/g, '').slice(-6).toUpperCase();

/** "3-leg parlay", "Same game parlay" */
export const parlayName = (legs: number, isSameGame: boolean) =>
  isSameGame ? 'Same game parlay' : `${legs}-leg parlay`;
const GROUP_PARLAY = 'Group parlay';
/** a bet's big line: its pick, or what kind of parlay it is */
export const nameOf = ({legs, sameGamePrice, groupParlay}: Pick<Bet, 'legs' | 'sameGamePrice' | 'groupParlay'>) =>
  groupParlay ? GROUP_PARLAY : legs.length === 1 ? legs[0].label : parlayName(legs.length, sameGamePrice !== undefined);

/** a bet of mine, or another member's once its stake may be seen */
export function printOfBet(
  bet: Pick<Bet, 'id' | 'legs' | 'sameGamePrice' | 'groupParlay' | 'stake' | 'payout' | 'status'>,
): TicketPrint {
  const [first] = bet.legs;
  if (!first) throw new Error(`Bet ${bet.id} has no legs`);
  const state = stateOfBet(bet);
  const isParlay = bet.legs.length > 1;
  return {
    pick: nameOf(bet),
    price: formatPrice(priceOf(bet)),
    detail: isParlay ? bet.legs.map((leg) => leg.label).join(', ') : detailOf(first.marketKind, first.gameLabel),
    sameGame:
      bet.sameGamePrice === undefined
        ? undefined
        : {picks: bet.legs.map((leg) => leg.label), gameLabel: first.gameLabel},
    serial: serialOf(bet),
    code: isParlay ? String(bet.legs.length) : codeOf(first.marketKind, first.side),
    stake: bet.stake,
    figure: figureOf(bet, state),
    figureLabel: FIGURE_LABELS[state],
    state,
  };
}

/** the slip's ticket the moment the book took it: that bet's own numbers, whatever has become of it since */
export const printOfPlaced = (bet: Bet): TicketPrint => ({
  ...printOfBet({...bet, status: 'open'}),
  serial: 'Placed',
  state: 'draft',
  stamp: 'PLACED',
});

/** "-3.5 -110": a pick's numbers as one line, for "was …" */
export const numbersOf = (kind: MarketKind, line: number | null, price: number) =>
  [line === null ? '' : kind === 'spread' ? formatSpread(line) : String(line), formatPrice(price)]
    .filter(Boolean)
    .join(' ');

/** a market's kind is in its id, so a line that has been taken down still says what it was */
export const kindOfMarket = (marketId: string) => marketId.split(':')[1] as MarketKind;

/** the slip as the ticket it would print */
export function printOfSlip(view: SlipView): TicketPrint | null {
  const [first] = view.picks;
  if (!first) return null;
  const kind = kindOfMarket(first.marketId);
  const isParlay = view.mode === 'parlay';
  const isSingle = view.picks.length === 1;
  const isMoved = isSingle && !!first.change;
  return {
    pick: isSingle
      ? first.label
      : isParlay
        ? view.isGroupParlay
          ? GROUP_PARLAY
          : parlayName(view.picks.length, view.isSameGame)
        : `${view.picks.length} single bets`,
    price: isSingle ? formatPrice(first.price) : view.parlayPrice === null ? '' : formatPrice(view.parlayPrice),
    detail: isSingle ? detailOf(kind, first.gameLabel) : view.picks.map((pick) => pick.label).join(', '),
    sameGame: view.isSameGame ? {picks: view.picks.map((pick) => pick.label), gameLabel: first.gameLabel} : undefined,
    previousPrice: isMoved ? numbersOf(kind, first.change!.line, first.change!.price) : undefined,
    serial: view.phase === 'accepted' ? 'Placed' : 'Not placed',
    code: isSingle ? codeOf(kind, first.side) : String(view.picks.length),
    stake: view.totalStake,
    figure: view.toWin,
    figureLabel: 'To win',
    state: 'draft',
    stamp: view.phase === 'accepted' ? 'PLACED' : undefined,
  };
}
