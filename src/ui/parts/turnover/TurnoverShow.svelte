<!-- The turnover as it plays: the table of slips (scenes/turnover.ts) with the words of each beat at the foot. It goes on by
     itself; a tap goes to the next beat, one at the left edge back, Skip to the last. Told once by itself and again when
     asked. Reduced motion or no WebGL: the same facts, one under the other (StillTurnover.svelte). -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {hub} from '../../../app/hub.svelte.ts';
  import {navigator, openTab, replaceScreen} from '../../../app/navigation.ts';
  import {weekRows} from '../../../app/table.svelte.ts';
  import {markTurnoverWatched, turnoverBets} from '../../../app/turnover.svelte.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {reducedMotion} from '../../../kit/motion.ts';
  import {afterPaced, pace} from '../../../kit/pace.svelte.ts';
  import {focusNext} from '../../../kit/screenFocus.ts';
  import Stage from '../../../kit/stage/Stage.svelte';
  import {rise} from '../../../kit/transitions.ts';
  import Screen from '../../../kit/ui/Screen.svelte';
  import {addReloadGuard} from '../../../kit/update.ts';
  import {isUnsettled} from '../../../model/limits.ts';
  import {turnoverOf} from '../../../model/turnover.ts';
  import {createSceneLink, type SceneLink} from '../../scenes/sceneLink.ts';
  import type {TurnoverValues} from '../../scenes/turnover.ts';
  import Icon from '../Icon.svelte';
  import {textScale} from '../textScale.ts';
  import {splitPiles} from './arrange.ts';
  import {sideWords, tableOf} from './pictures.ts';
  import StillTurnover from './StillTurnover.svelte';
  import {beatTiming, MOST_BIG_SLIPS, TURN_AT} from './timing.ts';
  import {wordsFor, type BeatWords} from './turnoverWords.ts';

  /** the share of the screen at its left that goes back a beat */
  const BACK_EDGE = 0.22;

  // fixed as it opens (its screen waits for the bets): a bet that settles meanwhile starts nothing over
  const turnover = untrack(() => turnoverOf(hub.week!.id, turnoverBets()!, weekRows()));
  const beats = turnover?.beats ?? [];
  const words = beats.map(wordsFor);
  const isStretchNext = untrack(() => hub.week!.status !== 'final' && turnoverBets()!.some(isUnsettled));

  let hasNoStage = $state(false);
  const isStill = $derived(reducedMotion.matches || hasNoStage);
  let index = $state(0);
  let isTold = $state(false);
  let isFinished = $state(false);
  /** counts the showings, so the same beat again starts over */
  let showing = $state(0);
  const isLast = $derived(index === beats.length - 1);
  const isOver = $derived(isLast && isTold);
  const split = $derived.by(() => {
    const beat = beats[index];
    return beat.kind === 'split' ? beat : null;
  });

  let [screenWidth, screenHeight, headerHeight, panelHeight] = $state([0, 0, 0, 0]);
  const headingTop = $derived.by(() => {
    const picture = split && tableOf(turnover!, MOST_BIG_SLIPS).pictures[index];
    if (picture?.kind !== 'split') return 0;
    const area = {
      width: screenWidth,
      height: screenHeight,
      top: headerHeight,
      bottom: panelHeight,
      typeScale: textScale(),
    };
    return splitPiles(picture.sides, area).headingTop;
  });
  const values = (): TurnoverValues => ({
    table: tableOf(turnover!, MOST_BIG_SLIPS),
    index,
    isFinished,
    covered: {top: headerHeight, bottom: panelHeight},
    typeScale: textScale(),
    slowness: () => pace.scale,
    onthump: haptic,
  });
  let link: SceneLink<TurnoverValues> | null = null;
  let isTableLaid = $state(false);
  const table = () =>
    import('../../scenes/turnover.ts').then(({turnoverScene}) => {
      const made = createSceneLink(untrack(values));
      link = made;
      const factory = turnoverScene(made);
      // the clock starts with the first slips on the table, however long the scene took to load
      return {
        default: async (...stage: Parameters<typeof factory>) => {
          const scene = await factory(...stage);
          isTableLaid = true;
          return scene;
        },
      };
    });

  $effect(() => {
    if (isStill) return markTurnoverWatched();
    void showing;
    if (!isTableLaid || untrack(() => isFinished)) return;
    const beat = beats[index];
    const {toldAt, endsAt} = beatTiming(beat);
    const stops = [
      // seen from the moment the slips turn: leaving before that keeps it for later
      ...(index === 0 ? [afterPaced(TURN_AT * 1000, markTurnoverWatched)] : []),
      afterPaced(toldAt * 1000, () => (isTold = true)),
      ...(isLast ? [] : [afterPaced(endsAt * 1000, () => show(index + 1))]),
    ];
    return () => stops.forEach((stop) => stop());
  });
  $effect(() => {
    const release = addReloadGuard(() => !isStill && !isOver);
    return () => void release();
  });

  function show(at: number, asItEnds = false) {
    index = at;
    isTold = isFinished = asItEnds;
    showing += 1;
    link?.update(values());
  }
  function skip() {
    haptic();
    markTurnoverWatched();
    show(beats.length - 1, true);
    void focusNext('#leaveTurnover');
  }
  function replay() {
    haptic();
    show(0);
    void focusNext('#skipTurnover');
  }
  const tapAnywhere = (element: HTMLElement) => {
    const onClick = (event: MouseEvent) => {
      if ((event.target as Element).closest('button') || !isTableLaid) return;
      const box = element.getBoundingClientRect();
      const isBack = event.clientX - box.left < box.width * BACK_EDGE && index > 0;
      if (!isBack && isOver) return;
      haptic();
      if (isBack) show(index - 1);
      else if (isLast) show(index, true);
      else {
        markTurnoverWatched();
        show(index + 1);
      }
    };
    element.addEventListener('click', onClick);
    return () => element.removeEventListener('click', onClick);
  };
  // back from there leads home, not into the show again
  const goOn = () => (isStretchNext ? replaceScreen({screen: 'stretch'}) : openTab('standings'));
</script>

{#snippet said({headline, detail}: BeatWords)}
  <h2>{headline}</h2>
  <p>{detail}</p>
{/snippet}
{#snippet onward()}
  <button class="button primary" id="leaveTurnover" onclick={goOn}>
    {isStretchNext ? 'Watch the home stretch' : 'See the standings'}
  </button>
{/snippet}

{#if isStill}
  <StillTurnover {beats} {words} {onward} />
{:else}
  <Screen id="turnover" title="Everyone’s bets" immersive onback={() => navigator.pop()}>
    <div class="turnover" bind:clientWidth={screenWidth} bind:clientHeight={screenHeight} {@attach tapAnywhere}>
      <div class="table" aria-hidden="true">
        {#if headerHeight && panelHeight}
          <Stage scene={table} label="Everyone’s bet slips on a table">
            {#snippet fallback()}<span {@attach () => void (hasNoStage = true)}></span>{/snippet}
          </Stage>
        {/if}
      </div>
      {#if split && isTold}
        <div class="sides" style:top="{headingTop}px" in:rise={{y: 8}}>
          {#each split.sides as side (side.what)}
            {const {what, chips} = $derived(sideWords(side))}
            <p><strong>{what}</strong>{chips}</p>
          {/each}
        </div>
      {/if}
      <header bind:offsetHeight={headerHeight}>
        <button class="corner" id="closeTurnover" aria-label="Close" onclick={() => navigator.pop()}>
          <Icon name="close" />
        </button>
        <span class="beats" role="img" aria-label="{index + 1} of {beats.length}">
          {#each beats as { kind }, at (kind)}<i class={[at < index && 'past', at === index && 'now']}></i>{/each}
        </span>
        {#if isOver}
          <button class="corner" id="replayTurnover" aria-label="Watch it again" onclick={replay} in:rise={{y: 6}}>
            <Icon name="replay" />
          </button>
        {/if}
      </header>
      <div class="panel" bind:offsetHeight={panelHeight}>
        <div class="said">
          <!-- as tall as the longest of them, so the table never moves -->
          {#each words as one, at (at)}
            <div class="words sizer" aria-hidden="true" inert>
              <span class="lead">{one.lead}</span>{@render said(one)}
            </div>
          {/each}
          {#key showing}
            <div class="words" role="status">
              <span class="lead" in:rise={{y: 8}}>{words[index].lead}</span>
              {#if isTold}<div in:rise|global={{y: 14}}>{@render said(words[index])}</div>{/if}
            </div>
          {/key}
        </div>
        <footer>
          {#if isOver}
            <div in:rise={{y: 10}}>{@render onward()}</div>
          {:else}
            <button class="button" id="skipTurnover" onclick={skip} in:rise={{y: 10}}>Skip</button>
          {/if}
        </footer>
      </div>
    </div>
  </Screen>
{/if}

<style>
  .turnover,
  .table {
    position: absolute;
    inset: 0;
  }
  header {
    position: absolute;
    inset: 0 0 auto;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    height: calc(var(--top-clear) + 48px);
    padding: var(--top-clear) var(--page-gutter) 0;
    background: linear-gradient(var(--color-background) 60%, transparent);
  }
  .beats {
    display: flex;
    gap: var(--space-1);
  }
  /* a slip for each picture: white once it is up */
  .beats i {
    width: 18px;
    height: 11px;
    background: var(--color-surface-raised);
    transition: background-color var(--duration-base) var(--ease-out);
  }
  .beats .past {
    background: var(--color-text-faint);
  }
  .beats .now {
    background: var(--color-paper-plain);
  }
  .corner {
    display: grid;
    place-items: center;
    width: var(--tap-min);
    height: var(--tap-min);
    margin-left: calc(var(--space-3) * -1);
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-text);
  }
  .corner:last-child {
    justify-self: end;
    margin: 0 calc(var(--space-3) * -1) 0 0;
  }
  .corner:active {
    opacity: 0.6;
  }
  .sides {
    position: absolute;
    inset-inline: 14px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    pointer-events: none;
  }
  .sides p {
    display: grid;
    justify-items: center;
    padding-inline: var(--space-1);
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-align: center;
  }
  .sides strong {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-headline);
    font-stretch: var(--width-condensed);
    color: var(--color-text);
  }
  .panel {
    position: absolute;
    inset: auto 0 0;
    display: grid;
    gap: var(--space-4);
    max-height: 62%;
    padding: var(--space-4) var(--page-gutter) var(--bottom-clear);
    background: var(--color-background);
    box-shadow: var(--shadow-groove);
  }
  .said {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
    overflow-y: auto;
    touch-action: var(--screen-touch-action);
  }
  .words {
    grid-area: 1 / 1;
  }
  .sizer {
    visibility: hidden;
  }
  .lead {
    display: block;
    margin-bottom: var(--space-1);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  h2 {
    font: var(--font-title);
    font-stretch: var(--width-figure);
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  p {
    font: var(--font-callout);
    text-wrap: pretty;
  }
  h2 + p {
    margin-top: var(--space-1);
  }
  footer :global(.button) {
    width: 100%;
  }
</style>
