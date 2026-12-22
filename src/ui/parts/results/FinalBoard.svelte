<!-- The finals of a bet's games, one game at a time on the same four flaps. A parlay shows which leg is up, and a mark
     per leg as each is graded. The figures turn up through the numbers just before the final, for as long as the lamps
     run at the line (LineRun.svelte), so neither gives the other away. -->
<script lang="ts">
  import {gameById} from '../../../app/hub.svelte.ts';
  import {popIn, rise} from '../../../kit/transitions.ts';
  import type {BetLeg} from '../../../model/types.ts';
  import FlapCard from '../FlapCard.svelte';
  import {BLANK_FACE, type FlapFace} from '../flapFaces.ts';
  import Icon from '../Icon.svelte';
  import TeamShield from '../TeamShield.svelte';
  import type {RevealMoment} from './revealMoments.ts';

  let {legs, legCount, moment}: {legs: BetLeg[]; legCount: number; moment: RevealMoment} = $props();

  const leg = $derived(legs[moment.leg]);
  const game = $derived(gameById(leg.gameId));
  const isParlay = $derived(legCount > 1);
  const isLastLeg = $derived(isParlay && moment.leg === legCount - 1);
  const awayAbbreviation = $derived(leg.gameLabel.split(' @ ')[0]);
  const homeAbbreviation = $derived(leg.gameLabel.split(' @ ')[1]);
  const MARKS = {
    won: ['check', 'hit'],
    lost: ['close', 'missed'],
    push: ['minus', 'pushed'],
    void: ['minus', 'void'],
  } as const;

  const scoreOf = (side: 'home' | 'away') => (side === 'home' ? game?.homeScore : game?.awayScore) ?? null;
  const faceOf = (side: 'home' | 'away'): FlapFace => {
    const score = moment.isPosted && isFinal ? scoreOf(side) : null;
    return score === null ? BLANK_FACE : {upper: null, lower: String(score)};
  };
  const isFinal = $derived(game?.state === 'final');
  const title = $derived(
    !moment.isPosted && moment.isJudged
      ? 'No result'
      : isParlay
        ? `${isLastLeg ? 'Last leg' : `Leg ${moment.leg + 1} of ${legCount}`}: ${leg.label}`
        : isFinal
          ? game!.clockLabel || 'Final'
          : 'Final',
  );
  /** a figure falls in this long, and the last one lands in that much more (FlapCard.svelte) */
  const FIGURE_MS = 104;
  const LANDING_MS = 255;
  function riffleOf(side: 'home' | 'away') {
    return (_: FlapFace, to: FlapFace): FlapFace[] => {
      if (to.lower === '') return [];
      const final = Number(to.lower);
      // the away final lands first: the home one has further to turn
      const riffle = Math.round((moment.runMs - LANDING_MS) / FIGURE_MS);
      const steps = Math.min(final, Math.max(1, side === 'home' ? riffle : riffle - 3));
      return Array.from({length: steps}, (_unused, step) => ({upper: null, lower: String(final - steps + step)}));
    };
  }
</script>

<div class="finalBoard">
  <div class="heading">
    {#key title}
      <span class="title" in:rise={{y: 8}}>
        {title}
      </span>
    {/key}
    {#if isParlay}
      <span class="marks">
        {#each legs.slice(0, moment.marked) as one, index (index)}
          {#if one.result !== 'open'}
            <span class={['mark', one.result]} in:popIn|global>
              <Icon name={MARKS[one.result][0]} /><span class="srOnly">Leg {index + 1} {MARKS[one.result][1]}</span>
            </span>
          {/if}
        {/each}
      </span>
    {/if}
  </div>
  {#each ['away', 'home'] as const as side (side)}
    <div class="team">
      {#key leg.gameId}
        <span class="who" in:rise={{y: 10}}>
          {#if game}<TeamShield team={game[side]} size={34} />{/if}
          <span class="name">{game ? game[side].name : side === 'home' ? homeAbbreviation : awayAbbreviation}</span>
        </span>
      {/key}
      <span class="score"><FlapCard size="final" face={faceOf(side)} riffle={riffleOf(side)} /></span>
    </div>
  {/each}
</div>

<style>
  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: calc(24 * var(--pt));
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text-muted);
  }
  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .marks {
    display: flex;
    flex: none;
    gap: 3px;
  }
  .mark :global(svg) {
    display: block;
    width: 18px;
    height: 18px;
    stroke-width: 3;
  }
  .won {
    color: var(--color-success);
  }
  .lost {
    color: var(--color-danger);
  }
  .team {
    display: grid;
    grid-template-columns: 1fr 92px;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-1);
  }
  @container tight (max-height: 27em) {
    .score {
      height: calc(40 * var(--pt));
    }
    .score :global(.card) {
      height: 100%;
    }
  }
  @container tight (max-height: 20em) {
    .heading {
      display: none;
    }
    .score {
      height: calc(30 * var(--pt));
    }
  }
  .who {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-title);
    font-stretch: var(--width-condensed);
  }
</style>
