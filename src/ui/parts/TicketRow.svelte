<!-- A bet in a list: canary while it can still win, enamel once it is settled, an open frame while the book holds it (not
     a ticket yet). A tap opens it. -->
<script lang="ts">
  import Paper from './Paper.svelte';
  import TicketLine from './TicketLine.svelte';
  import {HELD_WORDS, type TicketPrint, type TicketState} from './ticketPrint.ts';

  let {print, onclick}: {print: TicketPrint; onclick: () => void} = $props();

  const isHeld = $derived(print.state === 'pending');
  const isOnPaper = $derived(print.state === 'open' || print.state === 'draft');
  const NOTES: Partial<Record<TicketState, string>> = {won: 'Won', lost: 'Lost', push: 'Push', void: 'Void'};
</script>

<button
  class={['ticketRow', !isOnPaper && 'offPaper', isHeld && 'held', !isHeld && !print.detail && 'oneLine']}
  {onclick}
>
  {#if isOnPaper}<Paper edges="left" />{/if}
  <TicketLine
    {print}
    detail={isHeld ? HELD_WORDS : print.detail}
    note={NOTES[print.state] ?? ''}
    tone={print.state === 'won' ? 'won' : ''}
  />
</button>

<style>
  .ticketRow {
    position: relative;
    display: grid;
    align-items: center;
    width: 100%;
    min-height: 62px;
    padding: var(--space-2) var(--space-4) var(--space-2) 22px;
    border: 0;
    background: none;
    color: var(--color-paper-ink);
    text-align: left;
    transition: transform var(--duration-fast) var(--ease-out);
  }
  .oneLine {
    min-height: calc(46 * var(--pt));
  }
  .ticketRow:active {
    transform: scale(0.98);
  }
  .offPaper {
    --ticket-soft: var(--color-text-muted);
    background: var(--color-surface);
    color: var(--color-text);
  }
  .held {
    border: 1.5px dashed var(--color-text-faint);
    border-radius: var(--radius-flap);
    background: none;
  }
</style>
