/* How each runner moves: along the lane like something with weight, then over the others into a new place. No three.js:
   plain numbers, stepped by the scene. */

export interface RunnerTarget {
  /** where the nose belongs, in units across the track */
  x: number;
  /** which lane, 0 the first */
  lane: number;
  /** the number the plaque counts to */
  figure: number;
}
export interface RunnerBody extends RunnerTarget {
  speed: number;
  laneNow: number;
  figureNow: number;
  /** 0 to 1 through the change of lane, over the others or under them */
  hop: number;
  isOvertaking: boolean;
  /** 1 as it lands in a better place, gone in a moment */
  glow: number;
}

/** a heavy thing on a good rail: quick off, one small overshoot */
const SPRING = {stiffness: 58, damping: 11.5};
/** numbers and runs come first, the places after */
const HOP = {waits: 0.42, takes: 0.62, quickWaits: 0.1, quickTakes: 0.4, apart: 0.035};
const STEP_SECONDS = 1 / 120;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export function createRunner(start: RunnerTarget) {
  const body: RunnerBody = {
    ...start,
    speed: 0,
    laneNow: start.lane,
    figureNow: start.figure,
    hop: 0,
    isOvertaking: false,
    glow: 0,
  };
  let laneFrom = start.lane;
  let hopStartsIn = 0;
  let hopTakes = HOP.takes;
  let hopAge = Infinity;

  return {
    body,
    aim(next: RunnerTarget, isQuick: boolean) {
      if (next.lane !== body.lane) {
        laneFrom = body.laneNow;
        body.isOvertaking = next.lane < laneFrom;
        hopTakes = isQuick ? HOP.quickTakes : HOP.takes;
        // whoever goes up leaves in turn, the leader last: every pass can be seen
        hopStartsIn = (isQuick ? HOP.quickWaits : HOP.waits) + (isQuick ? 0 : Math.min(12, next.lane) * HOP.apart);
        hopAge = 0;
      }
      Object.assign(body, next);
    },
    /** at rest where it belongs */
    settle() {
      Object.assign(body, {speed: 0, laneNow: body.lane, figureNow: body.figure, hop: 0, glow: 0});
      hopAge = Infinity;
      return body;
    },
    /** `along`: the nose now. Returns whether it still moves. */
    step(seconds: number, along: {x: number}): boolean {
      for (let left = seconds; left > 0; left -= STEP_SECONDS) {
        const step = Math.min(left, STEP_SECONDS);
        body.speed += (SPRING.stiffness * (body.x - along.x) - SPRING.damping * body.speed) * step;
        along.x += body.speed * step;
      }
      const isRunning = Math.abs(body.x - along.x) > 0.15 || Math.abs(body.speed) > 0.6;
      if (!isRunning) {
        along.x = body.x;
        body.speed = 0;
      }
      const gap = body.figure - body.figureNow;
      body.figureNow = Math.abs(gap) < 0.6 ? body.figure : body.figureNow + gap * (1 - Math.exp(-seconds * 8));

      if (hopAge < Infinity) {
        hopAge += seconds;
        const share = Math.max(0, Math.min(1, (hopAge - hopStartsIn) / hopTakes));
        body.hop = share;
        body.laneNow = laneFrom + (body.lane - laneFrom) * easeInOut(share);
        if (share === 1) {
          hopAge = Infinity;
          body.hop = 0;
          if (body.isOvertaking) body.glow = 1;
        }
      }
      body.glow = body.glow < 0.01 ? 0 : body.glow * Math.exp(-seconds * 4.5);
      return isRunning || hopAge < Infinity || body.figureNow !== body.figure || body.glow > 0;
    },
  };
}
export type RunnerMotion = ReturnType<typeof createRunner>;
