/* What a flap can show, and what it turns through on the way. Plain values: FlapCard.svelte draws them. */
import {formatPrice, formatSpread} from '../../model/odds.ts';
import type {Market, Selection} from '../../model/types.ts';

/** upper: the line, with a small prefix ("O", "U"); lower: the price. A face with no upper shows its lower alone. */
export interface FlapFace {
  prefix?: string;
  upper: string | null;
  lower: string;
  isPicked?: boolean;
}
export const BLANK_FACE: FlapFace = {upper: null, lower: ''};
/** one figure or word by itself; null: blank */
export const figureFace = (text: string | null): FlapFace => (text === null ? BLANK_FACE : {upper: null, lower: text});
export const isSameFace = (a: FlapFace, b: FlapFace) =>
  a.prefix === b.prefix && a.upper === b.upper && a.lower === b.lower && !!a.isPicked === !!b.isPicked;

/** a selection as its flap: "-3.5 / -110", "O 47.5 / -108", "+152", "25+ / -120" */
export function faceOfSelection(market: Pick<Market, 'kind'>, selection: Selection): FlapFace {
  const {side, line, price} = selection;
  const lower = formatPrice(price);
  if (line === null) return {upper: null, lower};
  if (market.kind === 'spread') return {upper: formatSpread(line), lower};
  // a prop offered one way reads "25+"; two ways, over and under
  if (side === 'yes') return {upper: `${Math.ceil(line)}+`, lower};
  return {prefix: side === 'under' ? 'U' : 'O', upper: String(line), lower};
}

const MOST_STEPS = 3;
/** the prices a flap riffles past between two: the real ones in between (American odds skip -99 to 99), at most three */
export function pricesBetween(from: number, to: number): number[] {
  const direction = Math.sign(to - from);
  const prices: number[] = [];
  for (let price = from + direction; direction && price !== to && prices.length < MOST_STEPS; price += direction)
    if (Math.abs(price) >= 100) prices.push(price);
  return prices;
}

/** the faces between two prices on one flap */
export function riffleFigures(from: FlapFace, to: FlapFace): FlapFace[] {
  const [before, after] = [Number(from.lower), Number(to.lower)];
  if (!before || !after) return [];
  return pricesBetween(before, after).map((price) => ({...to, isPicked: from.isPicked, lower: formatPrice(price)}));
}
