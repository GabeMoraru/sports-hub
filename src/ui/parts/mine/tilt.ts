/* The phone's tilt, for the light on the trophies. iPhones ask the person first, and only from a tap; elsewhere the
   sensor just reports, or there is none. */
type AskingOrientation = typeof DeviceOrientationEvent & {requestPermission?: () => Promise<'granted' | 'denied'>};

const orientation = () =>
  'DeviceOrientationEvent' in window ? (window.DeviceOrientationEvent as AskingOrientation) : undefined;

export const mustAskForTilt = () => typeof orientation()?.requestPermission === 'function';

/** call from a tap */
export async function askForTilt(): Promise<boolean> {
  try {
    return (await orientation()?.requestPermission?.()) === 'granted';
  } catch (error) {
    console.warn('The motion permission could not be asked', error);
    return false;
  }
}

/** degrees away from how the phone was held that count as all the way over */
const FULL_TILT = 26;
/** how fast a new way of holding it becomes level, per reading */
const SETTLE = 0.01;

/** hears how far the phone leans from how it is being held, -1 to 1 each way */
export function followTilt(hear: (x: number, y: number) => void): () => void {
  let level: {beta: number; gamma: number} | null = null;
  const clamp = (degrees: number) => Math.min(1, Math.max(-1, degrees / FULL_TILT));
  const listen = ({beta, gamma}: DeviceOrientationEvent) => {
    if (beta === null || gamma === null) return;
    level ??= {beta, gamma};
    level.beta += (beta - level.beta) * SETTLE;
    level.gamma += (gamma - level.gamma) * SETTLE;
    hear(clamp(gamma - level.gamma), clamp(level.beta - beta));
  };
  addEventListener('deviceorientation', listen);
  return () => removeEventListener('deviceorientation', listen);
}
