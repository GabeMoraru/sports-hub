/* Everything about notifications that runs by itself, loaded once the app is up (main.ts). */
import {devicePush} from '../../kit/push.ts';
import {hub} from '../hub.svelte.ts';
import {followArrivals} from './arrive.svelte.ts';
import {followDevice} from './device.svelte.ts';

export async function startNotifications() {
  // first: a tapped notification is somebody waiting
  followArrivals();
  followDevice(
    hub.isSample
      ? (await import('../sample/samplePush.ts')).createSamplePush(new URLSearchParams(location.search))
      : devicePush,
  );
}
