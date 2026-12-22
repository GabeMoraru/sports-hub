<!-- After several results: what they came to, and one line for each. Also where "Skip all" lands, so nothing is lost by it. -->
<script lang="ts">
  import {gameById} from '../../../app/hub.svelte.ts';
  import {reveal} from '../../../kit/transitions.ts';
  import {betReason} from '../../../model/reasons.ts';
  import type {Bet} from '../../../model/types.ts';
  import {betProfit} from '../../../model/winSize.ts';
  import LampDigits from '../LampDigits.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import {signed} from '../figures.ts';

  let {bets}: {bets: Bet[]} = $props();

  const net = $derived(bets.filter((bet) => !bet.isPractice).reduce((sum, bet) => sum + betProfit(bet), 0));
  const count = (status: Bet['status']) => bets.filter((bet) => bet.status === status).length;
  const returned = $derived(bets.length - count('won') - count('lost'));
  const summary = $derived(
    [
      count('won') && `${count('won')} won`,
      count('lost') && `${count('lost')} lost`,
      returned && `${returned} returned`,
    ]
      .filter(Boolean)
      .join(', '),
  );
  const amountOf = (bet: Bet) => (bet.status === 'won' || bet.status === 'lost' ? signed(betProfit(bet)) : 'Returned');
</script>

<div class="tally">
  <div class="total">
    <div>
      <h2>{bets.length} results</h2>
      <p>{summary}</p>
    </div>
    <div class="net">
      <span class="well"><LampDigits value={net} withPlus pitch={4} label="{signed(net)} chips in all" /></span>
      <span class="unit" aria-hidden="true">chips in all</span>
    </div>
  </div>
  <ul {@attach reveal}>
    {#each bets as bet (bet.id)}
      {const print = $derived(printOfBet(bet))}
      <li>
        <span class="words">
          <span class="pick">{print.pick}</span>
          <span class="reason">{betReason(bet, gameById)}{bet.isPractice ? '. Practice' : ''}</span>
        </span>
        <span class={['amount', bet.status]}>{amountOf(bet)}</span>
      </li>
    {/each}
  </ul>
</div>

<style>
  .tally {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    touch-action: var(--screen-touch-action);
    padding: calc(var(--top-clear) + 56px) var(--page-gutter) calc(var(--bottom-clear) + 50px + var(--space-8));
  }
  .total {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding-bottom: var(--space-4);
  }
  h2 {
    font: var(--font-large-title);
    font-stretch: var(--width-figure);
  }
  .total p,
  .unit {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .net {
    display: grid;
    justify-items: end;
    gap: var(--space-1);
  }
  .well {
    padding: 9px 11px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    min-height: 60px;
    padding: var(--space-2) 0;
    box-shadow: var(--shadow-groove);
  }
  .words {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .pick {
    font: var(--font-team);
    font-stretch: var(--width-figure);
  }
  .reason {
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .amount {
    flex: none;
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
  }
  .won {
    color: var(--color-success);
  }
  .push,
  .void,
  .rejected {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
</style>
