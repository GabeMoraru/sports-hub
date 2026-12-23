<!-- A member's face: the photo they chose to show, or their initial on a flap. The initial is always there and the photo lies
     over it, so nothing moves when one arrives late, fails, or never comes. Decoration: the name stands beside it.
     `size`: 'small' beside a name, 'row' at the head of a row, 'large' at the top of their page. -->
<script lang="ts">
  import {hub, memberById} from '../../app/hub.svelte.ts';

  let {memberId, size = 'row'}: {memberId: string; size?: 'small' | 'row' | 'large'} = $props();

  const member = $derived(memberById(memberId));
  const initial = $derived(member?.username.match(/[a-z\d]/i)?.[0].toUpperCase() ?? '');
  /** only what the member's own document says: whoever left the box unticked has none there, and none is looked for
      elsewhere. Google makes the size asked for: sharp on the largest face */
  const photo = $derived(member?.photoUrl?.replace(/=s\d+-c$/, '=s224-c') ?? '');
  let loadedPhoto = $state('');
  let failedPhoto = $state('');
  $effect(() => {
    // worth another try once there is a connection
    if (!hub.isOffline) failedPhoto = '';
  });
</script>

<span class={['face', size]} aria-hidden="true">
  <span class="initial">{initial}</span>
  {#if photo && photo !== failedPhoto}
    <img
      class={[photo === loadedPhoto && 'loaded']}
      src={photo}
      alt=""
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      draggable="false"
      onload={() => (loadedPhoto = photo)}
      onerror={() => (failedPhoto = photo)}
    />
  {/if}
</span>

<style>
  .face {
    --face: var(--face-row);
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    width: var(--face);
    height: var(--face);
    overflow: hidden;
    border-radius: var(--radius-flap);
    background: linear-gradient(var(--color-flap-top) 50%, var(--color-hinge) 50% calc(50% + 1px), var(--color-flap) 0);
    box-shadow: inset 0 0 0 1px var(--color-flap-edge);
  }
  .small {
    --face: var(--face-small);
  }
  .large {
    --face: var(--face-large);
  }
  .initial {
    font: var(--font-team);
    font-size: calc(var(--face) * 0.56);
    font-weight: 750;
    line-height: 1;
    font-stretch: var(--width-condensed);
    color: var(--color-text);
  }
  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .loaded {
    opacity: 1;
  }
</style>
