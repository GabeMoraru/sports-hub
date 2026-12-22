/* Every chip I had, thrown at a wall: up from the counter, a knock against the flaps, and down into a pile. Each chip's
   whole path is worked out before the first frame, so it costs next to nothing to draw, runs the same at any frame
   rate, and always ends in the same pile (which is also the still that reduced motion shows). */
import {Quaternion, Vector3} from 'three';
import {CHIP_HEIGHT, CHIP_RADIUS, CHIP_WORTHS, rackFor, type ChipBody, type ChipWorth} from './betChips.ts';

const GRAVITY = 24;
const FEWEST = 28;
const MOST = 52;
const FIRST_THROW_SECONDS = 0.35;
const SECONDS_BETWEEN = 0.017;
const FLIGHT_SECONDS = 0.44;
const BOUNCE_SECONDS = 0.34;
const PILE = {halfWidth: 5.1, nearest: 1.7, farthest: 5};

/** the same chips in smaller change until there are enough to throw; still exactly the amount, to the last 5 */
function changeFor(chips: number): ChipWorth[] {
  const rack = rackFor(chips);
  let count = rack[100] + rack[25] + rack[5];
  while (count < FEWEST && (rack[100] || rack[25])) {
    const [big, small, into] = rack[100] ? ([100, 25, 4] as const) : ([25, 5, 5] as const);
    rack[big] -= 1;
    rack[small] += into;
    count += into - 1;
  }
  return CHIP_WORTHS.flatMap((worth) => Array<ChipWorth>(rack[worth]).fill(worth)).slice(0, MOST);
}

interface Toss {
  body: ChipBody;
  startsAt: number;
  start: Vector3;
  hit: Vector3;
  rest: Vector3;
  restTurn: Quaternion;
  hitsAt: number;
  landsAt: number;
  upwardAfterHit: number;
  spinAxis: Vector3;
  spin: number;
  force: number;
  hasStruck: boolean;
}

const UP = new Vector3(0, 1, 0);

/** the same dice every time: a throw composed once */
export function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** a pile as it grows: each call lays one more chip at (x, z), flat on the floor or leaning on what is already there */
export function createHeap(random: () => number) {
  const resting: Vector3[] = [];
  /** the highest chip one laid here would touch */
  function underneath(x: number, z: number): Vector3 | null {
    let under: Vector3 | null = null;
    for (const other of resting)
      if (Math.hypot(other.x - x, other.z - z) < CHIP_RADIUS * 1.94 && (!under || other.y > under.y)) under = other;
    return under;
  }
  const lay = (x: number, z: number): {rest: Vector3; restTurn: Quaternion} => {
    const under = underneath(x, z);
    const restTurn = new Quaternion().setFromAxisAngle(UP, random() * Math.PI * 2);
    const rest = new Vector3(x, CHIP_HEIGHT / 2, z);
    if (under) {
      const away = new Vector3(x - under.x, 0, z - under.z);
      const distance = away.length();
      const isLeaning = distance > CHIP_RADIUS;
      rest.y = under.y + CHIP_HEIGHT * (isLeaning ? 0.62 : 1);
      if (isLeaning) {
        const axis = new Vector3().crossVectors(UP, away.normalize());
        restTurn.premultiply(new Quaternion().setFromAxisAngle(axis, 0.17));
      }
    }
    resting.push(rest);
    return {rest, restTurn};
  };
  return {
    lay,
    /** on whichever of `places` the pile is lowest, the way chips slide down a heap */
    layLowest(places: readonly {x: number; z: number}[]) {
      const heightOf = ({x, z}: {x: number; z: number}) => underneath(x, z)?.y ?? 0;
      const {x, z} = places.reduce((lowest, place) => (heightOf(place) < heightOf(lowest) ? place : lowest));
      return lay(x, z);
    },
  };
}

/** `highest`: the top of what the chips aim at on the wall (z = 0, the floor at y = 0) */
export function createChipToss(chips: number, highest: number, random: () => number) {
  const between = (from: number, to: number) => from + (to - from) * random();
  const heap = createHeap(random);

  const tosses = changeFor(chips).map((worth, index): Toss => {
    // more of them toward the middle: a pile, not a carpet
    const x = ((random() + random() + random()) / 1.5 - 1) * PILE.halfWidth;
    const {rest, restTurn} = heap.lay(x, between(PILE.nearest, PILE.farthest));
    const startsAt = FIRST_THROW_SECONDS + index * SECONDS_BETWEEN + random() * 0.05;
    const hitsAt = startsAt + FLIGHT_SECONDS * between(0.92, 1.12);
    const hit = new Vector3(between(-5.2, 5.2), between(1.5, highest), CHIP_RADIUS * 0.55);
    const upwardAfterHit = between(-1, 3);
    const drop = hit.y - rest.y;
    const fallSeconds = (upwardAfterHit + Math.sqrt(upwardAfterHit ** 2 + 2 * GRAVITY * Math.max(0.1, drop))) / GRAVITY;
    return {
      body: {worth, position: new Vector3(), rotation: new Quaternion()},
      startsAt,
      hitsAt,
      landsAt: hitsAt + fallSeconds,
      start: new Vector3(between(-3.4, 3.4), -4, 15),
      hit,
      rest,
      restTurn,
      upwardAfterHit,
      spinAxis: new Vector3(between(-1, 1), between(-0.3, 0.3), between(-0.4, 0.4)).normalize(),
      spin: between(6, 13),
      force: between(0.6, 1.1),
      hasStruck: false,
    };
  });

  const turn = new Quaternion();
  function pose(toss: Toss, time: number) {
    const {position, rotation} = toss.body;
    if (time < toss.hitsAt) {
      const flight = toss.hitsAt - toss.startsAt;
      const since = Math.max(0, time - toss.startsAt);
      const along = since / flight;
      position.lerpVectors(toss.start, toss.hit, along);
      // the arc a throw makes: level with the straight line at both ends
      position.y += (GRAVITY / 2) * since * (flight - since);
      rotation.setFromAxisAngle(toss.spinAxis, (time - toss.startsAt) * toss.spin);
      return;
    }
    const since = Math.min(time, toss.landsAt) - toss.hitsAt;
    const along = since / (toss.landsAt - toss.hitsAt);
    position.lerpVectors(toss.hit, toss.rest, along);
    position.y = toss.hit.y + toss.upwardAfterHit * since - (GRAVITY / 2) * since * since;
    turn.setFromAxisAngle(toss.spinAxis, (toss.hitsAt - toss.startsAt + since) * toss.spin);
    // the last of the tumble comes round to how it will lie
    rotation.slerpQuaternions(turn, toss.restTurn, Math.max(0, (along - 0.55) / 0.45) ** 2);
    if (time < toss.landsAt) return;
    rotation.copy(toss.restTurn);
    position.copy(toss.rest);
    const bounce = (time - toss.landsAt) / BOUNCE_SECONDS;
    if (bounce < 1) position.y += Math.abs(Math.sin(bounce * Math.PI * 2)) * 0.34 * (1 - bounce) ** 2;
  }
  const firstHitAt = Math.min(...tosses.map((toss) => toss.hitsAt));
  return {
    bodies: tosses.map((toss) => toss.body),
    firstHitAt,
    settledAt: Math.max(...tosses.map((toss) => toss.landsAt)) + BOUNCE_SECONDS,
    /** places every chip at `time`; `onStrike` hears each one meet the wall, once */
    move(time: number, onStrike: (x: number, y: number, force: number) => void) {
      for (const toss of tosses) {
        pose(toss, time);
        if (!toss.hasStruck && time >= toss.hitsAt) {
          toss.hasStruck = true;
          onStrike(toss.hit.x, toss.hit.y, toss.force);
        }
      }
    },
    settle() {
      for (const toss of tosses) pose(toss, Infinity);
    },
  };
}
