<!-- The end of a season. An engraver cuts the champion's name into the cup in the dark, the lights strike, and the cup is
     there to be turned with a finger, the run engraved on its back. The winner takes it to their trophy case; everyone else
     reads who won and how far they came. It plays once by itself; a tap goes straight to the lights. Reduced motion or no
     WebGL: the finished cup and the words. -->
<script lang="ts">
  import {tick, untrack} from 'svelte';
  import {fade} from 'svelte/transition';
  import {crowningOf, hasWatchedCrown, markCrownWatched, usernameOf} from '../../app/crowning.ts';
  import {hub, showHistory, showSeason} from '../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {draggable} from '../../kit/gesture.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {REDUCED_FADE_MS, reducedMotion} from '../../kit/motion.ts';
  import {pace} from '../../kit/pace.svelte.ts';
  import Stage from '../../kit/stage/Stage.svelte';
  import Screen from '../../kit/ui/Screen.svelte';
  import {addReloadGuard} from '../../kit/update.ts';
  import {rise} from '../../kit/transitions.ts';
  import CrownStory from '../parts/crowning/CrownStory.svelte';
  import FlatCup from '../parts/crowning/FlatCup.svelte';
  import {engravedRun} from '../parts/crowning/crownWords.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import SharePictureButton from '../parts/share/SharePictureButton.svelte';
  import {handOver} from '../parts/mine/handedOver.ts';
  import type {CrowningControls} from '../scenes/crowning.ts';

  let {seasonId}: {seasonId: string} = $props();

  $effect(() => (seasonId === hub.week?.seasonId ? undefined : showSeason(seasonId)));
  const crowning = $derived(crowningOf(seasonId));
  const winnerId = $derived(crowning?.championId ?? null);
  const beatenId = $derived(crowning?.run.at(-1)?.rivalId ?? null);
  $effect(() => (winnerId ? showHistory(winnerId) : undefined));
  $effect(() => (beatenId ? showHistory(beatenId) : undefined));
  const isMine = $derived(crowning?.isMine ?? false);
  const username = $derived(winnerId ? usernameOf(winnerId) : '');

  // decided once, as the screen opens; from then on it counts as watched, so no show plays twice by itself
  const isFirstTime = untrack(() => !hasWatchedCrown(seasonId));
  const shouldPlay = isFirstTime && !reducedMotion.matches;
  $effect(() => {
    if (winnerId) markCrownWatched(seasonId);
  });
  let isLanded = $state(!shouldPlay);
  let hasLit = $state(!shouldPlay);
  let hasBeenTurned = $state(false);
  let isStill = $state(false);
  let controls = $state.raw<CrowningControls | null>(null);
  $effect(() => {
    const release = addReloadGuard(() => !isLanded);
    return () => void release();
  });

  async function land() {
    if (isLanded) return;
    isLanded = true;
    haptic();
    await tick();
    document.querySelector<HTMLElement>('#screen-crowning h2')?.focus({preventScroll: true});
  }
  function skip() {
    haptic();
    if (controls) controls.skip();
    else void land();
  }
  function replay() {
    scroller?.scrollTo({top: 0});
    isLanded = hasLit = false;
    controls?.replay();
  }

  let clearance = $state<HTMLElement>();
  let space = $state<HTMLElement>();
  let scroller = $state<HTMLElement>();
  /** the cup fills what the words leave it, under the status bar */
  const placeCup = () => {
    const top = clearance?.offsetHeight ?? 0;
    const bottom = space?.offsetHeight ?? top + 300;
    // its foot and its picture on the table need a little more than its head
    return {y: top + (bottom - top) * 0.44, height: (bottom - top) * 0.8};
  };
  const loadScene = (words: {username: string; season: string; run: string[]}) => async () => {
    const {crowning: scene} = await import('../scenes/crowning.ts');
    return scene({
      words,
      isMine: untrack(() => isMine),
      shouldPlay,
      placeAt: placeCup,
      slowness: () => pace.scale,
      onlit() {
        hasLit = true;
        haptic();
      },
      onlanded: () => void land(),
      connect: (made) => (controls = made),
    });
  };
  const words = $derived(
    crowning && {
      username,
      season: `Season ${crowning.number}`,
      run: engravedRun(crowning.seed, crowning.run, usernameOf),
    },
  );
  /** apart, as text: a new score or a member's new photo must not start the scene over */
  const wordsKey = $derived(words && JSON.stringify(words));

  let lastX = 0;
  const turnCup = draggable({
    axis: 'x',
    startsAt: (event) => event.clientX > 24,
    onStart: () => ((lastX = 0), (hasBeenTurned = true)),
    onMove({deltaX}) {
      controls?.turnBy(deltaX - lastX);
      lastX = deltaX;
    },
    onEnd: ({velocityX}) => controls?.release(velocityX),
    onCancel: () => controls?.release(0),
  });

  function takeHome() {
    if (controls && !isStill && (scroller?.scrollTop ?? 0) < 40) handOver({...controls.leave(), seasonId});
    openTab('profile');
  }
</script>

<Screen id="crowning" title="Season champion" immersive onback={() => navigator.pop()}>
  <div class="clearance" aria-hidden="true" bind:this={clearance}></div>
  {#if crowning && words}
    <div class={['hall', !hasLit && 'dark']}>
      {#key wordsKey}
        <Stage
          scene={untrack(() => loadScene(words))}
          label="The season cup. Engraved on the front: {words.season}, {username}, champion. On the back: {words.run.join(
            '. ',
          )}."
        >
          {#snippet fallback()}
            <FlatCup
              season={crowning.number}
              place={placeCup}
              onshown={() => {
                isStill = hasLit = true;
                void land();
              }}
            />
          {/snippet}
        </Stage>
      {/key}
    </div>
    <div class={['scroller', isMine && 'mine']} inert={!isLanded} bind:this={scroller}>
      <div class="space" bind:this={space} {@attach turnCup}>
        {#if isLanded && !hasBeenTurned && !isStill}
          <p in:rise|global={{delay: shouldPlay ? 900 : 0}} out:fade={{duration: REDUCED_FADE_MS}}>
            Turn it: the run is on the back
          </p>
        {/if}
      </div>
      {#if isLanded}
        <div class="words">
          <CrownStory {crowning} {seasonId} isTold={shouldPlay} />
          {#if !isStill && !reducedMotion.matches}
            <button class="again" id="crownAgain" onclick={replay}>Watch it again</button>
          {/if}
        </div>
      {/if}
    </div>
    {#if isLanded}
      <footer in:rise|global={{y: 24, delay: shouldPlay ? 500 : 0}}>
        {#if isMine}
          <SharePictureButton
            label="Share"
            subject={{
              kind: 'trophy',
              piece: {id: 'champion', shape: 'champion', finish: 'gold', words: [`S${crowning.number}`]},
              title: 'Champion',
              note: `Won season ${crowning.number}.`,
              username,
            }}
          />
          <button class="button primary" id="takeCupHome" onclick={takeHome}>Put it in your trophy case</button>
        {:else}
          <button class="button primary" id="leaveCrowning" onclick={() => navigator.pop()}>Done</button>
        {/if}
      </footer>
    {:else}
      <button class="skip" id="skipCrowning" aria-label="Skip to the champion" onclick={skip}></button>
    {/if}
  {:else}
    <div class="gone">
      <EmptyState title="Getting the cup" text="The season’s result is on its way.">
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
  .hall,
  .scroller,
  .skip {
    position: absolute;
    inset: 0;
  }
  .hall {
    background: var(--color-background);
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  .dark {
    background: var(--color-seam);
  }
  /* the room is dark to the very top until its lights come on; after that the words scroll under the status bar */
  :global(#screen-crowning .statusScrim) {
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  :global(#screen-crowning:has(.dark) .statusScrim) {
    opacity: 0;
  }
  .scroller {
    overflow-y: auto;
    touch-action: var(--screen-touch-action);
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
  }
  .space {
    position: relative;
    height: calc(var(--screen) * 0.44);
    touch-action: pan-y;
  }
  .mine .space {
    height: calc(var(--screen) * 0.52);
  }
  .space p {
    position: absolute;
    z-index: 1;
    inset: auto 0 calc(-1 * var(--space-3));
    text-align: center;
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  /* the words slide up over the cup */
  .words {
    position: relative;
    min-height: calc(var(--screen) * 0.5);
    padding: var(--space-6) calc(var(--page-gutter) + var(--safe-right)) calc(var(--bottom-clear) + 92px)
      calc(var(--page-gutter) + var(--safe-left));
    background: var(--color-background);
  }
  .words::before {
    content: '';
    position: absolute;
    inset: auto 0 100%;
    height: var(--space-8);
    background: linear-gradient(transparent, var(--color-background));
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
