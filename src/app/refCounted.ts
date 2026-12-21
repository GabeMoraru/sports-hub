/* One watch shared by everyone who asks for the same key: started by the first, stopped by the last release. */
import type {Stop} from './clubSource.ts';

export function refCounted(start: (key: string) => Stop) {
  const running = new Map<string, {count: number; stop: Stop}>();
  return {
    keys: () => [...running.keys()],
    hold(key: string): Stop {
      let entry = running.get(key);
      if (!entry) running.set(key, (entry = {count: 0, stop: start(key)}));
      entry.count++;
      let released = false;
      return () => {
        if (released || running.get(key) !== entry) return;
        released = true;
        if (--entry.count > 0) return;
        running.delete(key);
        entry.stop();
      };
    },
    stopAll() {
      for (const {stop} of running.values()) stop();
      running.clear();
    },
  };
}
