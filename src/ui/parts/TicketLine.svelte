<!-- The line every ticket starts with, each thing in the same place wherever a bet shows: the pick with its odds beside it,
     and on the right the money, "150 to win 132". Under it, what the pick is on, and a word on how it stands. -->
<script lang="ts">
  import {moneyOf, type TicketPrint} from './ticketPrint.ts';

  let {
    print,
    detail = print.detail,
    note = '',
    tone = '',
  }: {print: TicketPrint; /** '': none */ detail?: string; note?: string; tone?: 'won' | ''} = $props();
</script>

<span class="ticketLine">
  <span class="pick">
    {print.pick}
    <span class="price">{print.price}</span>
  </span>
  <span class="money">{moneyOf(print)}</span>
  {#if detail || note}
    <span class="small">{detail}</span>
    <span class={['small note', tone]}>{note}</span>
  {/if}
</span>

<style>
  .ticketLine {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 2px var(--space-3);
  }
  .pick {
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
    overflow-wrap: break-word;
  }
  .price {
    font: var(--font-callout);
    font-stretch: var(--width-figure);
    font-weight: 600;
    white-space: nowrap;
    color: var(--ticket-soft, var(--color-paper-ink-soft));
  }
  .money {
    font: var(--font-team);
    font-stretch: var(--width-figure);
    white-space: nowrap;
    text-align: right;
  }
  .small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-caption);
    color: var(--ticket-soft, var(--color-paper-ink-soft));
  }
  .small:not(.note) {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
  }
  .note {
    text-align: right;
  }
  .won {
    color: var(--color-success);
  }
</style>
