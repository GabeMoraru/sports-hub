<!-- How one of my open live bets stands, on a flap of its own over a row of lamps: lit while it would win. When a score
     carries it across its line the lamps run up to the number, the flap turns and they flash; the other way it only turns, once.
     Any other new number changes in place. `align`: the side it keeps while its words change length. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {watchForSwing} from '../../app/swing.svelte.ts';
  import {animate, arrive, reducedMotion} from '../../kit/motion.ts';
  import {pulse} from '../../kit/transitions.ts';
  import type {Swing} from '../../model/swing.ts';
  import type {BetLeg} from '../../model/types.ts';

  interface Face {
    words: string;
    tone: 'good' | 'bad' | 'plain';
  }
  let {leg, words, tone, align = 'start'}: Face & {leg: BetLeg; align?: 'start' | 'end'} = $props();

  const RUN_MS = 520;
  /** most of the run is fast; the last lamps before the number come on one by one */
  const NEAR_THE_NUMBER = {clipPath: 'inset(0 38% 0 0)', offset: 0.42, easing: 'linear'};

  let plate = $state<HTMLElement>();
  let strip = $state<HTMLElement>();
  let shown = $state.raw<Face>(untrack(() => ({words, tone})));
  let turn = $state.raw<{from: Face; id: number} | null>(null);
  /** words the flap has just turned from: it stays wide enough for both, so that nothing jumps as it lands */
  let lastWords = $state('');
  let isLit = $state(untrack(() => tone === 'good'));
  /** goes up when a number changes without a turn */
  let changes = $state(0);
  let isRunning = false;
  let turns = 0;
  let next: Face = untrack(() => shown);

  function isOnScreen() {
    const box = plate?.getBoundingClientRect();
    return !!box && box.bottom > 0 && box.top < innerHeight;
  }
  function turnTo(face: Face) {
    turn = {from: shown, id: ++turns};
    lastWords = shown.words;
    shown = face;
    isLit = face.tone === 'good';
  }
  async function runToTheNumber() {
    isRunning = isLit = true;
    const run = animate(
      strip,
      [{clipPath: 'inset(0 100% 0 0)', easing: 'ease-out'}, NEAR_THE_NUMBER, {clipPath: 'inset(0)'}],
      {
        duration: RUN_MS,
        easing: 'linear',
      },
    );
    // cancelled when the ticket leaves the screen
    await run?.finished.catch(() => {});
    isRunning = false;
    turnTo(next);
    animate(
      strip,
      [1, 0.1, 1, 0.1, 1].map((opacity) => ({opacity})),
      {duration: 460, delay: 160, easing: 'linear'},
    );
  }
  function show(face: Face, swing: Swing | null) {
    next = face;
    // the lamps are on their way: the flap turns to the newest words
    if (isRunning || (face.words === shown.words && face.tone === shown.tone)) return;
    if (swing && !reducedMotion.matches && isOnScreen()) {
      if (swing === 'across') void runToTheNumber();
      else turnTo(face);
      return;
    }
    turn = null;
    lastWords = '';
    shown = face;
    isLit = face.tone === 'good';
    if (swing) arrive(plate, []);
    else changes++;
  }
  const look = watchForSwing();
  $effect(() => {
    const swing = look(leg);
    const face = {words, tone};
    untrack(() => show(face, swing));
  });
</script>

{#snippet printed(face: Face, part: string)}
  <span class={['face', face.tone, part]} aria-hidden={part ? 'true' : undefined}>{face.words}</span>
{/snippet}

<span class={['plate', align]} bind:this={plate} {@attach pulse(changes)}>
  <span class="card">
    {@render printed(shown, '')}
    {#if lastWords}<span class="face room" aria-hidden="true">{lastWords}</span>{/if}
    {#if turn}
      {#key turn.id}
        {@render printed(turn.from, 'old bottom')}
        {@render printed(turn.from, 'old top')}
        <span class="landing" onanimationend={() => (turn = null)}>{@render printed(shown, 'bottom')}</span>
      {/key}
    {/if}
  </span>
  <span class="lamps" aria-hidden="true"><i class={['strip', isLit && 'lit']} bind:this={strip}></i></span>
</span>

<style>
  .plate {
    justify-self: start;
    display: inline-block;
    max-width: 100%;
    border-radius: var(--radius-flap);
    background: var(--color-seam);
    font: var(--font-team);
    font-stretch: var(--width-figure);
    line-height: 1.2;
    text-align: left;
  }
  .end {
    justify-self: end;
    text-align: right;
  }
  .card {
    position: relative;
    display: grid;
    perspective: 220px;
  }
  .card > .face:not(.old) {
    grid-area: 1 / 1;
  }
  .card > .room {
    visibility: hidden;
  }
  .face {
    display: block;
    padding: 4px 8px 3px;
    border-radius: var(--radius-flap) var(--radius-flap) 0 0;
    background:
      linear-gradient(var(--color-hinge), var(--color-hinge)) 0 50% / 4px 1px no-repeat,
      linear-gradient(var(--color-hinge), var(--color-hinge)) 100% 50% / 4px 1px no-repeat,
      linear-gradient(var(--color-flap-top) 50%, var(--color-flap) 50%);
    color: var(--color-text);
  }
  .good {
    color: var(--color-success);
  }
  .bad {
    color: var(--color-warm);
  }
  .old,
  .landing,
  .landing .face {
    position: absolute;
    inset: 0;
  }
  .top {
    clip-path: inset(0 0 50% 0);
    animation: flapFall 95ms var(--ease-flap) both;
  }
  .bottom {
    clip-path: inset(50% 0 0 0);
  }
  .landing {
    animation: flapLand 190ms var(--ease-flap) 95ms both;
  }
  .lamps {
    display: block;
    height: 7px;
    padding: 1px 7px 2px;
    border-radius: 0 0 var(--radius-flap) var(--radius-flap);
    background: var(--color-flap);
  }
  .strip,
  .lamps {
    --bulbs: radial-gradient(circle, black 1.5px, transparent 2px) 0 0 / 6px 4px round;
  }
  .lamps {
    position: relative;
  }
  .lamps::before,
  .strip {
    content: '';
    position: absolute;
    inset: 1px 7px 2px;
    background: var(--color-lamp-off);
    mask: var(--bulbs);
  }
  .strip {
    background: var(--color-lamp);
    opacity: 0;
    transition: opacity 95ms linear;
  }
  .lit {
    opacity: 1;
  }
</style>
