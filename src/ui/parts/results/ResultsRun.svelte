<!-- Many results at once (run.svelte.ts): ticket after ticket lands on one pile, stamped or torn before it lands, and
     three counts under it run up. Only the top few are on the page. Every one of them is in the total afterwards, with
     its reason. -->
<script lang="ts">
  import {backOut} from 'svelte/easing';
  import {fade, type TransitionConfig} from 'svelte/transition';
  import {REDUCED_FADE_MS, reducedMotion} from '../../../kit/motion.ts';
  import {rise} from '../../../kit/transitions.ts';
  import type {Bet} from '../../../model/types.ts';
  import LampDigits from '../LampDigits.svelte';
  import Ticket from '../Ticket.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import type {Run} from './run.svelte.ts';

  let {run, showsLeft}: {run: Run; /** wins still to come, each with its own show */ showsLeft: number} = $props();

  const heading = $derived(
    run.isDone && showsLeft ? `And ${showsLeft} more to watch` : `${run.bets.length} results at once`,
  );

  const ON_PILE = 4;
  const dealtBets = $derived(run.bets.slice(0, run.dealt));
  const pile = $derived(dealtBets.map((bet, place) => ({bet, place})).slice(-ON_PILE));
  const countOf = (status: Bet['status']) => dealtBets.filter((bet) => bet.status === status).length;
  const counts = $derived([
    {name: 'Won', value: countOf('won')},
    {name: 'Lost', value: countOf('lost')},
    {name: 'Returned', value: dealtBets.length - countOf('won') - countOf('lost')},
  ]);

  /** each lies a little crooked, the same way every time */
  const turnOf = (place: number) => Math.sin(place * 2.4 + 1) * 4.5;
  const shiftOf = (place: number) => Math.sin(place * 5.1) * 9;
  const deal = (node: Element, {place}: {place: number}): TransitionConfig => {
    if (reducedMotion.matches) return fade(node, {duration: REDUCED_FADE_MS});
    return {
      duration: 260,
      easing: backOut,
      css: (_, left) =>
        `transform:translate(${shiftOf(place) + 70 * left}px, ${-460 * left}px) rotate(${turnOf(place) + 16 * left}deg)`,
    };
  };
</script>

<div class="run">
  {#key heading}<h2 in:rise={{y: 12, duration: run.dealt ? 320 : 0}}>{heading}</h2>{/key}
  <div class="pile" aria-hidden="true">
    {#each pile as { bet, place } (bet.id)}
      <div class="card" style:transform="translate({shiftOf(place)}px, 0) rotate({turnOf(place)}deg)" in:deal={{place}}>
        <Ticket print={printOfBet(bet)} />
      </div>
    {/each}
  </div>
  <dl>
    {#each counts as { name, value } (name)}
      <div>
        <dt>{name}</dt>
        <dd><LampDigits {value} figures={2} pitch={5} label={String(value)} /></dd>
      </div>
    {/each}
  </dl>
</div>

<style>
  .run {
    container: tight / size;
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: calc(var(--top-clear) + 56px) var(--page-gutter) calc(var(--bottom-clear) + 50px + var(--space-6));
    overflow: clip;
  }
  h2 {
    font: var(--font-large-title);
    font-stretch: var(--width-figure);
  }
  .pile {
    display: grid;
    margin-inline: var(--space-3);
  }
  .card {
    grid-area: 1 / 1;
    min-width: 0;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-2);
    margin: 0;
    text-align: center;
  }
  dl > div {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
  }
  dt {
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text-muted);
  }
  dd {
    margin: 0;
    padding: 9px 11px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
</style>
