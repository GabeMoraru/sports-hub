<!-- The way in, over everything until there is a member with nowhere else to be (app/firstRun.svelte.ts says which step).
     It starts as the launch screen left it, the icon's flap alone in the middle; then the flap moves up to be the mark
     and the big board posts what this is. The same board takes the new member's name. Then one practice ticket. -->
<script lang="ts">
  import {finishFirstRun, firstRun, welcomeStep} from '../../app/firstRun.svelte.ts';
  import {hub, loadAgain} from '../../app/hub.svelte.ts';
  import appConfig from '../../../app.config.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {animate, DURATION, EASE, REDUCED_FADE_MS, reducedMotion} from '../../kit/motion.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import {rise} from '../../kit/transitions.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import BrandFlap from '../parts/welcome/BrandFlap.svelte';
  import ChooseUsername from '../parts/welcome/ChooseUsername.svelte';
  import LetterBoard from '../parts/welcome/LetterBoard.svelte';
  import {boardHeight, postingMs, rowsThatFit, type BoardLine} from '../parts/welcome/letterBoard.ts';
  import Opening from '../parts/welcome/Opening.svelte';
  import Posted from '../parts/welcome/Posted.svelte';
  import {FEWEST_PITCH_ROWS, pitchOn} from '../parts/welcome/pitch.ts';

  /** how long a wait goes without a word */
  const SLOW_AFTER_MS = 5000;
  const CHOOSING_ROWS = 3;
  const BOARD_PADDING = 6;

  // leaving (the step is null while this fades away): it keeps showing what it showed
  let step = $state(welcomeStep() ?? 'waiting');
  $effect.pre(() => {
    const next = welcomeStep();
    if (next) step = next;
  });

  let isPracticeOver = $state(false);
  let isSlow = $state(false);
  $effect(() => {
    isSlow = false;
    return step === 'waiting' ? afterPaced(SLOW_AFTER_MS, () => (isSlow = true)) : undefined;
  });

  // ---- the board: as many rows as fit above the words, three while a username is typed (the keyboard needs the room)
  let boardWidth = $state(0);
  let boardRoom = $state(0);
  const flapsWidth = $derived(Math.max(0, boardWidth - 2 * BOARD_PADDING));
  const fittingRows = $derived(Math.max(FEWEST_PITCH_ROWS, rowsThatFit(flapsWidth, boardRoom - 2 * BOARD_PADDING)));
  const shownRows = $derived(step === 'choosing' ? CHOOSING_ROWS : fittingRows);
  /** the canvas keeps its rows while the frame closes over them */
  let drawnRows = $state(CHOOSING_ROWS);
  $effect.pre(() => {
    if (step !== 'choosing' && boardWidth) drawnRows = fittingRows;
  });
  const frameHeight = $derived(boardHeight(flapsWidth, shownRows) + 2 * BOARD_PADDING);

  const BLANK_LINE: BoardLine = {text: ''};
  const lines = $derived.by((): BoardLine[] => {
    if (step === 'choosing') return [BLANK_LINE, {text: 'YOUR NAME HERE'}];
    if (step === 'posted') {
      // the newest first, as many as the board holds: these are the people to beat
      const others = (hub.members ?? [])
        .filter((one) => one.id !== hub.memberId)
        .sort((a, b) => b.joinedAt - a.joinedAt);
      return [
        BLANK_LINE,
        {text: firstRun.username, isMine: true},
        BLANK_LINE,
        ...others.slice(0, Math.max(0, drawnRows - 4)).map((one) => ({text: one.username})),
      ];
    }
    return pitchOn(drawnRows);
  });
  // the tick of the last flap of the name
  $effect(() => {
    return step === 'posted' ? afterPaced(postingMs(2), haptic) : undefined;
  });

  let frame = $state<HTMLElement>();
  let lastFrameHeight = 0;
  $effect(() => {
    const grownBy = frameHeight - lastFrameHeight;
    if (frame && lastFrameHeight > 2 * BOARD_PADDING && Math.abs(grownBy) > 1)
      animate(frame, [{clipPath: `inset(0 -8px ${grownBy}px)`}, {clipPath: 'inset(0 -8px 0px)'}], {
        duration: DURATION.slow,
        easing: EASE.screen,
      });
    lastFrameHeight = frameHeight;
  });

  // ---- the mark: one element, in the middle as on the launch screen, then moved to its place in the bar
  let mark = $state<HTMLElement>();
  let markPlace = $state<HTMLElement>();
  let markInBar = $state('none');
  function placeMark() {
    if (!mark || !markPlace) return;
    const parent = mark.offsetParent!.getBoundingClientRect();
    const place = markPlace.getBoundingClientRect();
    const size = mark.offsetWidth;
    const x = place.left - parent.left + place.width / 2 - (mark.offsetLeft + size / 2);
    const y = place.top - parent.top + place.height / 2 - (mark.offsetTop + size / 2);
    markInBar = `translate(${x}px, ${y}px) scale(${place.width / size})`;
  }
  $effect(() => {
    void step;
    placeMark();
  });

  const clear = (_: Element) => ({
    duration: reducedMotion.matches ? REDUCED_FADE_MS : DURATION.base,
    css: (t: number) => `opacity: ${t}`,
  });
  /** the words that leave stay where they were while the new ones arrive */
  function stepAside(event: CustomEvent & {currentTarget: HTMLElement}) {
    const words = event.currentTarget;
    words.style.width = `${words.offsetWidth}px`;
    words.classList.add('leaving');
  }
  const fadeQuickly = (_: Element) => ({duration: REDUCED_FADE_MS, css: (t: number) => `opacity: ${t}`});
</script>

<svelte:window onresize={placeMark} />

{#snippet leading()}
  <span class="brand">
    <span class="markPlace" bind:this={markPlace}></span>
    <span class={['logotype', step !== 'waiting' && 'shown']}>{appConfig.name}</span>
  </span>
{/snippet}
{#snippet actions()}
  {#if step === 'practice' && !isPracticeOver}
    <button class="button skip" id="skipPractice" in:rise out:fadeQuickly onclick={finishFirstRun}>Skip</button>
  {/if}
{/snippet}

<div class="welcome" data-step={step} out:clear|global>
  <Screen id="welcome" title={appConfig.name} {leading} {actions}>
    <div class="page">
      {#if step === 'waiting'}
        <div class="wait" role="status">
          {#if hub.isOffline}
            <p in:rise>No connection. This opens by itself once you’re back online.</p>
            {#if hub.hasLoadFailed}
              <button class="button" id="loadAgain" in:rise onclick={loadAgain}>Try again</button>
            {/if}
          {:else if isSlow}
            <p in:rise>Still connecting…</p>
          {/if}
        </div>
      {:else if step === 'practice'}
        {#await import('../parts/welcome/PracticeTicket.svelte') then { default: PracticeTicket }}
          <div class="practice" in:rise={{delay: 80}}><PracticeTicket bind:isOver={isPracticeOver} /></div>
        {/await}
      {:else}
        <div
          class={['boardRoom', step === 'choosing' && 'closed']}
          style:height={step === 'choosing' ? `${frameHeight}px` : null}
          bind:clientWidth={boardWidth}
          bind:clientHeight={boardRoom}
          in:rise|global={{y: 28, delay: 60}}
          out:fadeQuickly
        >
          <div class="frame" style:height="{frameHeight}px" style:padding="{BOARD_PADDING}px" bind:this={frame}>
            {#if boardWidth}<LetterBoard {lines} rows={drawnRows} />{/if}
          </div>
        </div>
        {#key step}
          <div class="words" in:rise|global={{y: 24, delay: 90}} out:fadeQuickly onoutrostart={stepAside}>
            {#if step === 'opening'}<Opening />{:else if step === 'choosing'}<ChooseUsername />{:else}<Posted />{/if}
          </div>
        {/key}
      {/if}
    </div>
  </Screen>
  <span class="mark" aria-hidden="true" style:transform={step === 'waiting' ? 'none' : markInBar} bind:this={mark}>
    <BrandFlap />
  </span>
</div>

<style>
  .welcome {
    position: absolute;
    inset: 0;
    z-index: 30;
    height: var(--screen);
    overflow: clip;
    background: var(--color-background);
  }
  .page {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    min-height: 100%;
    padding-top: var(--space-2);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    /* the bar's own edge is 4 px outside the page's */
    margin-left: var(--space-1);
  }
  .markPlace {
    width: 32px;
    height: 32px;
  }
  .logotype {
    font: var(--font-logotype);
    font-size: min(1.375em, 7.6vw);
    font-stretch: var(--width-wide);
    white-space: nowrap;
    opacity: 0;
    transition: opacity var(--duration-base) var(--ease-out) 260ms;
  }
  .shown {
    opacity: 1;
  }
  /* 34vw in the middle of the screen: exactly where brand/splash.html draws it */
  .mark {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 20;
    width: min(34vw, calc(var(--app-column-width) * 0.34));
    margin: calc(min(34vw, var(--app-column-width) * 0.34) / -2);
    pointer-events: none;
    transition: transform var(--duration-slow) var(--ease-screen);
  }
  .boardRoom {
    position: relative;
    flex: 1;
    /* six rows at the narrowest phone, whatever else is on screen */
    min-height: 56vw;
  }
  .boardRoom.closed {
    flex: none;
    min-height: 0;
  }
  .frame {
    position: absolute;
    inset: 0 0 auto;
    clip-path: inset(0 -8px 0px);
    border-radius: var(--radius-medium);
    background: var(--color-seam);
    box-shadow: var(--shadow-recess);
  }
  .words {
    position: relative;
  }
  .words:global(.leaving) {
    position: absolute;
    bottom: 0;
  }
  .practice {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .wait {
    position: absolute;
    inset: auto 0 14%;
    text-align: center;
    color: var(--color-text-muted);
  }
  .skip {
    flex: none;
    min-height: var(--tap-min);
    background: none;
    pointer-events: auto;
  }
  @media (prefers-reduced-motion: reduce) {
    .mark {
      transition: none;
    }
  }
</style>
