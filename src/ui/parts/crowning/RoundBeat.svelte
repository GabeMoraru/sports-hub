<!-- What the playoffs have just done to me, once: a place in them, a round won, or a round lost. The road to the cup as a
     run of lamps, my seed at its start. Lamps light as far as I have come; going out, they go dark one after another back
     to my seed, which stays lit. -->
<script lang="ts">
  import {onMount} from 'svelte';
  import {usernameOf} from '../../../app/crowning.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {reducedMotion} from '../../../kit/motion.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import {fold} from '../../../kit/transitions.ts';
  import type {PlayoffBeat} from '../../../model/crowning.ts';
  import {OUTLINES} from '../../scenes/trophyShapes.ts';
  import FlapCard from '../FlapCard.svelte';
  import {count, signed} from '../figures.ts';
  import {inRound, ROUND_NAMES} from '../table/bracketWords.ts';
  import {scoreOf, whyThrough} from './crownWords.ts';

  let {beat}: {beat: PlayoffBeat} = $props();

  const LAMPS_A_ROUND = 5;
  const START_MS = 500;
  const STEP_MS = 75;
  const isOut = $derived(beat.kind === 'wentOut');
  /** the round I stand in, or went out in */
  const reached = $derived(beat.kind === 'wentOut' ? beat.lost.round : beat.round);
  /** from the seed to the round before the newest, already lit as it opens */
  const litBefore = $derived((isOut ? reached : reached - 1) * LAMPS_A_ROUND);
  const litAfter = $derived(isOut ? 0 : reached * LAMPS_A_ROUND);
  const lamps = $derived(Array.from({length: beat.rounds * LAMPS_A_ROUND}, (_, index) => index));
  const delayOf = (lamp: number) => START_MS + (isOut ? litBefore - 1 - lamp : lamp - litBefore) * STEP_MS;
  const stateOf = (lamp: number) =>
    isOut ? (lamp < litBefore ? 'goesOut' : '') : lamp < litBefore ? 'lit' : lamp < litAfter ? 'lights' : '';

  const title = $derived.by(() => {
    if (beat.kind === 'qualified') return 'You made the playoffs';
    if (beat.kind === 'wentThrough') return `You’re through to ${inRound(beat.round, beat.rounds)}`;
    return `Your run ends in ${inRound(beat.lost.round, beat.rounds)}`;
  });
  const text = $derived.by(() => {
    if (beat.kind === 'qualified') return `You’re the ${beat.seed} seed, and ${usernameOf(beat.rivalId)} is up first.`;
    if (beat.kind === 'wentThrough') {
      const why = whyThrough(beat.won);
      const next = beat.rivalId ? ` ${usernameOf(beat.rivalId)} is next.` : '';
      return `You beat ${usernameOf(beat.won.rivalId)}, ${scoreOf(beat.won)}.${why ? ` ${why}.` : ''}${next}`;
    }
    const {lost, roundsWon} = beat;
    const why = whyThrough(lost);
    const won = roundsWon ? ` You won ${count(roundsWon, 'round')} on the way.` : '';
    return `${usernameOf(lost.rivalId)} beat you, ${signed(lost.rivalProfit)} to ${signed(lost.profit)}.${why ? ` ${why}.` : ''}${won}`;
  });
  const {width, height, layers} = OUTLINES.champion;

  // the last lamp lands: one tick for good news, none for bad
  onMount(() => (isOut || reducedMotion.matches ? undefined : afterPaced(START_MS + LAMPS_A_ROUND * STEP_MS, haptic)));
</script>

<section class={['beat', isOut && 'out']} in:fold>
  <h2>{title}</h2>
  <div class="road" aria-hidden="true">
    <span class="seed"><FlapCard size="final" face={{upper: null, lower: String(beat.seed)}} postDelay={160} /></span>
    <div class="rounds" style:--rounds={beat.rounds}>
      {#each {length: beat.rounds}, round (round)}
        <div class="round">
          <span class="lamps">
            {#each lamps.slice(round * LAMPS_A_ROUND, (round + 1) * LAMPS_A_ROUND) as lamp (lamp)}
              <i class={['lamp', stateOf(lamp)]} style:--delay="{delayOf(lamp)}ms"></i>
            {/each}
          </span>
          <span class={['name', !isOut && round + 1 === reached && 'here']}>
            {ROUND_NAMES[beat.rounds - round - 1]}
          </span>
        </div>
      {/each}
    </div>
    <svg viewBox="-4 -4 {width + 8} {height + 8}">
      {#each layers as layer (layer)}<path d={layer} />{/each}
    </svg>
  </div>
  <p>{text}</p>
</section>

<style>
  .beat {
    margin: var(--space-3) 0 var(--space-5);
    padding: var(--space-4);
    border-radius: var(--radius-medium);
    background: var(--color-seam);
    box-shadow: var(--shadow-recess);
  }
  h2 {
    font: var(--font-large-title);
    font-stretch: var(--width-condensed);
    text-wrap: balance;
  }
  p {
    font: var(--font-callout);
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  .road {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-4) 0 var(--space-3);
  }
  .seed {
    flex: none;
    width: 46px;
  }
  .rounds {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(var(--rounds), minmax(0, 1fr));
    min-width: 0;
  }
  .round {
    position: relative;
    display: grid;
  }
  .lamps {
    display: flex;
    justify-content: space-around;
  }
  .lamp {
    position: relative;
    width: 8px;
    height: 8px;
    border-radius: var(--radius-pill);
    background: var(--color-surface-raised);
    box-shadow: var(--shadow-recess);
  }
  .lamp::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--color-accent-strong);
    box-shadow: 0 0 10px 2px var(--color-accent);
    opacity: 0;
  }
  .lit::after,
  .lights::after {
    opacity: 1;
  }
  .lights::after {
    animation: strike 340ms var(--ease-out) var(--delay) backwards;
  }
  .goesOut::after {
    animation: die 420ms var(--ease-out) var(--delay) backwards;
  }
  @keyframes strike {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
    35% {
      opacity: 1;
      transform: scale(1.9);
    }
  }
  @keyframes die {
    from {
      opacity: 1;
    }
  }
  .name {
    position: absolute;
    top: 18px;
    inset-inline: 0;
    text-align: center;
    font: var(--font-caption);
    font-stretch: var(--width-tight);
    white-space: nowrap;
    color: var(--color-text-muted);
  }
  .here {
    color: var(--color-text);
  }
  .road svg {
    flex: none;
    width: 40px;
  }
  .road path {
    fill: var(--color-surface);
    fill-rule: evenodd;
    stroke: var(--color-text-faint);
    stroke-width: 5;
  }
  @media (prefers-reduced-motion: reduce) {
    .lights::after,
    .goesOut::after {
      animation: none;
    }
  }
</style>
