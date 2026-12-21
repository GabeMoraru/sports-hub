/* The time, for something that counts down on screen: call it while a component is being made. Paced, so tests can hold
   it still. */
import {afterPaced} from '../../../kit/pace.svelte.ts';

export function createTicker(everyMilliseconds: number) {
  let now = $state(Date.now());
  $effect(() => {
    let cancel = () => {};
    const tick = () => {
      now = Date.now();
      cancel = afterPaced(everyMilliseconds, tick);
    };
    cancel = afterPaced(everyMilliseconds, tick);
    return () => cancel();
  });
  return {
    get now() {
      return now;
    },
  };
}
