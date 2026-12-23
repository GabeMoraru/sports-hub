<!-- An open bet as it stands right now: the ticket's top on canary, and under the tear how each leg is doing. A tap opens
     the whole ticket. -->
<script lang="ts">
  import type {Bet} from '../../../model/types.ts';
  import {openTicket} from '../../sheets/index.ts';
  import {followWords, pickerWords} from '../followWords.ts';
  import Paper from '../Paper.svelte';
  import TicketLine from '../TicketLine.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import LegLine from './LegLine.svelte';

  let {bet}: {bet: Bet} = $props();
  const print = $derived(printOfBet(bet));
  const isAlone = $derived(bet.legs.length === 1);
  const follows = $derived(followWords(bet));
  const detail = $derived(isAlone ? print.detail : `${bet.legs.length} picks, all must win`);
  const extras = $derived(
    [bet.isAllIn && 'All In', bet.boostPercent > 0 && `${bet.boostPercent}% boost`, bet.isPractice && 'Practice']
      .filter(Boolean)
      .join(', '),
  );
</script>

<article class="openTicket">
  <button onclick={() => openTicket(bet.id)}>
    <span class="stub">
      <Paper edges="left" />
      <TicketLine {print} detail={follows ? `${detail}, ${follows}` : detail} note={extras} />
    </span>
    <span class="board">
      {#each bet.legs as leg, index (leg.marketId)}<LegLine
          {leg}
          {isAlone}
          isMineOpen
          whose={pickerWords(bet, index)}
        />{/each}
    </span>
  </button>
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
    display: block;
    padding: 11px var(--space-4) 11px 22px;
    color: var(--color-paper-ink);
  }
  .board {
    display: block;
    padding: 3px var(--space-4);
    background: var(--color-surface);
  }
</style>
