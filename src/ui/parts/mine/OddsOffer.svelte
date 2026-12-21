<!-- A live bet whose odds changed while it waited: the old and the new terms, and the choice. Declining, or no answer in
     time, returns the stake. -->
<script lang="ts">
  import {answerOddsChange, callMessage} from '../../../app/hub.svelte.ts';
  import {offeredTerms} from '../../../app/mySeason.ts';
  import {rise} from '../../../kit/transitions.ts';
  import {OFFER_MS} from '../../../model/liveHold.ts';
  import {formatPrice, isSameOrBetterPrice} from '../../../model/odds.ts';
  import type {Bet} from '../../../model/types.ts';
  import HoldClock from './HoldClock.svelte';
  import {lineWords} from './progressWords.ts';

  let {bet}: {bet: Bet} = $props();
  const offer = $derived(offeredTerms(bet));
  let answering = $state<'accept' | 'decline' | null>(null);
  let problem = $state('');

  async function answer(accept: boolean) {
    answering = accept ? 'accept' : 'decline';
    problem = '';
    try {
      await answerOddsChange(bet.id, accept);
    } catch (error) {
      problem = callMessage(error);
    }
    answering = null;
  }
</script>

{#if offer}
  <div class="offer">
    <p class="problem">The odds changed while you waited.</p>
    <ul>
      {#each offer.legs as leg, index (index)}
        {const {before} = $derived(leg)}
        {#if leg.price !== before.price || leg.line !== before.line}
          <li>
            <span class="now">
              {leg.label}
              <strong>{formatPrice(leg.price)}</strong>
              {#if leg.line === before.line}
                <svg
                  class={[!isSameOrBetterPrice(leg.price, before.price) && 'down']}
                  viewBox="0 0 9 8"
                  aria-hidden="true"
                >
                  <path d="M4.5 0 9 8H0z" />
                </svg>
              {/if}
            </span>
            <span class="was">was {lineWords(before, before.line)} {formatPrice(before.price)}</span>
          </li>
        {/if}
      {/each}
    </ul>
    <HoldClock
      endsAt={offer.expiresAt}
      lasts={OFFER_MS}
      label="Offer ends in"
      overLabel="Offer ended. Your stake is on its way back."
    />
    <div class="answers">
      <button class="button" disabled={!!answering} onclick={() => answer(false)}>Decline</button>
      <button class="button primary" disabled={!!answering} onclick={() => answer(true)}>
        Accept to win {offer.toWin.toLocaleString('en-US')}
      </button>
    </div>
    {#if problem}<p class="problem" role="alert" in:rise>{problem}</p>{/if}
  </div>
{/if}

<style>
  .offer {
    padding: var(--space-3) var(--space-4) var(--space-4);
    background: var(--color-surface);
  }
  ul {
    display: grid;
    gap: var(--space-2);
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .now {
    font: var(--font-team);
  }
  .was {
    flex: none;
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  svg {
    display: inline-block;
    width: 9px;
    height: 8px;
    fill: var(--color-success);
  }
  .down {
    fill: var(--color-warm);
    rotate: 180deg;
  }
  .answers {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-2);
  }
  .answers + .problem {
    margin-top: var(--space-3);
  }
  /* turning off while the answer is on its way fades the words too */
  .answers .button {
    transition-property: transform, background-color, opacity, color;
  }
</style>
