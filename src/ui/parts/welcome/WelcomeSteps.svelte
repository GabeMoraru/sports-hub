<!-- What the way in shows once it is known who this is (screens/Welcome.svelte): the big board with the words of a step
     under it, or the practice ticket. A chunk of its own: a member who opens the app never sees any of it. -->
<script lang="ts">
  import {firstRun, type WelcomeStep} from '../../../app/firstRun.svelte.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {animate, DURATION, EASE, REDUCED_FADE_MS} from '../../../kit/motion.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import {rise} from '../../../kit/transitions.ts';
  import ChooseUsername from './ChooseUsername.svelte';
  import LetterBoard from './LetterBoard.svelte';
  import {boardHeight, postingMs, rowsThatFit, type BoardLine} from './letterBoard.ts';
  import Opening from './Opening.svelte';
  import Posted from './Posted.svelte';
  import PracticeTicket from './PracticeTicket.svelte';
  import {FEWEST_PITCH_ROWS, pitchOn} from './pitch.ts';

  let {step, isPracticeOver = $bindable()}: {step: WelcomeStep; isPracticeOver: boolean} = $props();

  const CHOOSING_ROWS = 3;
  const BOARD_PADDING = 6;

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

  /** the words that leave stay where they were while the new ones arrive */
  function stepAside(event: CustomEvent & {currentTarget: HTMLElement}) {
    const words = event.currentTarget;
    words.style.width = `${words.offsetWidth}px`;
    words.classList.add('leaving');
  }
  const fadeQuickly = (_: Element) => ({duration: REDUCED_FADE_MS, css: (t: number) => `opacity: ${t}`});
</script>

{#if step === 'practice'}
  <div class="practice" in:rise={{delay: 80}}><PracticeTicket bind:isOver={isPracticeOver} /></div>
{:else if step !== 'waiting'}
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

<style>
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
</style>
