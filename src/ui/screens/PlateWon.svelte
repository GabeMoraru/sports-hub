<!-- The end of the Plate, for whoever had a place in it: a plate rings down on the counter and the winner's name is struck
     into it. Shorter than the crowning, and always after it. The winner takes it to their trophy case; everyone else reads
     who won and where they came. It plays once by itself; a tap goes straight to the name. Reduced motion or no WebGL: the
     finished plate and the words. -->
<script lang="ts">
  import {tick, untrack} from 'svelte';
  import {fade} from 'svelte/transition';
  import {usernameOf} from '../../app/crowning.ts';
  import {hub, showSeason} from '../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {hasWatchedPlate, markPlateWatched, wonPlateOf} from '../../app/plate.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {REDUCED_FADE_MS, reducedMotion} from '../../kit/motion.ts';
  import {pace} from '../../kit/pace.svelte.ts';
  import Stage from '../../kit/stage/Stage.svelte';
  import {rise} from '../../kit/transitions.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {addReloadGuard} from '../../kit/update.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import FlatPlate from '../parts/plate/FlatPlate.svelte';
  import PlateStory from '../parts/plate/PlateStory.svelte';
  import SharePictureButton from '../parts/share/SharePictureButton.svelte';
  import type {PlateSpinControls} from '../scenes/plateSpin.ts';
  import type {TrophyPiece} from '../scenes/trophyArt.ts';

  let {seasonId}: {seasonId: string} = $props();

  $effect(() => (seasonId === hub.week?.seasonId ? undefined : showSeason(seasonId)));
  const won = $derived(wonPlateOf(seasonId));
  const isMine = $derived(won?.isMine ?? false);
  const username = $derived(won ? usernameOf(won.winnerId) : '');

  // decided once, as the screen opens; from then on it counts as watched, so no show plays twice by itself
  const shouldPlay = untrack(() => !hasWatchedPlate(seasonId)) && !reducedMotion.matches;
  $effect(() => {
    if (won) markPlateWatched(seasonId);
  });
  let isLanded = $state(!shouldPlay);
  let isStill = $state(false);
  let controls: PlateSpinControls | null = null;
  $effect(() => {
    const release = addReloadGuard(() => !isLanded);
    return () => void release();
  });

  async function land() {
    if (isLanded) return;
    isLanded = true;
    await tick();
    document.querySelector<HTMLElement>('#screen-plateWon h2')?.focus({preventScroll: true});
  }
  function skip() {
    haptic();
    if (controls) controls.skip();
    else void land();
  }
  function replay() {
    haptic();
    scroller?.scrollTo({top: 0});
    isLanded = false;
    controls?.replay();
  }

  let clearance = $state<HTMLElement>();
  let space = $state<HTMLElement>();
  let scroller = $state<HTMLElement>();
  const placePlate = () => {
    const top = clearance?.offsetHeight ?? 0;
    const {offsetHeight: bottom = top + 300, offsetWidth: across = 320} = space ?? {};
    return {y: top + (bottom - top) * 0.5, width: Math.min(across * 0.74, (bottom - top) * 0.86)};
  };
  /** as text: a new score or a member's new photo must not start the scene over */
  const pieceKey = $derived(
    won &&
      JSON.stringify({
        ...{id: 'plate', shape: 'plate', finish: 'silver'},
        words: [username, `SEASON ${won.number}`],
      } satisfies TrophyPiece),
  );
  const loadScene = (piece: TrophyPiece) => async () => {
    const {plateSpin} = await import('../scenes/plateSpin.ts');
    return plateSpin({
      piece,
      shouldPlay,
      placeAt: placePlate,
      slowness: () => pace.scale,
      onstruck: haptic,
      onlanded: () => void land(),
      connect: (made) => (controls = made),
    });
  };

  function followFinger(event: PointerEvent) {
    const {left, top, width, height} = (event.currentTarget as Element).getBoundingClientRect();
    controls?.lean(((event.clientX - left) / width) * 2 - 1, 1 - ((event.clientY - top) / height) * 2);
  }
  const letGo = () => controls?.lean(0, 0);
</script>

<Screen id="plateWon" title="The Plate" immersive onback={() => navigator.pop()}>
  <div class="clearance" aria-hidden="true" bind:this={clearance}></div>
  {#if won && pieceKey}
    {const piece = $derived(JSON.parse(pieceKey) as TrophyPiece)}
    <div class="scroller" inert={!isLanded} bind:this={scroller}>
      <!-- moving the light is a pleasure, not a control -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="space"
        bind:this={space}
        onpointermove={followFinger}
        onpointerdown={followFinger}
        onpointerleave={letGo}
        onpointercancel={letGo}
      >
        {#key pieceKey}
          <div class="counter">
            <Stage
              scene={untrack(() => loadScene(piece))}
              label="The Plate of season {won.number}, with {username} on it"
            >
              {#snippet fallback()}
                <FlatPlate
                  {piece}
                  place={placePlate}
                  onshown={() => {
                    isStill = true;
                    void land();
                  }}
                />
              {/snippet}
            </Stage>
          </div>
        {/key}
      </div>
      {#if isLanded}
        <div class={['words', isMine && 'aboveTwo']} out:fade={{duration: REDUCED_FADE_MS}}>
          <PlateStory {won} />
          {#if !isStill && !reducedMotion.matches}
            <button class="again" id="plateAgain" in:rise|global={{delay: shouldPlay ? 500 : 0}} onclick={replay}>
              Watch it again
            </button>
          {/if}
        </div>
      {/if}
    </div>
    {#if isLanded}
      <footer in:rise|global={{y: 24, delay: shouldPlay ? 300 : 0}}>
        {#if isMine}
          <SharePictureButton
            label="Share"
            subject={{
              kind: 'trophy',
              piece,
              title: 'The Plate',
              note: `Won the Plate in season ${won.number}.`,
              username,
            }}
          />
          <button class="button primary" id="takePlateHome" onclick={() => openTab('profile')}>
            See it in your trophy case
          </button>
        {:else}
          <button class="button primary" id="leavePlate" onclick={() => navigator.pop()}>Done</button>
        {/if}
      </footer>
    {:else}
      <button
        class="skip"
        id="skipPlate"
        in:fade={{duration: REDUCED_FADE_MS}}
        aria-label="Skip to the winner"
        onclick={skip}
      ></button>
    {/if}
  {:else}
    <div class="gone">
      <EmptyState title="Getting the Plate" text="The result is on its way.">
        {#snippet action()}
          <button class="button" onclick={() => navigator.pop()}>Back</button>
        {/snippet}
      </EmptyState>
    </div>
  {/if}
</Screen>

<style>
  .clearance {
    position: absolute;
    top: 0;
    height: var(--top-clear);
  }
  .scroller,
  .skip {
    position: absolute;
    inset: 0;
  }
  .scroller {
    overflow-y: auto;
    touch-action: var(--screen-touch-action);
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
  }
  .space {
    position: relative;
    height: calc(var(--screen) * 0.5);
    touch-action: pan-y;
  }
  /* longer than the space for it: the shadow runs on under the words */
  .counter {
    position: absolute;
    inset: 0 0 calc(var(--space-6) * -4);
    pointer-events: none;
  }
  .words {
    position: relative;
    padding: var(--space-2) calc(var(--page-gutter) + var(--safe-right)) calc(var(--bottom-clear) + 92px)
      calc(var(--page-gutter) + var(--safe-left));
  }
  /* clear of both buttons */
  .aboveTwo {
    padding-bottom: calc(var(--bottom-clear) + 154px);
  }
  .again {
    display: block;
    min-height: var(--tap-min);
    margin: var(--space-3) auto 0;
    padding: 0 var(--space-4);
    border: 0;
    background: none;
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text-muted);
  }
  .again:active {
    color: var(--color-text);
  }
  footer {
    position: absolute;
    inset: auto 0 0;
    padding: var(--space-6) var(--page-gutter) var(--bottom-clear);
    background: linear-gradient(transparent, var(--color-background) var(--space-6));
  }
  footer :global(.sharePicture) {
    margin-bottom: var(--space-2);
  }
  footer .button {
    width: 100%;
  }
  .skip {
    width: 100%;
    height: calc(100% - var(--top-clear) - var(--bottom-clear));
    margin-top: var(--top-clear);
    padding: 0;
    border: 0;
    background: none;
  }
  .gone {
    padding: calc(var(--top-clear) + var(--space-6)) var(--page-gutter);
  }
</style>
