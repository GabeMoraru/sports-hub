/* App time that tests can speed up or hold still. Anything that waits on its own (a demo clip's next
   step, a bot's move, a timed hint) waits `paced(ms)`: tests set `pace.scale` (0.05 = 20× faster; 1000 = effectively
   never) so what a tap changes is the tap's own doing. Animations are sped up separately (test/support/app.js). */
export const pace = $state({scale: 1});

/** `milliseconds` of app time in real milliseconds */
export const paced = (milliseconds: number) => milliseconds * pace.scale;

/** setTimeout in app time; returns the cancel */
export function afterPaced(milliseconds: number, run: () => void): () => void {
  const timer = setTimeout(run, paced(milliseconds));
  return () => clearTimeout(timer);
}
