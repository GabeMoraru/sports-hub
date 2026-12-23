/* Odds math. Payouts are worked out exactly (whole-number fractions, no floating point) and rounded down to a whole
   chip: rounding to the nearest one would hand out a free chip on heavy favorites, bet after bet. */
import type {AmericanPrice} from './types.ts';

export const BOOST_PERCENT = 30;
/** a boost pays on the first chips of the stake only */
export const BOOST_STAKE_LIMIT = 100;
/** the longest price a boost takes */
export const BOOST_LONGEST_PRICE = 200;
/** the most one bet can pay, as every sportsbook has: keeps one lottery ticket from drowning out a season's profits */
export const MAX_PAYOUT = 1_000_000;
const LONGEST_PRICE = 100_000;

export function isValidPrice(price: unknown): price is AmericanPrice {
  return Number.isInteger(price) && Math.abs(price as number) >= 100 && Math.abs(price as number) <= LONGEST_PRICE;
}

function assertPrice(price: AmericanPrice): void {
  if (!isValidPrice(price)) throw new Error(`Not an American price: ${price}`);
}

/** what one chip pays, stake included, as a fraction: -110 is 210/110 */
function payoutFraction(price: AmericanPrice): [numerator: number, denominator: number] {
  assertPrice(price);
  return price > 0 ? [price + 100, 100] : [100 - price, -price];
}

/** -110 is 1.909, +150 is 2.5 */
export function toDecimal(price: AmericanPrice): number {
  const [numerator, denominator] = payoutFraction(price);
  return numerator / denominator;
}

/** the nearest American price that pays no more than the decimal one */
export function toAmerican(decimal: number): AmericanPrice {
  if (!(decimal > 1)) throw new Error(`Not a decimal price: ${decimal}`);
  // the small nudge undoes floating point (1.909090… must read -110, not -111)
  const price = decimal >= 2 ? Math.floor((decimal - 1) * 100 + 1e-6) : -Math.ceil(100 / (decimal - 1) - 1e-6);
  return price === -100 ? 100 : price;
}

/** -110 and +110 as bettors compare them: which one pays more */
export function isSameOrBetterPrice(price: AmericanPrice, than: AmericanPrice): boolean {
  const [numerator, denominator] = payoutFraction(price);
  const [otherNumerator, otherDenominator] = payoutFraction(than);
  return numerator * otherDenominator >= otherNumerator * denominator;
}

export function parlayDecimal(prices: readonly AmericanPrice[]): number {
  return prices.reduce((product, price) => product * toDecimal(price), 1);
}

/** a parlay's price as one number: -110 with -110 is +264 */
export function parlayPrice(prices: readonly AmericanPrice[]): AmericanPrice {
  return prices.length === 1 ? prices[0] : toAmerican(parlayDecimal(prices));
}

/** what a bet is priced by. A same game parlay has one price for its legs together: they are not worth their product. */
export interface PricedBet<Leg extends {price: AmericanPrice} = {price: AmericanPrice}> {
  legs: readonly Leg[];
  sameGamePrice?: AmericanPrice;
}
/** The prices a bet multiplies, by the legs that count. Once a leg of a same game parlay has dropped out, the other stands
    at its own. */
export function pricesOf({legs, sameGamePrice}: PricedBet, counted: PricedBet['legs'] = legs): AmericanPrice[] {
  if (sameGamePrice !== undefined && counted.length === legs.length) return [sameGamePrice];
  return counted.map((leg) => leg.price);
}
/** the same as one number */
export const priceOf = (bet: PricedBet, counted?: PricedBet['legs']): AmericanPrice =>
  parlayPrice(pricesOf(bet, counted));

/** the chance the price stands for, the house's cut included: -110 is 0.524 */
export function impliedChance(price: AmericanPrice): number {
  return 1 / toDecimal(price);
}

/** the chance with the house's cut taken out, from both sides' prices */
export function fairChance(price: AmericanPrice, otherSidePrice: AmericanPrice): number {
  const chance = impliedChance(price);
  return chance / (chance + impliedChance(otherSidePrice));
}

/** what a winning bet pays, stake included. No prices left (every leg pushed) pays the stake back. */
export function payoutOf(stake: number, prices: readonly AmericanPrice[], boostPercent = 0): number {
  if (!Number.isSafeInteger(stake) || stake < 0) throw new Error(`Not a stake: ${stake}`);
  if (!Number.isInteger(boostPercent) || boostPercent < 0) throw new Error(`Not a boost: ${boostPercent}`);
  let numerator = 1n;
  let denominator = 1n;
  for (const price of prices) {
    const [legNumerator, legDenominator] = payoutFraction(price);
    numerator *= BigInt(legNumerator);
    denominator *= BigInt(legDenominator);
  }
  // the boost, as extra stake that only earns profit
  const earningHundredths = BigInt(stake) * 100n + BigInt(Math.min(stake, BOOST_STAKE_LIMIT) * boostPercent);
  const profit = ((numerator - denominator) * earningHundredths) / (denominator * 100n);
  const payout = BigInt(stake) + profit;
  return payout > BigInt(MAX_PAYOUT) ? Math.max(MAX_PAYOUT, stake) : Number(payout);
}

export function profitOf(stake: number, prices: readonly AmericanPrice[], boostPercent = 0): number {
  return payoutOf(stake, prices, boostPercent) - stake;
}

/** may this slip take a boost: a single at +200 or shorter */
export function isBoostable(prices: readonly AmericanPrice[]): boolean {
  return prices.length === 1 && isValidPrice(prices[0]) && prices[0] <= BOOST_LONGEST_PRICE;
}

/** "+150", "-110" */
export function formatPrice(price: AmericanPrice): string {
  return price > 0 ? `+${price}` : String(price);
}

/** a spread as it is written: "+3.5", "-7", "PK" */
export function formatSpread(line: number): string {
  if (line === 0) return 'PK';
  return line > 0 ? `+${line}` : String(line);
}
