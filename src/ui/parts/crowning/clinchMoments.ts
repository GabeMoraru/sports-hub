/* When each thing of the clinch happens (ClinchShow.svelte), in ms from its start, and the way a flap and its lamps take
   across the bracket. Plain values. */
import type {Point} from '../table/bracketLayout.ts';

const START_MS = 450;
const SEED_MS = 165;
/** the last seed's flap has landed, and my own is still missing */
const HELD_MS = 420;
/** mine is read, large, before it falls */
const READ_MS = 640;
export const DROP_MS = 300;
export const TRAVEL_MS = 780;
export const LAMP_MS = 36;
/** the route is lit; whom I play is still unknown */
const LAST_HOLD_MS = 280;
/** its flap riffles, then locks */
export const LOCK_MS = 560;

export interface ClinchMoments {
  /** the other seeds go up one by one, from here */
  firstSeed: number;
  /** my flap shows, over the bracket */
  mine: number;
  /** it leaves for its slot */
  leaves: number;
  lands: number;
  /** the first lamp ahead of me */
  route: number;
  rival: number;
  locks: number;
}
/** `others`: seeds that go up before mine; 0 for a round won, where only my flap moves. `lamps`: on the way to the cup */
export function clinchMoments(isFirstRound: boolean, others: number, lamps: number): ClinchMoments {
  const mine = isFirstRound ? START_MS + others * SEED_MS + HELD_MS : 0;
  const leaves = isFirstRound ? mine + READ_MS : START_MS;
  const lands = leaves + (isFirstRound ? DROP_MS : TRAVEL_MS);
  const route = lands + 90;
  const rival = route + lamps * LAMP_MS + LAST_HOLD_MS;
  return {firstSeed: START_MS, mine, leaves, lands, route, rival, locks: rival + LOCK_MS};
}
export const seedMoment = (moments: ClinchMoments, order: number) => moments.firstSeed + order * SEED_MS;

const lengthOf = ([x, y]: Point, [toX, toY]: Point) => Math.hypot(toX - x, toY - y);
/** how far along a line each of its corners is, 0 to 1 */
export function sharesOf(corners: readonly Point[]): number[] {
  let sum = 0;
  const sums = corners.map((corner, index) => (sum += index ? lengthOf(corners[index - 1], corner) : 0));
  return sums.map((one) => (sum ? one / sum : 0));
}
/** lamps along a line, `gap` apart, clear of both its ends */
export function lampsAlong(corners: readonly Point[], gap: number): Point[] {
  const shares = sharesOf(corners);
  const length = corners.reduce((sum, one, index) => sum + (index ? lengthOf(corners[index - 1], one) : 0), 0);
  const lamps = Math.max(1, Math.floor(length / gap));
  return Array.from({length: lamps}, (_, lamp): Point => {
    const share = (lamp + 0.5) / lamps;
    const end = shares.findIndex((one, index) => index > 0 && one >= share);
    const [from, to] = [corners[end - 1], corners[end]];
    const part = (share - shares[end - 1]) / (shares[end] - shares[end - 1]);
    return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part];
  });
}
