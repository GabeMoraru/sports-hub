<!-- The bet slip, docked above the tab bar: a ticket standing out of its slot. A tap opens it. -->
<script lang="ts">
  import {slipView} from '../../app/betSlip.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import {popIn, pulse, rise} from '../../kit/transitions.ts';
  import {formatPrice} from '../../model/odds.ts';
  import FlapCard from './FlapCard.svelte';
  import {riffleFigures} from './flapFaces.ts';
  import Icon from './Icon.svelte';
  import Paper from './Paper.svelte';
  import {HELD_WORDS, parlayName} from './ticketPrint.ts';

  const view = $derived(slipView());
  const first = $derived(view.picks[0]);
  const isParlay = $derived(view.mode === 'parlay' && view.picks.length > 1);
  const price = $derived(isParlay ? view.parlayPrice : view.picks.length === 1 ? (first?.price ?? null) : null);
  const title = $derived(
    view.picks.length === 1
      ? (first?.label ?? '')
      : isParlay
        ? parlayName(view.picks.length, view.isSameGame)
        : `${view.picks.length} single bets`,
  );
  // a pick that can't be bet as it stands says so here too
  const isStopped = $derived(view.needsAccept || view.picks.some((pick) => pick.problem));
  // sent from here on: it must not read as a bet still to be placed
  const PHASES: Partial<Record<typeof view.phase, string>> = {accepted: 'Placed', pending: HELD_WORDS};
  const detail = $derived(
    PHASES[view.phase] ||
      (isStopped && view.message) ||
      (view.picks.length === 1 ? first?.gameLabel : view.picks.map((pick) => pick.label).join(', ')),
  );
</script>

<button
  class="dock"
  id="openSlip"
  aria-label="Open bet slip: {title}{price === null ? '' : `, ${formatPrice(price)}`}"
  onclick={() => navigator.push({screen: 'slip'})}
  transition:rise|global={{y: 70}}
>
  <Paper edges="top" />
  <span class="print">
    <span class="count" {@attach pulse(view.picks.length)}>{view.picks.length}</span>
    <span class="words" {@attach pulse(title + detail)}>
      <span class="title">{title}</span>
      <span class="detail">{detail}</span>
    </span>
    {#if price !== null && view.isSameGame}
      <!-- the book's own price for the pair, not the two multiplied: posted on a flap as the second pick joins -->
      <span class="posted" in:popIn>
        <FlapCard face={{upper: null, lower: formatPrice(price)}} riffle={riffleFigures} postDelay={90} />
      </span>
    {:else if price !== null}<span class="price" in:popIn {@attach pulse(price)}>{formatPrice(price)}</span>{/if}
    <Icon name="chevronUp" />
  </span>
</button>

<style>
  .dock {
    position: relative;
    display: block;
    width: calc(100% - 20px);
    height: var(--dock-height);
    margin: 0 10px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-paper-ink);
    text-align: left;
    filter: drop-shadow(0 -4px 10px rgb(0 0 0 / 0.35));
  }
  .print {
    position: absolute;
    inset: 5px var(--space-3) 0;
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .count {
    flex: none;
    min-width: 26px;
    padding: 5px 0;
    border-radius: var(--radius-flap);
    background: var(--color-paper-ink);
    color: var(--color-paper);
    font: var(--font-flap-line);
    text-align: center;
  }
  .words {
    flex: 1;
    min-width: 0;
  }
  .posted {
    flex: none;
    width: calc(66 * var(--pt));
  }
  .title,
  .price {
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
  }
  .title,
  .detail {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .detail {
    font: var(--font-caption);
    color: var(--color-paper-ink-soft);
  }
</style>
