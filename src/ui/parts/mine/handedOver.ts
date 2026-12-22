/* The cup on its way from the crowning to the trophy case: how it stood when it was picked up, so the case can take it from
   there. One at a time, taken once. */
import type {CupLeft} from '../../scenes/crowning.ts';

export interface HandedOver extends CupLeft {
  seasonId: string;
}
let cup: HandedOver | null = null;
export const handOver = (left: HandedOver) => void (cup = left);
export function takeHandedOver(): HandedOver | null {
  const taken = cup;
  cup = null;
  return taken;
}
