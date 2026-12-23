<!-- Another member's bet, as much of it as I may see: the pick, how it is doing, the stake once it is public, and a
     button to tail it while its lines are still up. Enamel, not canary: it is theirs, not mine. -->
<script lang="ts">
  import {isSending, slip, tail} from '../../../app/betSlip.svelte.ts';
  import {canTail, hasOpenLines} from '../../../app/following.ts';
  import type {PublicBet} from '../../../app/hubSource.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {isBettingClosed} from '../../../app/table.svelte.ts';
  import {rise} from '../../../kit/transitions.ts';
  import {formatPrice, priceOf} from '../../../model/odds.ts';
  import FollowLink from '../FollowLink.svelte';
  import ReasonBadge from '../ReasonBadge.svelte';
  import {nameOf} from '../ticketPrint.ts';
  import LegLine from './LegLine.svelte';

  let {bet}: {bet: PublicBet} = $props();

  const OUTCOMES = {won: 'Won', lost: 'Lost', push: 'Push', void: 'Void'} as const;
  const outcome = $derived(bet.status in OUTCOMES ? OUTCOMES[bet.status as keyof typeof OUTCOMES] : null);
  const price = $derived(formatPrice(priceOf(bet)));
  const isParlay = $derived(bet.legs.length > 1);
  const chips = (count: number) => count.toLocaleString('en-US');
  const money = $derived(
    bet.stake === null || bet.payout === null
      ? `Stake hidden until ${isBettingClosed() ? 'everyone’s bets have turned over' : 'betting closes'}`
      : bet.status === 'won'
        ? `${chips(bet.stake)} paid ${chips(bet.payout)}`
        : outcome
          ? `${chips(bet.stake)} staked`
          : `${chips(bet.stake)} to win ${chips(bet.payout - bet.stake)}`,
  );
  const isTailed = $derived(slip.tailedBetId === bet.id);
  /** a line that is gone, or a leg whose market has not loaded, can't be tailed */
  const hasLines = $derived(hasOpenLines(bet));
  let isGone = $state(false);

  function follow() {
    isGone = !tail(bet);
    if (!isGone) navigator.push({screen: 'slip'});
  }
</script>

<article>
  <header>
    <span class="pick">{nameOf(bet)}</span>
    <span class="pick">{price}</span>
  </header>
  <p class="money">
    <span>{bet.isAllIn ? 'All In. ' : ''}{money}</span>
    {#if outcome}<strong class={bet.status}>{outcome}</strong>{/if}
  </p>
  {#if bet.pickReason || bet.tailedBetId || bet.fadedBetId}
    <div class="why">
      {#if bet.pickReason}<ReasonBadge reason={bet.pickReason} />{/if}
      <FollowLink {bet} />
    </div>
  {/if}
  <div class="legs">
    {#each bet.legs as leg (leg.marketId)}<LegLine {leg} isAlone={!isParlay} />{/each}
  </div>
  {#if canTail(bet)}
    {#if isTailed}
      <button class="button" onclick={() => navigator.push({screen: 'slip'})}>On your slip</button>
    {:else}
      <button class="button" disabled={!hasLines || isSending()} onclick={follow}>
        {isSending() ? 'Sending your bet…' : hasLines ? 'Tail this pick' : 'No line to tail right now'}
      </button>
    {/if}
    {#if isGone}<p class="problem" role="alert" in:rise>That line just came down. Try again in a moment.</p>{/if}
  {/if}
</article>

<style>
  article {
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-medium);
    background: var(--color-surface);
  }
  header,
  .money {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .pick {
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
  }
  .money {
    margin-top: 2px;
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  strong {
    color: var(--color-text);
  }
  .won {
    color: var(--color-success);
  }
  .why {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-3);
    padding-top: var(--space-1);
  }
  .legs {
    margin-top: 3px;
  }
  .button {
    width: 100%;
    margin: var(--space-1) 0 2px;
  }
</style>
