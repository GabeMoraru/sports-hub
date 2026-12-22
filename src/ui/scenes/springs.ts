/* A damped spring stepped by hand, for scenes whose motion a finger may change halfway. */
export interface Spring {
  value: number;
  speed: number;
  goal: number;
}
export const spring = (value = 0): Spring => ({value, speed: 0, goal: value});
const STEP_SECONDS = 1 / 120;

/** moves a spring; true while it is still going. `isInstant` (reduced motion): straight to its goal */
export function settle(one: Spring, seconds: number, isInstant: boolean, stiffness = 130, damping = 17): boolean {
  if (isInstant) {
    one.value = one.goal;
    return false;
  }
  for (let left = seconds; left > 0; left -= STEP_SECONDS) {
    const step = Math.min(left, STEP_SECONDS);
    one.speed += ((one.goal - one.value) * stiffness - one.speed * damping) * step;
    one.value += one.speed * step;
  }
  if (Math.abs(one.goal - one.value) > 0.001 || Math.abs(one.speed) > 0.005) return true;
  one.value = one.goal;
  one.speed = 0;
  return false;
}
