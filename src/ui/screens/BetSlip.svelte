<!-- The bet slip, on the counter: the ticket it would print, my chips to push for the stake, and one button that places
     it. More than one pick, a parlay or singles, an exact stake and sharing are in the picks sheet. An accepted All In
     goes on to the big board. -->
<script lang="ts">
  import {
    acceptChanges,
    answerOffer,
    clearSlip,
    declineChanges,
    dropSentBets,
    placeSlip,
    removePick,
    setAllIn,
    setBoost,
    setStake,
    slip,
    slipView,
  } from '../../app/betSlip.svelte.ts';
  import {hub} from '../../app/hub.svelte.ts';
  import {isOutOfChips, lastStake} from '../../app/mySeason.ts';
  import {navigator, openTab, replaceScreen} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import TopBar from '../../kit/ui/TopBar.svelte';
  import {popIn, popOut, rise, slideOnResize} from '../../kit/transitions.ts';
  import {betInWords} from '../../model/betWords.ts';
  import {GAME_LIMIT, isUnsettled, MIN_STAKE} from '../../model/limits.ts';
  import {BOOST_PERCENT, BOOST_STAKE_LIMIT, formatPrice} from '../../model/odds.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import HeldBet from '../parts/HeldBet.svelte';
  import {heldStateOf} from '../parts/heldBets.ts';
  import {reprint} from '../parts/reprint.ts';
  import StakeLane from '../parts/StakeLane.svelte';
  import PlacedTicket from '../parts/PlacedTicket.svelte';
  import {createTicker} from '../parts/ticker.svelte.ts';
  import {kindOfMarket, numbersOf, printOfPlaced, printOfSlip} from '../parts/ticketPrint.ts';
  import {openExactStake, openPicks} from '../sheets/index.ts';

  const QUICK_STAKES = [25, 50, 100];

  const view = $derived(slipView());
  /** the bet as the book took it: a price that moves from here on is no longer this ticket's */
  const placed = $derived(
    view.phase === 'accepted' && slip.tickets.length === 1
      ? hub.myBets?.find((bet) => bet.id === slip.tickets[0].betId)
      : undefined,
  );
  const print = $derived(placed ? printOfPlaced(placed) : printOfSlip(view));
  const words = $derived(placed ? betInWords(placed.legs) : view.words);
  // out for the week: from here every bet is a practice bet, on chips that count for nothing
  const isPractice = $derived(isOutOfChips());
  const chips = $derived(isPractice ? GAME_LIMIT : (hub.chips ?? 0));
  const isEditing = $derived(view.phase === 'editing' || view.phase === 'rejected');
  const isShort = $derived(chips < MIN_STAKE);
  const stake = $derived(slip.isAllIn ? chips : (slip.stake ?? 0));
  const number = (value: number) => value.toLocaleString('en-US');

  // once it is sent, the counter keeps the chips as they were pushed: the bankroll changes when the book answers
  let counter = $state.raw({bankroll: 0, stake: 0});
  $effect.pre(() => {
    if (isEditing) counter = {bankroll: chips, stake: Math.min(stake, chips)};
    // opened again with the bet already sent: its chips lie across the line, the rest wait
    else if (!counter.bankroll) counter = {bankroll: chips + stake, stake};
  });

  /** a live bet of this slip the book has not placed yet: it stands here in the ticket's place until it is */
  const ticker = createTicker(1000);
  const heldBet = $derived(
    hub.myBets?.find(
      (bet) => isUnsettled(bet) && bet.status !== 'open' && slip.tickets.some((ticket) => ticket.betId === bet.id),
    ),
  );
  const heldState = $derived(heldBet ? heldStateOf(heldBet, false, ticker.now) : null);
  const isOffered = $derived(heldState === 'offered');
  /** a pick whose line is locked or gone */
  const stuckPick = $derived(isEditing ? view.picks.find((pick) => pick.problem) : undefined);
  const room = $derived(view.room && !slip.isAllIn ? view.room : null);
  const mostNow = $derived(Math.min(chips, room?.chips ?? chips));

  /** The stake of my last bet, offered while there is none, on a single bet or a parlay that can take it. It has the
      boost's place: that means nothing before there is a stake. */
  const sameAgain = $derived.by(() => {
    const last = lastStake();
    return isEditing && !stake && !stuckPick && view.room && last !== null && last <= mostNow ? last : null;
  });

  function push(next: number) {
    if (next >= chips && chips > 0 && view.canAllIn) {
      if (!slip.isAllIn) setAllIn(true);
    } else setStake(next || null);
  }

  const boostWords = $derived(view.picks[0]?.hasGameBoost ? 'This game’s own boost.' : `${view.boostsLeft} left.`);
  const isBoosted = $derived(view.picks.length === 1 && !!view.picks[0].isBoosted);
  const limitWords = ({chips: most, isLive}: {chips: number; isLive: boolean}) =>
    most < MIN_STAKE
      ? `You’re at the ${isLive ? 'live ' : ''}limit for this game.`
      : `Up to ${number(most)} ${isLive ? 'live ' : ''}chips on this game.`;
  /** what accepting takes: the price, with the line when that moved too */
  const newOdds = $derived.by(() => {
    if (view.parlayPrice !== null) return formatPrice(view.parlayPrice);
    const [pick, ...others] = view.picks;
    if (!pick || others.length) return null;
    const hasNewLine = !!pick.change && pick.change.line !== pick.line;
    return numbersOf(kindOfMarket(pick.marketId), hasNewLine ? pick.line : null, pick.price);
  });

  const status = $derived.by(() => {
    if (view.phase === 'accepted') return 'Good luck. It’s in My bets.';
    if (view.message) return view.message;
    if (view.phase === 'pending') return 'You can leave: the answer shows in My bets too.';
    if (isOffered) return '';
    if (isPractice) return 'You’re out of chips this week. This is a practice bet: it won’t count.';
    if (isShort) return 'The smallest bet is 25 chips. Wait for your open bets to settle.';
    if (slip.isAllIn) return 'One a week. If it loses, you’re out.';
    if (view.countingChips !== null)
      return `${number(view.countingChips)} of ${number(view.totalStake)} chips count toward your week.`;
    if (isBoosted) return `+${BOOST_PERCENT}% winnings on your first ${BOOST_STAKE_LIMIT} chips.`;
    const limit = room && room.chips < chips ? limitWords(room) : '';
    return view.totalStake ? `${number(chips - view.totalStake)} chips stay in your bankroll.` : limit;
  });
  const isProblem = $derived(!!view.message && view.phase !== 'accepted');

  const action = $derived.by((): {label: string; run?: () => void} => {
    if (view.phase === 'placing') return {label: 'Sending your bet…'};
    if (view.phase === 'accepted') return {label: 'Done', run: leave};
    if (view.phase === 'pending') return {label: 'See my bets', run: leaveForBets};
    if (view.phase === 'oddsChanged' || view.needsAccept)
      return {label: `Accept ${newOdds ?? 'the new odds'}`, run: acceptChanges};
    if (!view.totalStake) return {label: 'Set a stake'};
    const label = slip.isAllIn
      ? `Go all in: ${number(view.totalStake)}`
      : `Place ${number(view.totalStake)} ${isPractice ? 'practice ' : ''}chips`;
    return {label, run: view.canPlace ? () => void placeSlip().then(dropIfLeft) : undefined};
  });

  /** a bet the book has is not left behind on the dock, where it would look unplaced */
  function leave() {
    navigator.pop(dropSentBets);
  }
  /** the answer came after I had left */
  function dropIfLeft() {
    if (navigator.current.screen !== 'slip') dropSentBets();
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

  const isAsked = $derived(view.phase === 'oddsChanged' || view.needsAccept);
  const hasBoost = $derived(view.canBoost && view.picks.length === 1 && isEditing && !stuckPick && !isAsked);
</script>

<Screen id="slip" title="Bet slip" immersive onback={leave}>
  <TopBar title="Bet slip" onback={leave}>
    {#snippet actions()}
      {#if print && isEditing}
        <button class="edit" id="openPicks" onclick={openPicks} {@attach reprint(view.picks.length)}>
          {view.picks.length > 1 ? `${view.picks.length} picks` : 'Edit'}
        </button>
      {/if}
    {/snippet}
  </TopBar>
  {#if !print}
    <div class="empty" in:rise>
      <EmptyState title="Nothing on your slip" text="Tap a price on the board to put it here.">
        {#snippet action()}
          <button class="button primary" id="backToOdds" onclick={() => openTab('odds')}>See the odds</button>
        {/snippet}
      </EmptyState>
    </div>
  {:else}
    <div class="slip">
      {#if heldBet && heldState}
        <div in:rise>
          <HeldBet
            bet={heldBet}
            state={heldState}
            now={ticker.now}
            onanswer={(accept) => answerOffer(accept).then(dropIfLeft)}
          />
        </div>
      {:else}
        <PlacedTicket {print} bet={placed} onstake={() => void openExactStake()} isStakeLocked={!isEditing} {words} />
      {/if}
      <div class="counter" {@attach slideOnResize}>
        <StakeLane bankroll={counter.bankroll} stake={counter.stake} isLocked={!isEditing || isShort} onstake={push} />
        <p class={['status', isProblem && 'problem']} role="status" {@attach reprint(status)}>{status}</p>
      </div>
      <div class="controls">
        {#if view.phase === 'accepted'}
          {#await import('../parts/notifications/KnowResults.svelte') then { default: KnowResults }}
            <KnowResults />
          {/await}
        {/if}
        {#if isEditing}
          <div class="quick">
            {#each QUICK_STAKES as amount (amount)}
              <button
                class="button"
                disabled={stake + amount > mostNow || slip.isAllIn}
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
          {#if sameAgain !== null}
            <button
              class="button"
              id="sameStake"
              in:popIn
              out:popOut
              aria-label="Last stake: {number(sameAgain)}, the same again"
              onclick={() => setStake(sameAgain)}
            >
              Last stake: {number(sameAgain)}
            </button>
          {:else if hasBoost}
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
          {#if stuckPick}
            <button
              class="button"
              id="removePick"
              aria-label="Remove {stuckPick.label}"
              onclick={() => removePick(stuckPick.key)}
            >
              Remove pick
            </button>
          {:else if isAsked && isEditing}
            <button class="button" id="declineOdds" onclick={declineChanges}>Decline</button>
          {/if}
          {#if !isOffered}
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
          {/if}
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
  .slip {
    /* Ticket.svelte asks how tall this is: a small phone's ticket gives its height to the chips */
    container: tight / size;
    overflow: hidden auto;
  }
  .counter {
    display: flex;
    flex-direction: column;
    /* never too small to push: past this the slip scrolls */
    flex: 1 1 0;
    min-height: 140px;
    margin-inline: calc(var(--page-gutter) * -1);
  }
  .controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    padding-top: var(--space-2);
  }
  /* one line's room, said or not: the chips above keep their place */
  .status {
    min-height: 1.35em;
    margin-inline: var(--page-gutter);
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
    padding-inline: var(--space-3);
    min-height: 54px;
  }
  .actions .primary {
    flex: 1;
    min-width: 0;
  }
  .boost {
    padding-inline: var(--space-4);
    font-stretch: var(--width-figure);
  }
</style>
