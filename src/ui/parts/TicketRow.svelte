<!-- A bet in a list: canary while it can still win, enamel once it is settled. A tap opens it; without `onclick` it only says
     how it went. -->
<script lang="ts">
  import Paper from './Paper.svelte';
  import type {TicketPrint, TicketState} from './ticketPrint.ts';

  let {print, onclick}: {print: TicketPrint; onclick?: () => void} = $props();

  const isLive = $derived(print.state === 'open' || print.state === 'pending' || print.state === 'draft');
  const OUTCOMES: Partial<Record<TicketState, string>> = {
    pending: 'Waiting on the book',
    won: 'Won',
    lost: 'Lost',
    push: 'Push',
    void: 'Void',
  };
  const outcome = $derived(OUTCOMES[print.state]);
</script>

<svelte:element
  this={onclick ? 'button' : 'div'}
  class={['ticketRow', !isLive && 'settled']}
  role={onclick ? 'button' : 'group'}
  {onclick}
>
  {#if isLive}<Paper edges="left" />{/if}
  <span class="words">
    <span class="pick">{print.pick}</span>
    <span class="small">{print.price}, {print.detail}</span>
  </span>
  <span class="numbers">
    <span class={['pick', print.state]}>{print.stake.toLocaleString('en-US')}</span>
    <span class={['small', print.state]}>
      {outcome ? outcome : `to win ${print.figure.toLocaleString('en-US')}`}{print.state === 'won'
        ? `, paid ${print.figure.toLocaleString('en-US')}`
        : ''}
    </span>
  </span>
</svelte:element>

<style>
  .ticketRow {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
    min-height: 66px;
    padding: var(--space-2) var(--space-4) var(--space-2) 22px;
    border: 0;
    background: none;
    color: var(--color-paper-ink);
    text-align: left;
    transition: transform var(--duration-fast) var(--ease-out);
  }
  button.ticketRow:active {
    transform: scale(0.98);
  }
  .settled {
    background: var(--color-surface);
    color: var(--color-text);
  }
  .words,
  .numbers {
    position: relative;
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .numbers {
    flex: none;
    text-align: right;
  }
  .pick {
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
  }
  .small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-caption);
    color: var(--color-paper-ink-soft);
  }
  .settled .small {
    color: var(--color-text-muted);
  }
  .settled .small.won {
    color: var(--color-success);
  }
</style>
