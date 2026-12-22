/* The time, for something that counts down on screen: call it while a component is being made. Paced, so tests can hold
   it still. */
import {serverNow} from '../../../app/clock.svelte.ts';
import {afterPaced} from '../../../kit/pace.svelte.ts';

export function createTicker(everyMilliseconds: number) {
  let now = $state(serverNow());
  $effect(() => {
    let cancel = () => {};
    const tick = () => {
      now = serverNow();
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
