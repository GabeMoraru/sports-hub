<!-- My place in the playoffs going up on the bracket itself. Getting in: the seeds post from the last to the first, mine is
     missing, shows large and falls into its slot, the lamps run from there to the cup, and whom I play locks opposite. A
     round won: only my flap moves, up its route into the next slot. `isSkipped`: all of it is there at once. It fills the
     room it is given; `onlanded` when the last flap is in. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {hub} from '../../../app/hub.svelte.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {animate, EASE} from '../../../kit/motion.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import {nextMatch, pathOf, seedsOf} from '../../../model/bracket.ts';
  import type {PlayoffBeat} from '../../../model/crowning.ts';
  import {OUTLINES} from '../../scenes/trophyShapes.ts';
  import FlapCard from '../FlapCard.svelte';
  import {layoutOf, linkCorners, linkPath, type PlacedMatch, type Point} from '../table/bracketLayout.ts';
  import BracketTree from '../table/BracketTree.svelte';
  import type {Posting} from '../table/MatchPlate.svelte';
  import {placeFace} from '../table/tableFaces.ts';
  import {textScale} from '../textScale.ts';
  import {clinchMoments, LAMP_MS, lampsAlong, LOCK_MS, seedMoment, sharesOf, TRAVEL_MS} from './clinchMoments.ts';

  let {
    beat,
    width,
    height,
    isSkipped,
    onlanded,
  }: {
    beat: Extract<PlayoffBeat, {round: number}>;
    width: number;
    height: number;
    isSkipped: boolean;
    onlanded: () => void;
  } = $props();

  const LAMP_GAP = 11;
  /** how much larger my flap is while it is read, and on its way up */
  const READ_SCALE = 3.4;
  const TRAVEL_SCALE = 1.5;

  const typeScale = textScale();
  const bracket = $derived(hub.bracket ?? []);
  const seeds = $derived(seedsOf(bracket));
  /** drawn smaller when the whole of it does not fit */
  const scale = $derived(Math.min(1, height / layoutOf(bracket, width, typeScale).height));
  const fullWidth = $derived(Math.floor(width / scale));
  const layout = $derived(layoutOf(bracket, fullWidth, typeScale));
  const placeOf = (matchId: string) => layout.placed.find((one) => one.match.id === matchId)!;

  const isFirstRound = $derived(beat.kind === 'qualified');
  const path = $derived(pathOf(bracket, hub.memberId).map((match) => placeOf(match.id)));
  const place = $derived(path.at(-1)!);
  /** the links I have come up, and the lamps between here and the cup */
  const climbed = $derived(path.slice(1).map((to, index) => linkPath(path[index], to)));
  const lamps = $derived.by(() => {
    const found: Point[] = [];
    let from = place;
    for (let next = nextMatch(bracket, from.match); next; next = nextMatch(bracket, next)) {
      const to = placeOf(next.id);
      found.push(...lampsAlong(linkCorners(from, to), LAMP_GAP));
      from = to;
    }
    return found;
  });
  const final = $derived(layout.placed.find((one) => one.size === 'final')!);
  const isCupShown = $derived(beat.round < beat.rounds);

  const others = $derived(seeds.filter((id) => id !== hub.memberId && id !== beat.rivalId).toReversed());
  const moments = $derived(clinchMoments(isFirstRound, others.length, lamps.length));
  /** the last moment that has come */
  let time = $state(-1);
  const now = $derived(isSkipped ? Infinity : time);

  const posting: Posting = {
    isPosted(memberId, round) {
      if (!isFirstRound && round !== beat.round) return true;
      if (memberId === hub.memberId) return now >= moments.lands;
      if (memberId === beat.rivalId) return now >= moments.rival;
      return !isFirstRound || now >= seedMoment(moments, others.indexOf(memberId));
    },
    // whom I play is the last thing not known: its flap turns through the others first
    riffleOf: (memberId) =>
      memberId === beat.rivalId && !isSkipped ? others.slice(0, 4).map((id) => placeFace(seeds.indexOf(id) + 1)) : [],
  };

  // ---- my flap
  const slotOf = ({x, y, width: across, height: tall, size, match}: PlacedMatch) => {
    const box = {width: size === 'final' ? 34 : 26, height: (size === 'final' ? 42 : 34) * typeScale};
    const middle = y + tall * (match.lowerSeedId === hub.memberId ? 0.75 : 0.25);
    return {
      ...box,
      left: x + 8,
      top: middle - box.height / 2,
      middle: [x + 8 + box.width / 2, middle] as Point,
      across,
    };
  };
  const slot = $derived(slotOf(place));
  let moving: Animation | undefined;
  let climbing: Animation | undefined;
  /** from another point of the bracket, seen from its slot */
  const at = ([x, y]: Point, size = 1) => `translate(${x - slot.middle[0]}px, ${y - slot.middle[1]}px) scale(${size})`;
  const fall = (flap: HTMLElement) => {
    const {mine, leaves, lands} = moments;
    const read = at([fullWidth / 2, layout.height / 2], READ_SCALE);
    moving = animate(
      flap,
      [
        {transform: at([fullWidth / 2, layout.height / 2], READ_SCALE * 0.8), opacity: 0},
        {transform: read, opacity: 1, offset: 0.16},
        {transform: read, offset: (leaves - mine) / (lands - mine), easing: EASE.flap},
        {transform: 'none'},
      ],
      {duration: lands - mine, fill: 'backwards'},
    );
  };
  const wayUp = $derived.by(() => {
    const from = path.at(-2);
    return from && [slotOf(from).middle, ...linkCorners(from, place), slot.middle];
  });
  const travelling = {duration: TRAVEL_MS, easing: EASE.screen, fill: 'backwards'} as const;
  const climb = (flap: HTMLElement) => {
    if (!wayUp) return;
    const shares = sharesOf(wayUp);
    moving = animate(
      flap,
      wayUp.map((corner, index) => ({
        transform: at(corner, index % (wayUp.length - 1) ? TRAVEL_SCALE : 1),
        offset: shares[index],
        easing: 'linear',
      })),
      {...travelling, delay: moments.leaves},
    );
  };
  /** the line is drawn at the flap's heels: the same time, the same easing, the same shares of the way */
  const drawn = (line: SVGPathElement) => {
    if (!wayUp) return;
    const shares = sharesOf(wayUp);
    climbing = animate(
      line,
      [
        {strokeDashoffset: 1},
        {strokeDashoffset: 1, offset: shares[1]},
        {strokeDashoffset: 0, offset: shares.at(-2)},
        {strokeDashoffset: 0},
      ].map((frame) => ({...frame, easing: 'linear'})),
      {...travelling, delay: moments.leaves},
    );
  };

  let stage = $state<HTMLElement>();
  /** the plate takes the flap's weight */
  const knock = (frames: Keyframe[]) => {
    haptic();
    animate(stage?.querySelector(`[data-match="${place.match.id}"]`), frames, 260);
  };
  function pass(moment: number) {
    time = moment;
    if (moment === moments.lands) knock([{transform: 'translateY(5px)'}, {transform: 'none'}]);
    if (moment === moments.locks) {
      if (beat.rivalId) knock([{transform: 'scale(0.965)'}, {transform: 'none'}]);
      onlanded();
    }
  }
  $effect(() => {
    if (isSkipped) {
      moving?.finish();
      climbing?.finish();
      return;
    }
    return untrack(() => {
      const {mine, lands, route, rival, locks} = moments;
      const seedsAt = isFirstRound ? others.map((_, order) => seedMoment(moments, order)) : [];
      const waits = [...seedsAt, mine, lands, route, rival, locks].map((moment) =>
        afterPaced(moment, () => pass(moment)),
      );
      return () => waits.forEach((cancel) => cancel());
    });
  });
  const cup = OUTLINES.champion;
</script>

<div class="stage" style:height="{layout.height * scale}px" style:--lock="{LOCK_MS}ms" inert bind:this={stage}>
  <div class="full" style:width="{fullWidth}px" style:transform="scale({scale})">
    <BracketTree {bracket} isProjected={false} leaderOf={() => null} liveProfitOf={() => null} {posting}>
      {#snippet over()}
        <svg class="climbed" viewBox="0 0 {fullWidth} {layout.height}" aria-hidden="true">
          {#each climbed as d, index (d)}
            <path {d} pathLength="1" {@attach index === climbed.length - 1 && untrack(() => drawn)} />
          {/each}
        </svg>
        {#if now >= moments.lands}
          {#each lamps as [x, y], index (index)}
            <i
              class={['lamp', now >= moments.route && 'lit']}
              style:left="{x}px"
              style:top="{y}px"
              style:--delay="{isSkipped ? 0 : index * LAMP_MS}ms"
            ></i>
          {/each}
        {/if}
        {#if isCupShown}
          <svg
            class={['cup', now >= moments.route && 'lit']}
            style:top="{final.y + final.height * 0.13}px"
            style:height="{final.height * 0.74}px"
            style:--delay="{isSkipped ? 0 : lamps.length * LAMP_MS}ms"
            viewBox="-4 -4 {cup.width + 8} {cup.height + 8}"
            aria-hidden="true"
          >
            {#each cup.layers as layer (layer)}<path d={layer} />{/each}
          </svg>
        {/if}
        {#if now >= moments.mine || !isFirstRound}
          <div
            class="mine"
            style:left="{slot.left}px"
            style:top="{slot.top}px"
            style:width="{slot.width}px"
            style:height="{slot.height}px"
            {@attach (flap) => untrack(() => (isSkipped ? undefined : isFirstRound ? fall(flap) : climb(flap)))}
          >
            <FlapCard face={placeFace(beat.seed, false, true)} size="row" postDelay={isFirstRound ? 90 : undefined} />
          </div>
        {/if}
      {/snippet}
    </BracketTree>
  </div>
</div>

<style>
  .full {
    transform-origin: 0 0;
  }
  .climbed {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .climbed path {
    fill: none;
    stroke: var(--color-accent);
    stroke-width: 4;
    stroke-dasharray: 1;
  }
  .lamp {
    position: absolute;
    width: 7px;
    height: 7px;
    margin: -3.5px;
    border-radius: var(--radius-pill);
    background: var(--color-lamp-off);
  }
  .lamp::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--color-accent-strong);
    opacity: 0;
  }
  .lamp.lit::after {
    opacity: 1;
    animation: strike 340ms var(--ease-out) var(--delay) backwards;
  }
  @keyframes strike {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
    35% {
      opacity: 1;
      transform: scale(2);
    }
  }
  .cup {
    position: absolute;
    right: 18px;
  }
  .cup path {
    fill: var(--color-surface);
    fill-rule: evenodd;
    stroke: var(--color-text-faint);
    stroke-width: 5;
  }
  .cup.lit path {
    stroke: var(--color-accent-strong);
    transition: stroke var(--duration-base) var(--ease-out) var(--delay);
  }
  .mine {
    position: absolute;
    border-radius: var(--radius-flap);
    box-shadow: var(--shadow-raised);
    will-change: transform;
  }
</style>
