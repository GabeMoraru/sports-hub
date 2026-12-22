<!-- The bet slip, on the counter: the ticket it would print, my chips to push for the stake, and one button that places
     it. More than one pick, a parlay or singles, an exact stake and sharing are in the picks sheet. An accepted All In
     goes on to the big board. -->
<script lang="ts">
  import {
    acceptChanges,
    answerOffer,
    clearSlip,
    placeSlip,
    setAllIn,
    setBoost,
    setStake,
    slip,
    slipView,
  } from '../../app/betSlip.svelte.ts';
  import {hub, marketById} from '../../app/hub.svelte.ts';
  import {navigator, openTab, replaceScreen} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import TopBar from '../../kit/ui/TopBar.svelte';
  import {popIn, popOut} from '../../kit/transitions.ts';
  import {GAME_LIMIT, isBroke, MIN_STAKE} from '../../model/limits.ts';
  import {BOOST_PERCENT, formatPrice} from '../../model/odds.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import {reprint} from '../parts/reprint.ts';
  import StakeLane from '../parts/StakeLane.svelte';
  import Ticket from '../parts/Ticket.svelte';
  import {printOfSlip} from '../parts/ticketPrint.ts';
  import {openPicks} from '../sheets/index.ts';

  const QUICK_STAKES = [25, 50, 100];

  const view = $derived(slipView());
  const print = $derived(printOfSlip(view, (marketId) => marketById(marketId)?.kind ?? null));
  // out for the week: from here every bet is a practice bet, on chips that count for nothing
  const isPractice = $derived(
    hub.chips !== null &&
      isBroke(
        hub.chips,
        (hub.myBets ?? []).filter((bet) => bet.weekId === hub.week?.id),
      ),
  );
  const chips = $derived(isPractice ? GAME_LIMIT : (hub.chips ?? 0));
  const isEditing = $derived(view.phase === 'editing' || view.phase === 'rejected');
  const isShort = $derived(chips < MIN_STAKE);
  const stake = $derived(slip.isAllIn ? chips : (slip.stake ?? 0));
  const number = (value: number) => value.toLocaleString('en-US');

  // once it is sent, the counter keeps the chips as they were pushed: the bankroll changes when the book answers
  let counter = $state.raw({bankroll: 0, stake: 0});
  $effect.pre(() => {
    if (isEditing) counter = {bankroll: chips, stake: Math.min(stake, chips)};
  });

  /** a live bet held on a worse price: its new terms, waiting for an answer */
  const heldTicket = $derived(slip.tickets.find((ticket) => ticket.phase === 'oddsChanged' && ticket.betId));
  const heldPrice = $derived(hub.myBets?.find((bet) => bet.id === heldTicket?.betId)?.offeredPrice ?? null);

  function push(next: number) {
    if (next >= chips && chips > 0 && view.canAllIn) {
      if (!slip.isAllIn) setAllIn(true);
    } else setStake(next || null);
  }

  const status = $derived.by(() => {
    if (view.phase === 'accepted') return 'Good luck. It’s in My bets.';
    if (view.phase === 'pending') return 'The book is holding your live bet for a moment. The answer shows here.';
    if (heldTicket)
      return `The price moved${heldPrice === null ? '' : ` to ${formatPrice(heldPrice)}`}. Still want it?`;
    if (view.message) return view.message;
    if (isPractice) return 'You’re out of chips this week. This is a practice bet: it won’t count.';
    if (isShort) return 'The smallest bet is 25 chips. Wait for your open bets to settle.';
    if (slip.isAllIn) return 'That’s your whole bankroll, once a week.';
    return `${number(chips - view.totalStake)} chips stay in your bankroll.`;
  });
  const isProblem = $derived(!!heldTicket || (!!view.message && view.phase !== 'accepted'));

  const action = $derived.by((): {label: string; run?: () => void} => {
    if (view.phase === 'placing') return {label: 'Sending your bet…'};
    if (view.phase === 'accepted') return {label: 'Done', run: finish};
    if (view.phase === 'pending') return {label: 'See my bets', run: leaveForBets};
    if (heldTicket) return {label: 'Take the new price', run: () => void answerOffer(true)};
    if (view.phase === 'oddsChanged' || view.needsAccept) return {label: 'Accept the new odds', run: acceptChanges};
    if (!view.totalStake) return {label: 'Push chips to set a stake'};
    const label = slip.isAllIn
      ? `Go all in: ${number(view.totalStake)}`
      : `Place ${number(view.totalStake)} ${isPractice ? 'practice ' : ''}chips`;
    return {label, run: view.canPlace ? () => void placeSlip() : undefined};
  });

  function finish() {
    navigator.pop(clearSlip);
  }
  function leaveForBets() {
    clearSlip();
    openTab('bets');
  }

  // an accepted All In is the big moment: it goes up on the board
  let wasAllIn = false;
  $effect(() => {
    if (isEditing) wasAllIn = slip.isAllIn;
    const betId = slip.tickets[0]?.betId;
    if (view.phase !== 'accepted' || !wasAllIn || !betId) return;
    wasAllIn = false;
    replaceScreen({screen: 'allIn', betId});
    clearSlip();
  });

  const boostWords = $derived(
    view.picks[0]?.hasGameBoost ? 'the boosted game’s own' : `${view.boostsLeft} left this week`,
  );
  const hasBoost = $derived(view.canBoost && view.picks.length === 1 && isEditing);
</script>

<Screen id="slip" title="Bet slip" immersive onback={() => navigator.pop()}>
  <TopBar title="Bet slip" onback={() => navigator.pop()}>
    {#snippet actions()}
      {#if print && isEditing}
        <button class="edit" id="openPicks" onclick={openPicks} {@attach reprint(view.picks.length)}>
          {view.picks.length > 1 ? `${view.picks.length} picks` : 'Edit'}
        </button>
      {/if}
    {/snippet}
  </TopBar>
  {#if !print}
    <div class="empty">
      <EmptyState title="Nothing on your slip" text="Tap a price on the board to put it here.">
        {#snippet action()}
          <button class="button primary" id="backToOdds" onclick={() => openTab('odds')}>See the odds</button>
        {/snippet}
      </EmptyState>
    </div>
  {:else}
    <div class="slip">
      <Ticket {print} />
      <div class="counter">
        <StakeLane bankroll={counter.bankroll} stake={counter.stake} isLocked={!isEditing || isShort} onstake={push} />
      </div>
      <div class="controls">
        <p class={['status', isProblem && 'problem']} role="status" {@attach reprint(status)}>{status}</p>
        {#if isEditing}
          <div class="quick">
            {#each QUICK_STAKES as amount (amount)}
              <button
                class="button"
                disabled={stake + amount > chips || slip.isAllIn}
                aria-label="Add {amount} chips"
                onclick={() => setStake(stake + amount)}
              >
                +{amount}
              </button>
            {/each}
            <button
              class={['button allIn', slip.isAllIn && 'on']}
              id="allIn"
              aria-pressed={slip.isAllIn}
              disabled={!view.canAllIn}
              onclick={() => setAllIn(!slip.isAllIn)}
            >
              All in
            </button>
          </div>
        {/if}
        <div class="actions">
          {#if hasBoost}
            <button
              class={['button boost', slip.boostOn && 'on']}
              id="boost"
              in:popIn
              out:popOut
              aria-pressed={!!slip.boostOn}
              aria-label="{BOOST_PERCENT}% boost, {boostWords}"
              onclick={() => setBoost(!slip.boostOn)}
            >
              {BOOST_PERCENT}% boost
            </button>
          {/if}
          {#if heldTicket}
            <button class="button" id="declineOffer" onclick={() => void answerOffer(false)}>No thanks</button>
          {/if}
          <!-- only said to be disabled while the bet is sent: a disabled button would lose the focus -->
          <button
            class="button primary"
            id="placeBet"
            disabled={!action.run && view.phase !== 'placing'}
            aria-disabled={view.phase === 'placing' || undefined}
            onclick={() => action.run?.()}
          >
            <span {@attach reprint(`${action.label} ${hasBoost}`)}>{action.label}</span>
          </button>
        </div>
      </div>
    </div>
  {/if}
</Screen>

<style>
  .slip,
  .empty {
    display: flex;
    flex-direction: column;
    height: 100%;
    padding: calc(var(--top-clear) + 54px) var(--page-gutter) var(--bottom-clear);
  }
  .counter {
    position: relative;
    flex: 1;
    min-height: 0;
    margin-inline: calc(var(--page-gutter) * -1);
  }
  .controls {
    display: grid;
    gap: var(--space-2);
  }
  .status {
    min-height: 20px;
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .problem {
    font-weight: 600;
    color: var(--color-warm);
  }
  .edit {
    min-width: var(--tap-min);
    min-height: var(--tap-min);
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    font: var(--font-headline);
  }
  .edit:active {
    color: var(--color-text-muted);
  }
  .quick {
    display: grid;
    grid-template-columns: repeat(3, 1fr) 1.3fr;
    gap: var(--space-2);
  }
  .quick .button {
    min-height: 46px;
    padding: 0;
    font-stretch: var(--width-figure);
  }
  .allIn:enabled {
    background: transparent;
    box-shadow: inset 0 0 0 2px var(--color-text);
  }
  .allIn.on,
  .boost.on {
    background: var(--color-text);
    color: var(--color-on-accent);
  }
  .actions {
    display: flex;
    gap: var(--space-2);
  }
  .actions .button {
    min-height: 54px;
  }
  .actions .primary {
    flex: 1;
  }
  .boost {
    font-stretch: var(--width-figure);
  }
</style>
