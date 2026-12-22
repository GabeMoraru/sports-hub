<!-- The counter you push chips across: a slider for the stake, drawn in 3D (scenes/counter.ts), or as flat stacks where
     there is no WebGL. Push up for more, pull back for less; pushed to the end it is every chip. `onstake` gets the new
     stake; the exact number is written on the ticket. It fills what its parent, a column, has left. -->
<script lang="ts">
  import {fade} from 'svelte/transition';
  import {REDUCED_FADE_MS} from '../../kit/motion.ts';
  import Stage from '../../kit/stage/Stage.svelte';
  import {MIN_STAKE} from '../../model/limits.ts';
  import type {CounterValues} from '../scenes/counter.ts';
  import {createSceneLink} from '../scenes/sceneLink.ts';
  import ChipStacks from './ChipStacks.svelte';

  let {
    bankroll,
    stake,
    isLocked = false,
    onstake,
  }: {bankroll: number; stake: number; isLocked?: boolean; onstake: (chips: number) => void} = $props();

  /** where the scene draws the line, from the top; null: no scene yet */
  let lineAt = $state<number | null>(null);

  const STEP = 5;
  /** the share of the lane's height a finger travels from nothing to everything */
  const FULL_PUSH = 0.85;

  // the scene reads later values through the effect below
  // svelte-ignore state_referenced_locally
  const link = createSceneLink<CounterValues>({bankroll, stake});
  $effect(() => link.update({bankroll, stake}));

  function set(wanted: number) {
    if (isLocked) return;
    const stepped = Math.round(wanted / STEP) * STEP;
    const next = stepped > bankroll - STEP ? bankroll : stepped < MIN_STAKE / 2 ? 0 : Math.max(MIN_STAKE, stepped);
    if (next !== stake) onstake(next);
  }

  let push: {pointerId: number; startY: number; startStake: number; chipsPerPixel: number} | null = null;
  function begin(event: PointerEvent & {currentTarget: HTMLElement}) {
    if (isLocked) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const travel = event.currentTarget.clientHeight * FULL_PUSH;
    push = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startStake: stake,
      chipsPerPixel: bankroll / travel,
    };
  }
  function move(event: PointerEvent) {
    if (push?.pointerId === event.pointerId) set(push.startStake + (push.startY - event.clientY) * push.chipsPerPixel);
  }
  const KEY_STEPS: Record<string, number> = {
    ArrowUp: STEP,
    ArrowRight: STEP,
    ArrowDown: -STEP,
    ArrowLeft: -STEP,
    PageUp: 100,
    PageDown: -100,
  };
  function key(event: KeyboardEvent) {
    const step = KEY_STEPS[event.key];
    if (event.key === 'Home') set(0);
    else if (event.key === 'End') set(bankroll);
    // from nothing, one step up is the smallest bet; from there, one step down is nothing
    else if (step) set(step > 0 ? Math.max(MIN_STAKE, stake + step) : stake + step < MIN_STAKE ? 0 : stake + step);
    else return;
    event.preventDefault();
  }
</script>

<div
  class={['lane', isLocked && 'locked']}
  role="slider"
  tabindex="0"
  aria-label="Stake"
  aria-orientation="vertical"
  aria-valuemin={0}
  aria-valuemax={bankroll}
  aria-valuenow={stake}
  aria-valuetext="{stake} of {bankroll} chips"
  aria-disabled={isLocked}
  onpointerdown={begin}
  onpointermove={move}
  onpointerup={() => (push = null)}
  onpointercancel={() => (push = null)}
  onkeydown={key}
>
  <Stage
    scene={() =>
      import('../scenes/counter.ts').then((module) => ({
        default: module.counterScene(link, (share) => (lineAt = share)),
      }))}
    label="Your chips on the counter"
  >
    {#snippet fallback()}
      <div class="stageFallback">
        <ChipStacks chips={stake} />
        <span class="line">Push to bet</span>
        <ChipStacks chips={bankroll - stake} />
      </div>
    {/snippet}
  </Stage>
  {#if lineAt !== null && !stake && !isLocked}
    <span class="hint" style:top="{lineAt * 55}%" transition:fade={{duration: REDUCED_FADE_MS}}>Push to bet</span>
  {/if}
</div>

<style>
  .lane {
    position: relative;
    flex: 1;
    min-height: 0;
    touch-action: none;
    cursor: grab;
  }
  .lane:active {
    cursor: grabbing;
  }
  .lane:focus-visible {
    outline-offset: -4px;
  }
  .locked {
    cursor: default;
  }
  .hint {
    position: absolute;
    inset-inline: 0;
    translate: 0 -50%;
    font: var(--font-callout);
    text-align: center;
    color: var(--color-text-muted);
    pointer-events: none;
  }
  .stageFallback {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-evenly;
    height: 100%;
  }
  .stageFallback :global(.stacks) {
    min-height: 40px;
    scale: 1.4;
  }
  .line {
    width: 100%;
    border-bottom: 2px solid var(--color-line);
    font: var(--font-caption);
    text-align: center;
    color: var(--color-text-muted);
  }
</style>
