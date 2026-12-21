<!-- A live bet the book is still holding. It is not a ticket yet, so it gets no paper: an open frame, the seconds left in
     lamps, and "not placed yet" in words. Then the answer: accepted (its ticket is in My bets), a new price to take or
     pass on, or refused with the chips back. -->
<script lang="ts">
  import {answerOddsChange, callMessage} from '../../../app/hub.svelte.ts';
  import {arrive} from '../../../kit/motion.ts';
  import {fold} from '../../../kit/transitions.ts';
  import type {Bet} from '../../../model/types.ts';
  import LampDigits from '../LampDigits.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import {holdSeconds, offeredTerms, secondsLeft, type HeldState} from './heldBets.ts';

  let {bet, state: held, now}: {bet: Bet; state: HeldState; now: number} = $props();

  const print = $derived(printOfBet(bet));
  const left = $derived(held === 'held' || held === 'offered' ? secondsLeft(bet, now) : null);
  const terms = $derived(offeredTerms(bet));
  const chips = (count: number) => count.toLocaleString('en-US');

  let answering = $state(false);
  let problem = $state('');
  async function answer(accept: boolean) {
    answering = true;
    problem = '';
    try {
      await answerOddsChange(bet.id, accept);
    } catch (error) {
      problem = callMessage(error);
    } finally {
      answering = false;
    }
  }
  const TITLES: Record<HeldState, string> = {
    held: 'Held, not placed yet',
    checking: 'Checking the price, not placed yet',
    offered: 'Odds changed, not placed',
    accepted: 'Bet accepted',
    refused: 'Not placed',
  };
  const land = (element: HTMLElement) =>
    void arrive(element, [
      {opacity: 0, transform: 'translateY(8px)'},
      {opacity: 1, transform: 'none'},
    ]);
</script>

<article class={['held', held]} transition:fold|global>
  {#key held === 'checking' ? 'held' : held}
    <div class="body" {@attach land}>
      <div class="top">
        <div class="words" role="status">
          <h3>{TITLES[held]}</h3>
          {#if held !== 'offered'}<p class="pick">{print.pick} <span>{print.price}</span></p>{/if}
          {#if held !== 'offered' && held !== 'refused'}
            <p class="soft">{chips(print.stake)} to win {chips(print.figure)}</p>
          {/if}
        </div>
        {#if held === 'held' || held === 'offered' || held === 'checking'}
          <div class="clock">
            <LampDigits
              value={left}
              figures={2}
              pitch={4.6}
              label={left === null ? 'Any moment' : `${left} seconds left`}
            />
            <span class="soft" aria-hidden="true">{left === null ? 'any moment' : 'seconds'}</span>
          </div>
        {/if}
      </div>
      {#if held === 'held' || held === 'checking'}
        <p class="soft">
          Live bets wait {holdSeconds(bet)} seconds. If the odds get worse you choose again; if the line locks, your chips
          come back.
        </p>
      {:else if held === 'refused'}
        <p class="soft">
          {bet.offeredPrice === null ? 'The line locked during the wait.' : 'It didn’t go through at the new odds.'} Your
          {chips(bet.stake)} chips are back in your bankroll.
        </p>
      {:else if held === 'offered' && terms}
        {#each terms.changes as change (change.was)}
          <p class="change"><s>{change.was}</s> <strong>{change.now}</strong></p>
        {/each}
        <p class="soft">
          {chips(bet.stake)} now wins {chips(terms.toWin)}. No answer means no bet, and your chips come back.
        </p>
        <div class="answers">
          <button class="button" disabled={answering} onclick={() => answer(false)}>Pass</button>
          <button class="button primary" disabled={answering} onclick={() => answer(true)}>Accept {terms.price}</button>
        </div>
        {#if problem}<p class="problem" role="alert" transition:fold|global>{problem}</p>{/if}
      {/if}
    </div>
  {/key}
</article>

<style>
  .held {
    position: relative;
    margin-top: var(--space-3);
    border: 1.5px dashed var(--color-text-faint);
    border-radius: var(--radius-flap);
  }
  .offered {
    border-color: var(--color-warm);
    border-style: solid;
  }
  .refused {
    border-style: solid;
    border-color: var(--color-line);
  }
  .accepted {
    border-style: solid;
    border-color: var(--color-success);
  }
  .accepted h3 {
    color: var(--color-success);
  }
  .body {
    position: relative;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
  }
  .top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .words {
    display: grid;
    gap: 3px;
    min-width: 0;
  }
  h3 {
    font: var(--font-headline);
  }
  .pick,
  .change strong {
    font: var(--font-team);
    font-stretch: var(--width-figure);
    overflow-wrap: anywhere;
  }
  .soft {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .clock {
    flex: none;
    display: grid;
    justify-items: end;
    gap: 5px;
  }
  .clock .soft {
    font: var(--font-caption);
  }
  .change s {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .change strong {
    display: block;
  }
  .answers {
    display: grid;
    grid-template-columns: 1fr 2fr;
    gap: var(--space-2);
    padding-top: var(--space-1);
  }
</style>
