<!-- One of my bets in full: the ticket itself, every leg, what was special about it, and sharing it to the feed. -->
<script lang="ts">
  import {callMessage, gameById, hub, me, shareBet} from '../../app/hub.svelte.ts';
  import {isUnseen} from '../../app/unseenResults.svelte.ts';
  import {haptic} from '../../kit/haptics.ts';
  import type {SheetProps} from '../../kit/sheets.svelte.ts';
  import {rise} from '../../kit/transitions.ts';
  import {betInWords} from '../../model/betWords.ts';
  import {BOOST_STAKE_LIMIT} from '../../model/odds.ts';
  import {betProfit} from '../../model/winSize.ts';
  import {betReason} from '../../model/reasons.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import {signed} from '../parts/figures.ts';
  import {pickerWords} from '../parts/followWords.ts';
  import FollowLink from '../parts/FollowLink.svelte';
  import HeldBet from '../parts/HeldBet.svelte';
  import {heldStateOf} from '../parts/heldBets.ts';
  import Icon from '../parts/Icon.svelte';
  import LegLine from '../parts/mine/LegLine.svelte';
  import ReasonBadge from '../parts/ReasonBadge.svelte';
  import ResultsLink from '../parts/ResultsLink.svelte';
  import SharePictureButton from '../parts/share/SharePictureButton.svelte';
  import Ticket from '../parts/Ticket.svelte';
  import {createTicker} from '../parts/ticker.svelte.ts';
  import {printOfBet} from '../parts/ticketPrint.ts';

  let {betId, close}: SheetProps & {betId: string} = $props();
  const bet = $derived(hub.myBets?.find((one) => one.id === betId) ?? null);
  const isParlay = $derived((bet?.legs.length ?? 0) > 1);
  const canShare = $derived(!!bet && bet.status === 'open' && !bet.isPractice && !bet.isShared);
  /** it settled and I have not watched it: the ticket stays as it was, and says where the result is */
  const isWaiting = $derived(!!bet && isUnseen(bet.id));
  const ticker = createTicker(1000);
  const isHeld = $derived(bet?.status === 'pending' || bet?.status === 'oddsChanged');
  const heldState = $derived(bet && isHeld ? heldStateOf(bet, false, ticker.now) : null);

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
          !isWaiting && (bet.status === 'won' || bet.status === 'lost') && ['Profit', signed(betProfit(bet))],
          !isWaiting && bet.settledAt && ['Settled', moment(bet.settledAt)],
          bet.isAllIn && ['All In', 'Every chip you had'],
          bet.boostPercent > 0 && [
            'Boost',
            `${bet.boostPercent}% added to winnings on the first ${BOOST_STAKE_LIMIT} chips`,
          ],
          bet.isPractice && ['Practice', 'Tracked, never counted'],
          !isWaiting &&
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
    {#if heldState}
      <HeldBet {bet} state={heldState} now={ticker.now} />
    {:else}
      <Ticket print={printOfBet(isWaiting ? {...bet, status: 'open'} : bet)} />
      {#if bet.status === 'open'}<p class="needs">{betInWords(bet.legs)}</p>{/if}
    {/if}
    {#if bet.pickReason || bet.tailedBetId || bet.fadedBetId}
      <div class="why">
        {#if bet.pickReason}<ReasonBadge reason={bet.pickReason} />{/if}
        <FollowLink {bet} onopen={close} />
      </div>
    {/if}
    {#if isWaiting}
      <ResultsLink count={1} {betId} onopen={close} />
    {:else}
      <div class="legs">
        {#each bet.legs as leg, index (leg.marketId)}<LegLine
            {leg}
            whose={pickerWords(bet, index)}
            isAlone={!isParlay}
            withPrice={isParlay}
          />{/each}
      </div>
    {/if}
    <dl>
      {#each facts as [name, value] (name)}<dt>{name}</dt>
        <dd>{value}</dd>{/each}
    </dl>
    {#if bet.status === 'won' && !isWaiting && !bet.isPractice}
      <SharePictureButton
        subject={{
          kind: 'ticket',
          print: printOfBet(bet),
          reason: betReason(bet, gameById),
          username: me()?.username ?? '',
        }}
      />
    {/if}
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
  .needs {
    font: var(--font-callout);
    text-wrap: pretty;
  }
  .why {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-3);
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
