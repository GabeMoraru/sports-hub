/* Spring physics for Web Animations: a damped spring solved once and handed to the browser as a CSS linear() easing,
   so it runs off the main thread like any other animation and can carry a gesture's release velocity (a flick keeps
   its speed and settles, instead of restarting from rest). Use it where motion should feel physical: snaps, drags let
   go, things thrown. Reduced motion: use it through animate()/arrive() (kit/motion.ts), which stand down. */

export interface SpringOptions {
  /** pull toward the end: higher is quicker */
  stiffness?: number;
  /** friction: lower overshoots and wobbles more (critical damping is 2·√(stiffness·mass)) */
  damping?: number;
  mass?: number;
  /** starting speed in progress units per second (a release: the gesture's px/s ÷ the distance left in px) */
  velocity?: number;
}

const SIMULATION_STEP_SECONDS = 1 / 240;
const SAMPLES_PER_SECOND = 60;
const MAX_SECONDS = 3;
const cache = new Map<string, {easing: string; duration: number}>();

/** A spring from 0 to 1 as {easing, duration} for element.animate(); e.g. animate(el, frames, spring()). */
export function spring({stiffness = 380, damping = 30, mass = 1, velocity = 0}: SpringOptions = {}) {
  if (stiffness <= 0 || damping < 0 || mass <= 0) throw new Error('spring: stiffness and mass > 0, damping ≥ 0');
  const key = [stiffness, damping, mass, velocity.toFixed(2)].join();
  const cached = cache.get(key);
  if (cached) return cached;
  // x is the distance left (1 at the start, 0 at rest); progress = 1 - x
  let x = 1,
    speed = -velocity,
    seconds = 0;
  const samples = [0];
  let nextSampleAt = 1 / SAMPLES_PER_SECOND;
  while (seconds < MAX_SECONDS && !(Math.abs(x) < 5e-4 && Math.abs(speed) < 5e-3)) {
    const acceleration = (-stiffness * x - damping * speed) / mass;
    speed += acceleration * SIMULATION_STEP_SECONDS;
    x += speed * SIMULATION_STEP_SECONDS;
    seconds += SIMULATION_STEP_SECONDS;
    if (seconds >= nextSampleAt) {
      samples.push(1 - x);
      nextSampleAt += 1 / SAMPLES_PER_SECOND;
    }
  }
  samples.push(1);
  const result = {
    easing: `linear(${samples.map((progress) => +progress.toFixed(4)).join(',')})`,
    duration: Math.round(seconds * 1000),
  };
  cache.set(key, result);
  return result;
}
