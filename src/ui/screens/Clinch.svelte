<!-- The clinch: I am in the playoffs, or through to their next round, and the bracket shows it (ClinchShow.svelte). It plays
     once by itself, after my own results and before Home says it in words; a tap goes to its end, and the bracket plays it
     again. Smaller than the crowning on purpose: flaps and lamps on the board, no scene and no paper. -->
<script lang="ts">
  import {tick, untrack} from 'svelte';
  import {fade} from 'svelte/transition';
  import {markClinchWatched, myBeat, usernameOf} from '../../app/crowning.ts';
  import {navigator} from '../../app/navigation.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {REDUCED_FADE_MS, reducedMotion} from '../../kit/motion.ts';
  import {rise} from '../../kit/transitions.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {addReloadGuard} from '../../kit/update.ts';
  import {beatWords} from '../parts/crowning/beatWords.ts';
  import ClinchShow from '../parts/crowning/ClinchShow.svelte';
  import EmptyState from '../parts/EmptyState.svelte';

  const found = $derived(myBeat());
  const beat = $derived(found?.kind === 'wentOut' ? null : found);
  const words = $derived(beat && beatWords(beat, usernameOf, false));
  $effect(() => {
    if (beat) untrack(() => markClinchWatched(beat));
  });

  let isSkipped = $state(reducedMotion.matches);
  let isLanded = $state(reducedMotion.matches);
  $effect(() => {
    const release = addReloadGuard(() => !isLanded);
    return () => void release();
  });
  async function land() {
    if (isLanded) return;
    isLanded = true;
    await tick();
    document.querySelector<HTMLElement>('#screen-clinch h2')?.focus({preventScroll: true});
  }
  function skip() {
    haptic();
    isSkipped = true;
    void land();
  }

  let width = $state(0);
  let height = $state(0);
</script>

<Screen id="clinch" title="Playoffs" immersive onback={() => navigator.pop()}>
  {#if beat && words}
    <div class="clinch">
      <!-- the words have their room from the start: the bracket keeps its size when they come -->
      <div class={['words', isLanded && 'said']}>
        <h2 tabindex="-1">{words.title}</h2>
        <p>{words.text}</p>
        {#if !isLanded}
          <span class="before" out:fade={{duration: REDUCED_FADE_MS}}>
            {beat.kind === 'qualified' ? 'The bracket is set' : 'The next round is set'}
          </span>
        {/if}
      </div>
      <div class="room" bind:clientWidth={width} bind:clientHeight={height}>
        {#if width && height}<ClinchShow {beat} {width} {height} {isSkipped} onlanded={() => void land()} />{/if}
      </div>
      <footer>
        {#if isLanded}
          <button class="button primary" id="leaveClinch" in:rise={{y: 24}} onclick={() => navigator.pop()}>
            Done
          </button>
        {/if}
      </footer>
    </div>
    {#if !isLanded}
      <button
        class="skip"
        id="skipClinch"
        out:fade={{duration: REDUCED_FADE_MS}}
        aria-label="Skip to the bracket"
        onclick={skip}
      ></button>
    {/if}
  {:else}
    <div class="gone">
      <EmptyState title="Nothing to watch" text="The bracket has moved on.">
        {#snippet action()}
          <button class="button" onclick={() => navigator.pop()}>Back</button>
        {/snippet}
      </EmptyState>
    </div>
  {/if}
</Screen>

<style>
  .clinch {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    height: var(--screen);
    padding: calc(var(--top-clear) + var(--space-2)) calc(var(--page-gutter) + var(--safe-right)) var(--bottom-clear)
      calc(var(--page-gutter) + var(--safe-left));
  }
  .words {
    position: relative;
    visibility: hidden;
  }
  .before {
    position: absolute;
    top: 0;
    visibility: visible;
    font: var(--font-title);
    font-stretch: var(--width-condensed);
    color: var(--color-text-muted);
  }
  .words > :not(.before) {
    opacity: 0;
    transform: translateY(10px);
  }
  .said {
    visibility: visible;
  }
  .said > :not(.before) {
    opacity: 1;
    transform: none;
    transition:
      opacity var(--duration-base) var(--ease-out),
      transform var(--duration-slow) var(--ease-out);
  }
  .said > p {
    transition-delay: 90ms;
  }
  h2 {
    font: var(--font-large-title);
    font-stretch: var(--width-condensed);
    text-wrap: balance;
    outline: none;
  }
  p {
    margin-top: var(--space-1);
    font: var(--font-callout);
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  .room {
    flex: 1;
    display: grid;
    align-items: center;
    min-height: 0;
  }
  footer {
    min-height: calc(50 * var(--pt));
  }
  footer .button {
    width: 100%;
  }
  .skip {
    position: absolute;
    inset: var(--top-clear) 0 var(--bottom-clear);
    padding: 0;
    border: 0;
    background: none;
  }
  .gone {
    padding: calc(var(--top-clear) + var(--space-6)) var(--page-gutter);
  }
  @media (prefers-reduced-motion: reduce) {
    .said > :not(.before) {
      transition: none;
    }
  }
</style>
