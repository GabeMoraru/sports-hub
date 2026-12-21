<!-- One of my bets in full: the ticket itself, every leg, what was special about it, and sharing it to the feed. -->
<script lang="ts">
  import {callMessage, hub, shareBet} from '../../app/hub.svelte.ts';
  import {haptic} from '../../kit/haptics.ts';
  import type {SheetProps} from '../../kit/sheets.svelte.ts';
  import {rise} from '../../kit/transitions.ts';
  import {holdEndsAt} from '../../model/liveHold.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import Icon from '../parts/Icon.svelte';
  import HoldClock from '../parts/mine/HoldClock.svelte';
  import LegLine from '../parts/mine/LegLine.svelte';
  import OddsOffer from '../parts/mine/OddsOffer.svelte';
  import Ticket from '../parts/Ticket.svelte';
  import {printOfBet} from '../parts/ticketPrint.ts';

  let {betId}: SheetProps & {betId: string} = $props();
  const bet = $derived(hub.myBets?.find((one) => one.id === betId) ?? null);
  const isParlay = $derived((bet?.legs.length ?? 0) > 1);
  const canShare = $derived(!!bet && bet.status === 'open' && !bet.isPractice && !bet.isShared);
  const endsAt = $derived(bet ? holdEndsAt(bet) : 0);

  const moment = (at: number) =>
    new Date(at).toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  const facts = $derived(
    bet
      ? [
          ['Placed', moment(bet.placedAt)],
          bet.settledAt && ['Settled', moment(bet.settledAt)],
          bet.isAllIn && ['All In', 'Every chip you had'],
          bet.boostPercent > 0 && ['Boost', `${bet.boostPercent}% more profit on the first 100 chips`],
          bet.isPractice && ['Practice', 'Tracked, never counted'],
          bet.status === 'rejected' && ['Not placed', 'The line closed while you waited. Your stake came back.'],
        ].filter((fact): fact is string[] => Array.isArray(fact))
      : [],
  );

  let isSharing = $state(false);
  let problem = $state('');
  async function share() {
    isSharing = true;
    problem = '';
    try {
      await shareBet(betId);
      haptic();
    } catch (error) {
      problem = callMessage(error);
    }
    isSharing = false;
  }
</script>

{#if bet}
  <div class="ticketSheet">
    <Ticket print={printOfBet(bet)} />
    {#if bet.status === 'pending'}
      <HoldClock
        {endsAt}
        lasts={Math.max(1, endsAt - bet.placedAt)}
        label="Waiting on the book"
        overLabel="Checking the latest price"
      />
    {:else if bet.status === 'oddsChanged'}
      <OddsOffer {bet} />
    {/if}
    <div class="legs">
      {#each bet.legs as leg (leg.marketId)}<LegLine {leg} isAlone={!isParlay} withPrice={isParlay} />{/each}
    </div>
    <dl>
      {#each facts as [name, value] (name)}<dt>{name}</dt>
        <dd>{value}</dd>{/each}
    </dl>
    {#if canShare}
      <div class="share">
        <button class="button" disabled={isSharing || hub.isOffline} onclick={share}>
          <Icon name="share" />Share to the feed
        </button>
        <p>Everyone sees the pick. Your stake stays hidden until betting closes.</p>
      </div>
    {:else if bet.isShared}
      <p class="shared" in:rise><Icon name="check" />On the feed</p>
    {/if}
    {#if problem}<p class="problem" role="alert" in:rise>{problem}</p>{/if}
  </div>
{:else}
  <EmptyState title="Ticket not found" text="It may belong to an older season." />
{/if}

<style>
  .ticketSheet {
    display: grid;
    gap: var(--space-4);
  }
  .legs {
    margin-block: calc(var(--space-2) * -1);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 6px var(--space-4);
    margin: 0;
    font: var(--font-callout);
  }
  dt {
    color: var(--color-text-muted);
  }
  dd {
    margin: 0;
    text-align: right;
    text-wrap: balance;
  }
  .share {
    display: grid;
    gap: var(--space-2);
  }
  .share .button {
    transition-property: transform, background-color, opacity, color;
  }
  .share p,
  .shared {
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-align: center;
  }
  .shared {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    font: var(--font-team);
    color: var(--color-text);
  }
</style>
