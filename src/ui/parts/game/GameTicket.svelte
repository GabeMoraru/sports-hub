<!-- One of my bets on this game, as a ticket with how it stands at the present score. A parlay lists its legs, each with
     its own standing. Canary while it can still win, enamel once it is settled. -->
<script lang="ts">
  import {gameById, statsOf} from '../../../app/hub.svelte.ts';
  import {formatPrice} from '../../../model/odds.ts';
  import {propProgress} from '../../../model/propProgress.ts';
  import type {Bet, BetLeg} from '../../../model/types.ts';
  import Paper from '../Paper.svelte';
  import PropCount from '../PropCount.svelte';
  import StatusFlap from '../StatusFlap.svelte';
  import TicketLine from '../TicketLine.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import StandingMark from './StandingMark.svelte';
  import {standingOf} from './standingWords.ts';

  let {bet}: {bet: Bet} = $props();

  const print = $derived(printOfBet(bet));
  const isOpen = $derived(bet.status === 'open');
  const isParlay = $derived(bet.legs.length > 1);
  const TONES = {ahead: 'good', behind: 'bad', level: 'plain'} as const;
  const RESULTS = {won: 'Won', lost: 'Lost', push: 'Push', void: 'Void'} as const;
  const result = $derived(bet.status in RESULTS ? RESULTS[bet.status as keyof typeof RESULTS] : '');
</script>

{#snippet how(leg: BetLeg)}
  {const standing = $derived(standingOf(leg, gameById(leg.gameId), statsOf(leg)))}
  {#if isOpen && leg.result === 'open' && gameById(leg.gameId)?.state === 'live' && standing.tone !== 'none'}
    <StatusFlap {leg} words={standing.words} tone={TONES[standing.tone]} align="end" />
  {:else}
    <StandingMark {standing} isOnPaper={isOpen} />
  {/if}
{/snippet}
{#snippet count(leg: BetLeg)}
  {const prop = $derived(propProgress(leg, statsOf(leg)))}
  {#if prop}<PropCount progress={prop} look="printed" />{/if}
{/snippet}

<article class={['ticket', !isOpen && 'settled']}>
  {#if isOpen}<Paper edges="left" />{/if}
  <div class="print">
    <TicketLine {print} detail="" />
    {#if isParlay}
      <ul>
        {#each bet.legs as leg (leg.marketId + leg.side)}
          <li>
            <span class="leg">{leg.label} <span class="soft">{formatPrice(leg.price)}</span></span>
            {@render how(leg)}
            {@render count(leg)}
          </li>
        {/each}
      </ul>
    {:else}
      {@render count(bet.legs[0])}
    {/if}
    <div class="row foot">
      <span class="soft">{bet.boostPercent ? `${bet.boostPercent}% boost` : ''}</span>
      {#if !isParlay && isOpen}
        {@render how(bet.legs[0])}
      {:else if result}
        <span class={['result', bet.status]}>{result}</span>
      {/if}
    </div>
  </div>
</article>

<style>
  .ticket {
    position: relative;
    color: var(--color-paper-ink);
  }
  .print {
    position: relative;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4) var(--space-3) 22px;
  }
  .settled {
    --ticket-soft: var(--color-text-muted);
    background: var(--color-surface);
    color: var(--color-text);
  }
  .row,
  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .foot,
  li {
    flex-wrap: wrap;
  }
  ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .leg {
    min-width: 0;
    font: var(--font-callout);
    font-weight: 600;
  }
  .soft {
    font: var(--font-callout);
    color: var(--color-paper-ink-soft);
  }
  .settled .soft {
    color: var(--color-text-muted);
  }
  .result {
    font: var(--font-team);
  }
  .won {
    color: var(--color-success);
  }
</style>
