<!-- An open bet as it stands right now: the ticket's top on canary, and under the tear how each leg is doing, the hold it
     is waiting out, or the changed odds to answer. A tap opens the whole ticket. -->
<script lang="ts">
  import {holdEndsAt} from '../../../model/liveHold.ts';
  import type {Bet} from '../../../model/types.ts';
  import {openTicket} from '../../sheets/index.ts';
  import Paper from '../Paper.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import HoldClock from './HoldClock.svelte';
  import LegLine from './LegLine.svelte';
  import OddsOffer from './OddsOffer.svelte';

  let {bet}: {bet: Bet} = $props();
  const print = $derived(printOfBet(bet));
  const isAlone = $derived(bet.legs.length === 1);
  const extras = $derived(
    [bet.isAllIn && 'All In', bet.boostPercent > 0 && `${bet.boostPercent}% boost`, bet.isPractice && 'Practice']
      .filter(Boolean)
      .join(', '),
  );
  const endsAt = $derived(holdEndsAt(bet));
</script>

<article class="openTicket">
  <button onclick={() => openTicket(bet.id)} aria-label="{print.pick} {print.price}, open the ticket">
    <span class="stub">
      <Paper edges="left" />
      <span class="line">
        <span class="pick">{print.pick}</span>
        <span class="pick">{print.price}</span>
      </span>
      <span class="line small">
        <span>{isAlone ? print.detail : `${bet.legs.length} picks, all must win`}</span>
        <span>{print.stake.toLocaleString('en-US')} to win {print.figure.toLocaleString('en-US')}</span>
      </span>
      {#if extras}<span class="small">{extras}</span>{/if}
    </span>
    {#if bet.status !== 'oddsChanged'}
      <span class="board">
        {#if bet.status === 'pending'}
          <HoldClock
            {endsAt}
            lasts={Math.max(1, endsAt - bet.placedAt)}
            label="Waiting on the book"
            overLabel="Checking the latest price"
          />
        {/if}
        {#each bet.legs as leg (leg.marketId)}<LegLine {leg} {isAlone} />{/each}
      </span>
    {/if}
  </button>
  {#if bet.status === 'oddsChanged'}<OddsOffer {bet} />{/if}
</article>

<style>
  button {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
    transition: transform var(--duration-fast) var(--ease-out);
  }
  button:active {
    transform: scale(0.98);
  }
  .stub {
    position: relative;
    display: grid;
    gap: 3px;
    padding: 11px var(--space-4) 11px 22px;
    color: var(--color-paper-ink);
  }
  .line {
    position: relative;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .line > :last-child {
    flex: none;
  }
  .pick {
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
  }
  .small {
    position: relative;
    font: var(--font-caption);
    color: var(--color-paper-ink-soft);
  }
  .board {
    display: block;
    padding: 3px var(--space-4);
    background: var(--color-surface);
  }
</style>
