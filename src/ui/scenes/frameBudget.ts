/* Steps a scene's quality down when its frames run slow, measured, not guessed from the phone's name. Two steps, never
   back up (going back and forth would show). The stage lowers the resolution on its own as well. */
export type Quality = 'full' | 'lighter' | 'lightest';
const STEPS: readonly Quality[] = ['full', 'lighter', 'lightest'];
/** at 60 fps a frame is 16.7 ms: past 20 on average, frames are being dropped */
const SLOW_FRAME_MS = 20;
const FRAMES_PER_LOOK = 24;

export function createFrameBudget(onLower: (quality: Quality) => void) {
  let step = 0;
  let frames = 0;
  let total = 0;
  return {
    get quality() {
      return STEPS[step];
    },
    /** call once per frame of continuous motion; `deltaMilliseconds` as the stage gives it */
    measure(deltaMilliseconds: number) {
      if (step === STEPS.length - 1) return;
      frames += 1;
      total += deltaMilliseconds;
      if (frames < FRAMES_PER_LOOK) return;
      const average = total / frames;
      frames = total = 0;
      if (average > SLOW_FRAME_MS) onLower(STEPS[++step]);
    },
  };
}
