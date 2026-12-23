<!-- The whole bracket on one phone screen, its final in the middle. My path is the one thing in canary: solid through what
     I have won, dotted over what is still ahead. `standing`: the live round with its profits and leaders so far (null
     profits stay blank flaps). `liveProfitOf`: a profit that may be shown now. `posting`: seeds still to go up; `over` is
     drawn on top of it then, in place of my path. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import {textScale} from '../textScale.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {isInMatch, liveRound, nextMatch, pathOf, roundsOf, seedsOf} from '../../../model/bracket.ts';
  import {REGULAR_WEEKS} from '../../../model/season.ts';
  import type {PlayoffMatch} from '../../../model/types.ts';
  import {layoutOf, linkPath, type PlacedMatch} from './bracketLayout.ts';
  import MatchPlate, {type Posting} from './MatchPlate.svelte';
  import {ROUND_NAMES} from './bracketWords.ts';

  let {
    bracket,
    isProjected,
    leaderOf,
    liveProfitOf,
    posting,
    over,
  }: {
    bracket: PlayoffMatch[];
    isProjected: boolean;
    leaderOf: (match: PlayoffMatch) => string | null;
    liveProfitOf: (memberId: string) => number | null;
    posting?: Posting;
    over?: Snippet;
  } = $props();

  let width = $state(0);
  const scale = textScale();
  const layout = $derived(layoutOf(bracket, width, scale));
  const seeds = $derived(seedsOf(bracket));
  const rounds = $derived(roundsOf(bracket));
  const round = $derived(isProjected ? null : liveRound(bracket));
  const placeOf = (match: PlayoffMatch) => layout.placed.find((one) => one.match.id === match.id)!;

  const links = $derived(
    layout.placed.flatMap((from) => {
      const next = nextMatch(bracket, from.match);
      return next ? [{id: from.match.id, d: linkPath(from, placeOf(next))}] : [];
    }),
  );
  /** out of each match I won, and on from the one I am in: what could still be mine */
  const myPath = $derived.by(() => {
    const steps: {id: string; d: string; isAhead: boolean}[] = [];
    let match: PlayoffMatch | null = pathOf(bracket, hub.memberId).at(-1) ?? null;
    for (const won of pathOf(bracket, hub.memberId)) {
      const next = nextMatch(bracket, won);
      if (won.winnerId === hub.memberId && next)
        steps.push({id: won.id, d: linkPath(placeOf(won), placeOf(next)), isAhead: false});
    }
    while (match && match.winnerId === null) {
      const next: PlayoffMatch | null = nextMatch(bracket, match);
      if (next) steps.push({id: match.id, d: linkPath(placeOf(match), placeOf(next)), isAhead: true});
      match = next;
    }
    return steps;
  });
  const solid = $derived(myPath.filter((step) => !step.isAhead).length);

  /** what an empty place waits for: "Winner of 1 v 8" */
  function waitingFor(match: PlayoffMatch, side: 0 | 1): string {
    const feeders = bracket.filter((one) => nextMatch(bracket, one)?.id === match.id);
    const from = feeders[side];
    if (!from?.higherSeedId || !from.lowerSeedId) return from ? 'Semifinal winner' : '';
    return `Winner of ${seeds.indexOf(from.higherSeedId) + 1} v ${seeds.indexOf(from.lowerSeedId) + 1}`;
  }
  const isToCome = ({match}: PlacedMatch) => round !== null && match.round > round;
</script>

<div class="tree" bind:clientWidth={width} style:height="{layout.height}px">
  {#if width}
    <svg class="links" viewBox="0 0 {width} {layout.height}" aria-hidden="true">
      {#each links as link (link.id)}<path class="link" d={link.d} />{/each}
      {#each over ? [] : myPath as step, index (step.id)}
        <path
          class={['mine', step.isAhead && 'ahead']}
          d={step.d}
          pathLength={step.isAhead ? undefined : 1}
          style:--delay="{(step.isAhead ? solid * 260 : index * 260) + 180}ms"
        />
      {/each}
    </svg>
    {#each layout.placed as place (place.match.id)}
      {#if place.hasLabel}
        <div class="label" style:top="{place.y - 24}px">
          <h2>{ROUND_NAMES[rounds - place.match.round]}</h2>
          <span>Week {REGULAR_WEEKS + place.match.round}</span>
        </div>
      {/if}
      <div
        class="place"
        data-match={place.match.id}
        style:left="{place.x}px"
        style:top="{place.y}px"
        style:width="{place.width}px"
        style:height="{place.height}px"
      >
        <MatchPlate
          match={place.match}
          size={place.size}
          {seeds}
          isLive={place.match.round === round}
          isWaiting={isToCome(place) || (isProjected && place.match.round > 1)}
          isMine={isInMatch(place.match, hub.memberId)}
          leaderId={place.match.round === round ? leaderOf(place.match) : null}
          {liveProfitOf}
          {waitingFor}
          {posting}
        />
      </div>
    {/each}
    {@render over?.()}
  {/if}
</div>

<style>
  .tree {
    position: relative;
  }
  .links {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  path {
    fill: none;
  }
  .link {
    stroke: var(--color-surface-pressed);
    stroke-width: 2;
  }
  .mine {
    stroke: var(--color-accent);
    stroke-width: 4;
    stroke-dasharray: 1;
    animation: draw 420ms var(--ease-out) var(--delay) backwards;
  }
  /* round dots: lamps still to be lit */
  .ahead {
    stroke-dasharray: 0 9;
    stroke-linecap: round;
    stroke-width: 5;
    animation-name: light;
  }
  @keyframes draw {
    from {
      stroke-dashoffset: 1;
    }
  }
  @keyframes light {
    from {
      opacity: 0;
    }
  }
  .label {
    position: absolute;
    inset-inline: 0;
    display: flex;
    justify-content: space-between;
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  h2 {
    font: inherit;
    color: var(--color-text);
  }
  .place {
    position: absolute;
  }
  @media (prefers-reduced-motion: reduce) {
    .mine {
      animation: light var(--duration-fast) linear backwards;
    }
  }
</style>
