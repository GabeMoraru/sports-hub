<!-- A leg against the number it had to beat: a strip of lamps runs from the start toward the line, slows as it gets
     there, and stops where the game did. Past the line is won, except for an under, which has to stop short of it. What
     has no number to run at (a touchdown, an old bet) says how it ended in words. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {fade} from 'svelte/transition';
  import {animate, EASE, REDUCED_FADE_MS, reducedMotion} from '../../../kit/motion.ts';
  import {rise} from '../../../kit/transitions.ts';
  import type {LegCover} from '../../../model/legCover.ts';
  import type {LegResult} from '../../../model/types.ts';

  let {
    cover,
    result,
    reason,
    isPosted,
    isMarked,
    isStill,
    runMs,
  }: {
    cover: LegCover | null;
    result: LegResult;
    /** said when there is no cover */
    reason: string;
    isPosted: boolean;
    isMarked: boolean;
    isStill: boolean;
    runMs: number;
  } = $props();

  /** where the line stands along the strip, percent */
  const LINE_AT = 62;
  const LEAST_PAST = 2.4;
  /** from this far along it could go either way, and the lamps slow down */
  const IN_DOUBT_FROM = 0.84;

  const endsAt = $derived.by(() => {
    if (!cover) return 0;
    const past = (cover.reach - 1) * LINE_AT;
    if (cover.reach === 1) return LINE_AT;
    // a win by half a point still shows as one
    return LINE_AT + (past > 0 ? Math.max(LEAST_PAST, past) : Math.min(-LEAST_PAST, past));
  });
  const clipTo = (share: number) => ({clipPath: `inset(0 ${100 - share}% 0 0)`});

  /** once, as the final goes up: nothing that changes later runs it again */
  const run = (strip: HTMLElement) => untrack(() => runTo(strip));
  function runTo(strip: HTMLElement) {
    if (isStill || reducedMotion.matches) return;
    const doubt = LINE_AT * IN_DOUBT_FROM;
    const frames =
      endsAt <= doubt
        ? [
            {...clipTo(0), easing: EASE.out},
            {...clipTo(endsAt), offset: 1},
          ]
        : [
            {...clipTo(0), easing: 'ease-out'},
            {...clipTo(doubt), offset: 0.42, easing: 'linear'},
            {...clipTo(Math.min(endsAt, LINE_AT)), offset: 0.86, easing: 'ease-out'},
            clipTo(endsAt),
          ];
    animate(strip, frames, {duration: runMs, easing: 'linear'});
  }
</script>

<div class="lineRun" in:fade={{duration: REDUCED_FADE_MS}}>
  {#if cover}
    <div class="well" aria-hidden="true" style:--line-at="{LINE_AT}%">
      <span class="strip off"></span>
      {#if isPosted}
        <span
          class={['strip', cover.isUnder ? 'under' : 'over']}
          style:clip-path={clipTo(endsAt).clipPath}
          {@attach run}
        ></span>
      {/if}
      <span class="line"></span>
    </div>
  {/if}
  <div class="words">
    {#if cover}
      <span class="number" style:left="{LINE_AT}%"><span class="srOnly">Line </span>{cover.line}</span>
    {/if}
    {#if isMarked}
      <span class={['ending', result]} in:rise={{y: 6, duration: isStill ? 0 : 240}}>{cover?.words ?? reason}</span>
    {/if}
  </div>
</div>

<style>
  .lineRun {
    display: grid;
    align-content: start;
    height: calc(48 * var(--pt));
    margin-top: var(--space-2);
  }
  .well {
    position: relative;
    height: 22px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  /* two rows of bulbs */
  .strip {
    position: absolute;
    inset: 3px 5px;
    mask: radial-gradient(circle, black 2.9px, transparent 3.5px) 0 0 / 8px 8px;
  }
  .off {
    background: var(--color-lamp-off);
  }
  .over {
    background: linear-gradient(90deg, var(--color-lamp) var(--line-at), var(--color-success) var(--line-at));
  }
  .under {
    background: linear-gradient(90deg, var(--color-lamp) var(--line-at), var(--color-danger) var(--line-at));
  }
  .line {
    position: absolute;
    inset: -3px auto -4px var(--line-at);
    width: 2px;
    margin-left: -1px;
    background: var(--color-text);
  }
  .words {
    position: relative;
    display: flex;
    align-items: baseline;
    padding-top: 5px;
    font: var(--font-callout);
    font-weight: 650;
    white-space: nowrap;
  }
  .number {
    position: absolute;
    translate: -50% 0;
    font-stretch: var(--width-figure);
  }
  .ending {
    max-width: 52%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ending:only-child {
    max-width: 100%;
  }
  .won {
    color: var(--color-success);
  }
  .lost {
    color: var(--color-text-muted);
  }
  /* the smallest phone with the largest text */
  @container tight (max-height: 27em) {
    .lineRun {
      height: calc(22px + var(--space-2));
    }
    .words {
      display: none;
    }
  }
</style>
