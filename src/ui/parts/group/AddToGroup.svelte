<!-- In the slip's picks, under sharing: one row that unfolds to put a pick on a group parlay that has room for it, or on a
     new one. The pick then leaves the slip, and the ticket opens. Nothing at all while the slip holds nothing one takes. -->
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
  import {fold, pulse, slideAfter} from '../../../kit/transitions.ts';
  import {MIN_GROUP_LEGS} from '../../../model/groupParlay.ts';
  import Icon from '../Icon.svelte';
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
  const usable = $derived(picks.filter((pick) => !isBuilding || roomFor(pick)));
  let isOpen = $state(false);
  let chosenId = $state('');
  const chosen = $derived(usable.find(({marketId}) => marketId === chosenId) ?? usable.at(0));
  const parlay = $derived(chosen && roomFor(chosen));

  /** unfolded under the foot of the sheet: all of it slides up into sight */
  const showAll = ({currentTarget}: {currentTarget: HTMLElement}) =>
    slideAfter(currentTarget.closest('[role=dialog] .body')!.children, () =>
      currentTarget.scrollIntoView({block: 'nearest'}),
    );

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

{#if chosen}
  <section transition:fold>
    <button class="row" id="useInGroup" aria-expanded={isOpen} onclick={() => (isOpen = !isOpen)}>
      Use a pick in a group parlay
      <span class={['way', isOpen && 'open']}><Icon name="chevron" /></span>
    </button>
    {#if isOpen}
      <div class="unfolded" transition:fold onintroend={showAll}>
        <p>
          One ticket built together, a pick each. With {MIN_GROUP_LEGS} or more it’s locked, and everyone on it can bet it.
        </p>
        {#if usable.length > 1}
          <div class="buttons" role="group" aria-label="The pick to use">
            {#each usable as pick (pick.marketId)}
              <button
                class={['button toggle', pick === chosen && 'on']}
                aria-pressed={pick === chosen}
                onclick={() => (chosenId = pick.marketId)}
                {@attach pulse(pick === chosen)}
              >
                {pick.label}
              </button>
            {/each}
          </div>
        {/if}
        <div class="buttons ways">
          {#if parlay}
            <button class="button" disabled={isWaiting || hub.isOffline} onclick={() => put(chosen, parlay.id)}>
              Add to {nameOf(parlay.starterId)}’s
            </button>
          {/if}
          {#if !isBuilding}
            <button class="button" disabled={isWaiting || hub.isOffline} onclick={() => put(chosen, null)}>
              Start one
            </button>
          {/if}
        </div>
        {#if problem}<p class="problem" role="alert" transition:fold>{problem}</p>{/if}
      </div>
    {/if}
  </section>
{/if}

<style>
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
    min-height: 52px;
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-headline);
    text-align: left;
  }
  .row:active {
    color: var(--color-text-muted);
  }
  .way {
    flex: none;
    rotate: 90deg;
    color: var(--color-text-muted);
    transition: rotate var(--duration-base) var(--ease-out);
  }
  .way.open {
    rotate: -90deg;
  }
  .way :global(svg) {
    display: block;
    width: 18px;
    height: 18px;
  }
  .unfolded {
    display: grid;
    gap: var(--space-3);
    padding-bottom: var(--space-2);
    /* clear of Done, which stands over the foot */
    scroll-margin-bottom: calc(80 * var(--pt));
  }
  p {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .button {
    min-height: var(--tap-min);
    overflow-wrap: anywhere;
  }
  .toggle {
    padding: 0 var(--space-3);
    font: var(--font-team);
  }
  .toggle.on {
    background: var(--color-text);
    color: var(--color-on-accent);
  }
  .ways .button {
    flex: 1 1 8em;
  }
  .problem {
    font-weight: 600;
    color: var(--color-warm);
  }
</style>
