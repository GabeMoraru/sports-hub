/* The chips of a payout on their way to the counter, exactly the amount in 100s, 25s and 5s. A nod is cut into neat
   stacks, a payday is poured from behind the board and knocks on the ticket as it comes, and an event bursts out of the
   wall. Like chipToss.ts, every path is worked out before the first frame: cheap to draw, the same at any frame rate,
   and always ending in the same heap. */
import {Quaternion, Vector3} from 'three';
import type {WinSize} from '../../model/winSize.ts';
import {CHIP_HEIGHT, CHIP_RADIUS, CHIP_WORTHS, type ChipBody, type ChipWorth} from './betChips.ts';
import {createHeap} from './chipToss.ts';
import {BURST_AFTER_MS} from './payoutTiming.ts';

/** the most chips drawn; a payout past 100 times this is a full counter, and its number says the rest */
export const MOST_CHIPS = 160;
/** a win is paid in smaller change until there are this many, the big ones to fill the counter */
const FEWEST: Record<WinSize, number> = {nod: 5, payday: 34, event: 105};
/** but never all of it: this share of the 100s, and this many 25s, stay as they are */
const KEPT = {hundreds: 0.35, quarters: 4};
/** places tried for each chip of a heap */
const PLACES = 5;
const GRAVITY: Record<WinSize, number> = {nod: 62, payday: 52, event: 36};
const BOUNCE_SECONDS = 0.26;
const BOUNCE_HEIGHT = {nod: 0.12, payday: 0.34, event: 0.4};

/** the amount in chips, to the last 5: as few as it takes, then broken into change until there are `fewest` */
export function changeFor(chips: number, fewest: number): ChipWorth[] {
  const count: Record<ChipWorth, number> = {100: 0, 25: 0, 5: 0};
  let left = chips;
  for (const worth of CHIP_WORTHS) {
    count[worth] = Math.floor(left / worth);
    left -= count[worth] * worth;
  }
  const keptHundreds = Math.floor(count[100] * KEPT.hundreds);
  const total = () => count[100] + count[25] + count[5];
  for (let turn = 0; total() < fewest; turn++) {
    if (count[100] > keptHundreds && (turn % 3 < 2 || count[25] <= KEPT.quarters)) {
      count[100] -= 1;
      count[25] += 4;
    } else if (count[25] > KEPT.quarters) {
      count[25] -= 1;
      count[5] += 5;
    } else break;
  }
  return CHIP_WORTHS.flatMap((worth) => Array<ChipWorth>(count[worth]).fill(worth)).slice(0, MOST_CHIPS);
}

/** one stretch of free fall. `up`: the speed it starts with */
interface Flight {
  from: Vector3;
  to: Vector3;
  up: number;
  startsAt: number;
  endsAt: number;
  /** swings this far toward the room on the way */
  outward: number;
}
interface PouredChip {
  body: ChipBody;
  flights: Flight[];
  restTurn: Quaternion;
  spinAxis: Vector3;
  spin: number;
}

export interface PourPlace {
  /** the top of the view, in units over the counter */
  top: number;
  halfWidth: number;
  /** the ticket's upper edge, which some of a payday's chips strike */
  ledge: number;
  /** where on the wall an event bursts from */
  burst: {x: number; y: number};
}

/** `size`: how it is paid; `random`: the same dice give the same pour */
export function createPour(chips: number, size: WinSize, place: PourPlace, random: () => number) {
  const gravity = GRAVITY[size];
  const between = (from: number, to: number) => from + (to - from) * random();
  const heap = createHeap(random);
  const worths = changeFor(chips, FEWEST[size]);

  function flight(from: Vector3, to: Vector3, up: number, startsAt: number, outward = 0): Flight {
    const drop = Math.max(-(up * up) / (2 * gravity) + 0.01, from.y - to.y);
    return {
      from,
      to,
      up,
      startsAt,
      endsAt: startsAt + (up + Math.sqrt(up * up + 2 * gravity * drop)) / gravity,
      outward,
    };
  }

  /** neat stacks, one per worth, the way a dealer cuts them out */
  function cutStacks(): PouredChip[] {
    const kinds = CHIP_WORTHS.filter((worth) => worths.includes(worth));
    const height = new Map<ChipWorth, number>();
    return worths.map((worth, index) => {
      const inStack = height.get(worth) ?? 0;
      height.set(worth, inStack + 1);
      const x = (kinds.indexOf(worth) - (kinds.length - 1) / 2) * (CHIP_RADIUS * 2 + 0.22);
      const rest = new Vector3(
        x + Math.sin(index * 7.3) * 0.05,
        CHIP_HEIGHT * (inStack + 0.5),
        3.1 + Math.sin(index * 4.1) * 0.05,
      );
      const from = new Vector3(x + 1.6, rest.y + 7, 0.6);
      return {
        body: {worth, position: from.clone(), rotation: new Quaternion()},
        flights: [flight(from, rest, -10, index * 0.075)],
        restTurn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.sin(index * 2.4) * 0.4),
        spinAxis: new Vector3(0.9, 0.2, -0.4).normalize(),
        spin: 7,
      };
    });
  }

  /** more of them toward the middle: a heap, not a carpet */
  const placeInHeap = (halfWidth: number) => ({
    x: (random() + random() - 1) * halfWidth,
    z: between(1.7, size === 'event' ? 5.4 : 4.6),
  });
  function heapUp(): PouredChip[] {
    const isEvent = size === 'event';
    // shuffled, so no worth comes all at once
    const order = worths.map((worth) => ({worth, at: random()})).sort((a, b) => a.at - b.at);
    const pourSeconds = isEvent ? 0.95 : 0.55;
    return order.map(({worth}, index) => {
      const {rest, restTurn} = heap.layLowest(Array.from({length: PLACES}, () => placeInHeap(isEvent ? 5.5 : 3.9)));
      const along = index / order.length;
      let flights: Flight[];
      if (isEvent) {
        // the first ones out are the hardest thrown
        const startsAt = BURST_AFTER_MS / 1000 + along ** 1.7 * pourSeconds + random() * 0.05;
        const from = new Vector3(place.burst.x + between(-4.6, 4.6), place.burst.y + between(-2.6, 2.4), 0.3);
        const highest = Math.sqrt(2 * gravity * Math.max(1, place.top - from.y));
        flights = [flight(from, rest, between(0.25, 1.02) * highest, startsAt, random() < 0.4 ? between(3, 8) : 0)];
      } else {
        const startsAt = along * pourSeconds + random() * 0.06;
        const from = new Vector3(between(-0.75, 0.75) * place.halfWidth, place.top + between(1, 3), 0.8);
        if (index % 3 === 0) {
          const knock = new Vector3(from.x + between(-0.6, 0.6), place.ledge + CHIP_RADIUS * 0.4, 0.9);
          const falling = flight(from, knock, -14, startsAt);
          flights = [falling, flight(knock, rest, between(5, 11), falling.endsAt)];
        } else flights = [flight(from, rest, -14, startsAt, between(0, 2))];
      }
      return {
        body: {worth, position: flights[0].from.clone(), rotation: new Quaternion()},
        flights,
        restTurn,
        spinAxis: new Vector3(between(-1, 1), between(-0.3, 0.3), between(-0.4, 0.4)).normalize(),
        spin: between(6, 13),
      };
    });
  }

  const poured = size === 'nod' ? cutStacks() : heapUp();
  const landsAt = ({flights}: PouredChip) => flights[flights.length - 1].endsAt;
  const turn = new Quaternion();

  function pose({body, flights, restTurn, spinAxis, spin}: PouredChip, time: number) {
    const {position, rotation} = body;
    const last = flights[flights.length - 1];
    if (time >= last.endsAt) {
      position.copy(last.to);
      rotation.copy(restTurn);
      const bounce = (time - last.endsAt) / BOUNCE_SECONDS;
      if (bounce < 1) position.y += Math.abs(Math.sin(bounce * Math.PI * 2)) * BOUNCE_HEIGHT[size] * (1 - bounce) ** 2;
      return;
    }
    const now = flights.find((one) => time < one.endsAt)!;
    const since = Math.max(0, time - now.startsAt);
    const along = since / (now.endsAt - now.startsAt);
    position.lerpVectors(now.from, now.to, along);
    position.y = now.from.y + now.up * since - (gravity / 2) * since * since;
    position.z += Math.sin(along * Math.PI) * now.outward;
    turn.setFromAxisAngle(spinAxis, (time - flights[0].startsAt) * spin);
    // the last of the tumble comes round to how it will lie
    rotation.slerpQuaternions(turn, restTurn, now === last ? Math.max(0, (along - 0.55) / 0.45) ** 2 : 0);
  }

  const bodies = poured.map(({body}) => body);
  const flying: ChipBody[] = [];
  return {
    settledAt: Math.max(...poured.map(landsAt)) + BOUNCE_SECONDS,
    /** every chip that has set out, where it is at `time`; Infinity: the heap at rest */
    at(time: number): readonly ChipBody[] {
      flying.length = 0;
      for (const chip of poured) {
        if (time < chip.flights[0].startsAt) continue;
        pose(chip, time);
        flying.push(chip.body);
      }
      return flying;
    },
    bodies,
  };
}
export type Pour = ReturnType<typeof createPour>;
