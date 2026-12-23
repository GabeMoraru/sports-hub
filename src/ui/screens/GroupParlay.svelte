<!-- One group parlay: what it needs and until when, the ticket on its machine (parts/group/GroupTicket.svelte), and what I may
     do with it now: put a pick from my slip on it, take mine back, lock it, bet it. Everyone who has it open sees each
     change happen. -->
<script lang="ts">
  import {isSending, takeGroupParlay} from '../../app/betSlip.svelte.ts';
  import {canTail} from '../../app/following.ts';
  import {
    addToGroupParlay,
    canTakePick,
    groupCandidates,
    groupParlayById,
    lockGroupParlay,
    takeBackGroupPick,
    type GroupCandidate,
  } from '../../app/groupParlays.ts';
  import {callMessage, gameById, hub, showGame} from '../../app/hub.svelte.ts';
  import {isOutOfChips} from '../../app/mySeason.ts';
  import {navigator, openTab, replaceScreen} from '../../app/navigation.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {fold, rise, slideOnResize} from '../../kit/transitions.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {MAX_GROUP_LEGS, MIN_GROUP_LEGS} from '../../model/groupParlay.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import GroupTicket from '../parts/group/GroupTicket.svelte';
  import {groupEnd, groupStatus, groupTitle} from '../parts/group/groupWords.ts';
  import {nameOf} from '../parts/names.ts';
  import OfflineLine from '../parts/OfflineLine.svelte';
  import {reprint} from '../parts/reprint.ts';
  import {createTicker} from '../parts/ticker.svelte.ts';
  import {openTicket} from '../sheets/index.ts';

  let {groupParlayId}: {groupParlayId: string} = $props();

  const ticker = createTicker(1000);
  const view = $derived(groupParlayById(groupParlayId, ticker.now));
  // a prop's price comes only while its game is held
  const propGames = $derived(
    (view?.legs ?? [])
      .filter(({leg}) => leg.prop && gameById(leg.gameId)?.state === 'scheduled')
      .map(({leg}) => leg.gameId)
      .sort()
      .join(' '),
  );
  $effect(() => {
    const releases = propGames ? propGames.split(' ').map(showGame) : [];
    return () => releases.forEach((release) => release());
  });

  const candidates = $derived(groupCandidates(ticker.now));
  /** one on my slip that fits, and one that does not, when there is no other */
  const candidate = $derived(view && candidates.find((one) => canTakePick(view, one)));
  const misfit = $derived(view?.stage === 'open' && !candidate ? candidates[0] : undefined);
  const isStarter = $derived(view?.starterId === hub.memberId);
  const canLock = $derived(view?.stage === 'open' && isStarter && view.legs.length >= MIN_GROUP_LEGS);
  const canBet = $derived(
    view?.stage === 'locked' &&
      !!view.myLeg &&
      !view.myBet &&
      !isOutOfChips() &&
      view.legs.every((leg) => leg.isOffered),
  );
  const isSamePick = $derived(candidate?.marketId === view?.myLeg?.marketId && candidate?.side === view?.myLeg?.side);

  let isWaiting = $state(false);
  let problem = $state('');
  async function ask(call: () => Promise<unknown>) {
    if (isWaiting) return;
    isWaiting = true;
    problem = '';
    haptic();
    try {
      await call();
    } catch (error) {
      problem = callMessage(error);
    }
    isWaiting = false;
  }
  const add = (pick: GroupCandidate) => ask(() => addToGroupParlay(groupParlayId, pick));
  const lock = () => ask(() => lockGroupParlay(groupParlayId));
  const takeBack = () => ask(() => takeBackGroupPick(groupParlayId));

  function bet() {
    const parlay = hub.groupParlays?.find(({id}) => id === groupParlayId);
    if (!parlay) return;
    if (takeGroupParlay(parlay)) navigator.push({screen: 'slip'});
    else problem = isSending() ? 'Your last bet is still being sent.' : 'One of its lines is off the board right now.';
  }
</script>

<Screen id="groupParlay" title={view ? groupTitle(view) : 'Group parlay'} onback={() => navigator.pop()}>
  <OfflineLine />
  {#if view}
    <div class="room">
      <div class="words">
        <p class="status" {@attach reprint(groupStatus(view))}>{groupStatus(view)}</p>
        {#if groupEnd(view, ticker.now)}<p class="end">{groupEnd(view, ticker.now)}</p>{/if}
      </div>
      <GroupTicket {view} now={ticker.now} />
      <div class="actions" {@attach slideOnResize}>
        {#if problem}<p class="problem" role="alert" transition:fold>{problem}</p>{/if}
        {#if view.stage === 'open'}
          {#if canLock}
            <button class="button primary" id="lockGroup" disabled={isWaiting || hub.isOffline} onclick={lock} in:rise>
              Lock it with {view.legs.length} picks
            </button>
          {/if}
          {#if candidate && !isSamePick}
            <button
              class={['button', !view.myLeg && 'primary']}
              id="addToThis"
              disabled={isWaiting || hub.isOffline}
              onclick={() => add(candidate)}
            >
              {view.myLeg ? `Swap mine for ${candidate.label}` : `Add ${candidate.label}`}
            </button>
          {:else if !view.myLeg && view.legs.length < MAX_GROUP_LEGS}
            <p class="hint">
              {misfit
                ? `Someone has a pick on the game of ${misfit.label}. Put one from another game on your slip.`
                : 'Tap a price on the odds board to put it on your slip, then come back here to add it.'}
            </p>
            <button class="button" id="findPick" onclick={() => openTab('odds')}>See the odds</button>
          {/if}
          {#if view.myLeg}
            <button class="button" id="takeBack" disabled={isWaiting || hub.isOffline} onclick={takeBack}>
              Take my pick back
            </button>
          {/if}
        {:else if view.myBet}
          {const betId = $derived(view.myBet.id)}
          <button class="button" id="seeGroupTicket" onclick={() => openTicket(betId)}>See my ticket</button>
        {:else if canBet}
          <button class="button primary" id="betGroup" disabled={hub.isOffline} onclick={bet}>Bet it</button>
        {:else if view.stage === 'locked' && !view.myLeg && view.shownBet && canTail(view.shownBet)}
          {const holderId = $derived(view.shownBet.memberId)}
          <button class="button" id="tailHolder" onclick={() => navigator.push({screen: 'member', memberId: holderId})}>
            See {nameOf(holderId)}’s bets
          </button>
        {/if}
      </div>
    </div>
  {:else if view === null}
    <div in:rise>
      <EmptyState
        title="This group parlay is over"
        text="Its first game started before it was locked, or its last pick was taken back."
      >
        {#snippet action()}
          <button class="button" id="leaveGroup" onclick={() => replaceScreen({screen: 'home'})}>Back to Home</button>
        {/snippet}
      </EmptyState>
    </div>
  {/if}
</Screen>

<style>
  .room {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    /* the machine stands at the foot, so its paper has somewhere to rise to; a long ticket scrolls */
    min-height: calc(var(--screen) - var(--top-clear) - 52px - var(--bottom-clear) - var(--space-6));
  }
  .words {
    display: grid;
    gap: var(--space-1);
    margin-bottom: auto;
    padding-top: var(--space-2);
    text-wrap: pretty;
  }
  .status {
    font: var(--font-body);
  }
  .end,
  .hint {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  /* at hand however long the ticket: it runs under them */
  .actions {
    position: sticky;
    bottom: 0;
    z-index: 10;
    display: grid;
    gap: var(--space-2);
    margin-top: calc(var(--space-4) * -1);
    padding-top: var(--space-4);
    background: linear-gradient(transparent, var(--color-background) var(--space-4));
  }
  /* nothing shows through between them and the foot */
  .actions::after {
    content: '';
    position: absolute;
    inset: 100% 0 auto;
    height: calc(var(--bottom-clear) + var(--space-6));
    background: var(--color-background);
  }
  /* words to read before the button would cover a small screen */
  .actions:has(.hint) {
    position: static;
  }
  .actions:has(.hint)::after {
    content: none;
  }
  .problem {
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-warm);
  }
</style>
