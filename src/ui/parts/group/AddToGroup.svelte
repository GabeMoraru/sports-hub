<!-- In the slip's picks, beside sharing: this pick on a group parlay that has room for it, or a new one with it. The pick then
     leaves the slip, and the ticket opens. Nothing at all while the slip holds nothing a group parlay takes. -->
<script lang="ts">
  import {onDestroy} from 'svelte';
  import {removePick, slip} from '../../../app/betSlip.svelte.ts';
  import {
    addToGroupParlay,
    canTakePick,
    currentGroupParlays,
    groupCandidates,
    type GroupCandidate,
  } from '../../../app/groupParlays.ts';
  import {callMessage, hub} from '../../../app/hub.svelte.ts';
  import {navigator, replaceScreen} from '../../../app/navigation.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {fold} from '../../../kit/transitions.ts';
  import {MIN_GROUP_LEGS} from '../../../model/groupParlay.ts';
  import {nameOf} from '../names.ts';
  import {createTicker} from '../ticker.svelte.ts';

  let {close}: {close: () => void} = $props();
  const ticker = createTicker(20_000);
  const picks = $derived(groupCandidates(ticker.now));
  const parlays = $derived(currentGroupParlays(ticker.now).filter(({stage}) => stage === 'open'));
  const isBuilding = $derived(parlays.some(({starterId}) => starterId === hub.memberId));
  /** the one furthest along that I am not on yet */
  const roomFor = (pick: GroupCandidate) =>
    parlays
      .filter((view) => !view.myLeg && canTakePick(view, pick))
      .sort((a, b) => b.legs.length - a.legs.length)
      .at(0);
  const canAdd = $derived(picks.some((pick) => !isBuilding || roomFor(pick)));

  let hasLeft = false;
  onDestroy(() => (hasLeft = true));
  let isWaiting = $state(false);
  let problem = $state('');
  async function put(pick: GroupCandidate, groupParlayId: string | null) {
    isWaiting = true;
    problem = '';
    haptic();
    try {
      const parlay = await addToGroupParlay(groupParlayId, pick);
      // on the ticket either way, but someone who has gone on meanwhile is not taken to it
      const isStillHere = !hasLeft;
      if (isStillHere) close();
      removePick(`${pick.marketId}:${pick.side}`);
      if (!isStillHere) return;
      const route = {screen: 'groupParlay', groupParlayId: parlay!.id} as const;
      // an empty slip is nothing to come back to
      if (!slip.picks.length && navigator.current.screen === 'slip') replaceScreen(route);
      else navigator.push(route);
    } catch (error) {
      problem = callMessage(error);
    }
    isWaiting = false;
  }
</script>

{#if canAdd}
  <section aria-labelledby="groupTitle" transition:fold>
    <h3 id="groupTitle">Group parlay</h3>
    <p>
      One ticket built together, a pick each. With {MIN_GROUP_LEGS} or more it’s locked, and everyone on it can bet it.
    </p>
    {#each picks as pick (pick.marketId)}
      {const parlay = $derived(roomFor(pick))}
      <div class="pick">
        {#if picks.length > 1 && (parlay || !isBuilding)}<strong>{pick.label}</strong>{/if}
        <div class="ways">
          {#if parlay}
            <button class="button" disabled={isWaiting || hub.isOffline} onclick={() => put(pick, parlay.id)}>
              Add to {nameOf(parlay.starterId)}’s
            </button>
          {/if}
          {#if !isBuilding}
            <button class="button" disabled={isWaiting || hub.isOffline} onclick={() => put(pick, null)}>
              Start one
            </button>
          {/if}
        </div>
      </div>
    {/each}
    {#if problem}<p class="problem" role="alert" transition:fold>{problem}</p>{/if}
  </section>
{/if}

<style>
  section {
    display: grid;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
  }
  h3 {
    font: var(--font-headline);
  }
  p {
    margin-top: calc(var(--space-2) * -1);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .pick {
    display: grid;
    gap: var(--space-2);
    font: var(--font-callout);
  }
  .ways {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .ways .button {
    flex: 1 1 8em;
    min-height: var(--tap-min);
    overflow-wrap: anywhere;
  }
  .problem {
    margin: 0;
    font-weight: 600;
    color: var(--color-warm);
  }
</style>
