<!-- One settled bet, on the wall: its finals on the board, its ticket under them, why it won or lost, and the winnings in
     lamps in the room left over. A big win sends the board up and takes that room for figures twice the size. The board
     stays from one bet to the next; the ticket is printed fresh, and leaves its own way (paperMoves.ts). -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {fade} from 'svelte/transition';
  import {gameById} from '../../../app/hub.svelte.ts';
  import {animate, EASE, REDUCED_FADE_MS} from '../../../kit/motion.ts';
  import {rise} from '../../../kit/transitions.ts';
  import {betReason} from '../../../model/reasons.ts';
  import type {Bet} from '../../../model/types.ts';
  import {FIGURE_ROWS} from '../lampPanel.ts';
  import Ticket from '../Ticket.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import FinalBoard from './FinalBoard.svelte';
  import {wallFigures, type LampWallEngine} from './lampWall.ts';
  import LampWall, {LAMP_PITCH_PX, wallColumnsFor} from './LampWall.svelte';
  import {leave, printOut} from './paperMoves.ts';
  import type {Reveal} from './reveal.svelte.ts';
  import {COUNT_MS, legsToShow, profitOf, winSizeOf} from './revealMoments.ts';

  let {reveal}: {reveal: Reveal} = $props();

  const bet = $derived(reveal.bet);
  const moment = $derived(reveal.moment);
  const legs = $derived(legsToShow(bet));
  const size = $derived(winSizeOf(bet));
  // on their own, so an effect that reads one runs only when it turns
  const isJudged = $derived(moment.isJudged);
  const isPaid = $derived(moment.isPaid);
  const isLifted = $derived(size === 'big' && isPaid);

  const notesOf = (one: Bet) =>
    [
      one.isAllIn && 'All in',
      one.status === 'won' && one.boostPercent > 0 && `${one.boostPercent}% boost included`,
      one.isPractice && 'Practice bet: tracked, never counted',
    ]
      .filter(Boolean)
      .join(', ');

  const LABEL_PX = 28;
  /** where the stamp lands on a ticket, as a share of its height */
  const STAMP_FROM_TOP = 0.74;
  const JOLT = {small: '0.99', medium: '0.975', big: '0.955'};
  let wall = $state<LampWallEngine | null>(null);
  let stage = $state<HTMLElement>();
  let board = $state<HTMLElement>();
  let papers = $state<HTMLElement>();
  let room = $state<HTMLElement>();
  let labelTop = $state(0);

  // the stamp lands: the ticket gives under it, and a ring goes out through the wall
  $effect(() => {
    if (!isJudged || !papers || !wall || bet.status === 'lost' || untrack(() => reveal.isDone && !reveal.wasCutShort))
      return;
    animate(papers, [{scale: '1'}, {scale: JOLT[size ?? 'small'], offset: 0.35}, {scale: '1'}], {
      duration: 340,
      delay: 120,
      easing: EASE.out,
    });
    // cut short: the figures are already up, and the ring would come from a ticket that has moved
    if (!size || untrack(() => isPaid)) return;
    wall.ring(
      papers.offsetWidth / 2 / LAMP_PITCH_PX + 2,
      (papers.offsetTop + (papers.querySelector<HTMLElement>('.slot')?.offsetHeight ?? 0) * STAMP_FROM_TOP) /
        LAMP_PITCH_PX,
      size,
      performance.now() + 130,
    );
  });

  // the winnings, centered in the room between the words and the foot
  $effect(() => {
    const winSize = size;
    if (!wall || !room || !stage) return;
    if (!winSize || !isPaid) return wall.clear();
    const value = profitOf(bet);
    const {scale} = wallFigures(value, winSize, wallColumnsFor(stage.offsetWidth));
    const top = room.offsetTop - (winSize === 'big' ? (board?.offsetHeight ?? 0) : 0);
    const bottom = room.offsetTop + room.offsetHeight - LABEL_PX;
    const centerRow = Math.round((top + bottom) / 2 / LAMP_PITCH_PX);
    labelTop = (centerRow + (FIGURE_ROWS * scale) / 2) * LAMP_PITCH_PX + 6;
    const isStill = untrack(() => reveal.isDone && !reveal.wasCutShort);
    wall.countUp({value, size: winSize, durationMs: COUNT_MS[winSize], centerRow}, {isStill});
  });
  $effect(() => {
    if (reveal.wasCutShort) wall?.finish();
  });

  const RESULT_WORDS: Partial<Record<Bet['status'], string>> = {won: 'Won', lost: 'Lost', push: 'Push'};
  const announcement = $derived.by(() => {
    if (!isJudged) return '';
    const chips =
      bet.status === 'won' || bet.status === 'lost' ? `, ${Math.abs(profitOf(bet))} chips` : ', stake returned';
    return `${printOfBet(bet).pick}. ${RESULT_WORDS[bet.status] ?? 'Void'}${chips}. ${betReason(bet, gameById)}`;
  });
</script>

<LampWall bind:engine={wall} />
<div class="stage" bind:this={stage}>
  <div class={['upper', isLifted && 'lifted']} style:--board-height="{board?.offsetHeight ?? 0}px">
    <div class="board" bind:this={board}>
      <FinalBoard legs={legs.length ? legs : bet.legs.slice(0, 1)} legCount={bet.legs.length} {moment} />
    </div>
    <div class="papers" bind:this={papers}>
      {#each [reveal] as one (one)}
        {const isOver = $derived(one.moment.isJudged)}
        <div class="slot" in:printOut|global={{isStill: one.isDone}} out:leave={{status: one.bet.status}}>
          <Ticket print={printOfBet(isOver ? one.bet : {...one.bet, status: 'open'})} />
        </div>
        <div class="words" out:fade={{duration: REDUCED_FADE_MS}}>
          {#if isOver}
            <p class="reason" in:rise={{y: 10, delay: 160}}>{betReason(one.bet, gameById)}</p>
            {#if notesOf(one.bet)}<p class="notes" in:rise={{y: 10, delay: 220}}>{notesOf(one.bet)}</p>{/if}
          {/if}
        </div>
      {/each}
      <p class="srOnly" role="status">{announcement}</p>
    </div>
  </div>
  <div class="room" bind:this={room}></div>
  {#if size && isPaid}
    <p class="label" style:top="{labelTop}px" in:rise={{y: 6, delay: 200}} out:fade={{duration: REDUCED_FADE_MS}}>
      <span class="srOnly">{profitOf(bet)}</span> chips won
    </p>
  {/if}
</div>

<style>
  .stage {
    /* the ticket and the flaps are printed shorter when it is not tall enough for them and the winnings */
    container: tight / size;
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    padding: calc(var(--top-clear) + 48px) var(--page-gutter) calc(var(--bottom-clear) + 50px + var(--space-3));
  }
  .upper {
    transition: transform var(--duration-slow) var(--ease-out);
  }
  .board {
    padding-bottom: var(--space-3);
    transition: opacity var(--duration-base) var(--ease-out);
  }
  /* a big win: the board goes up and out, and the ticket takes its place */
  .lifted {
    transform: translateY(calc(var(--board-height) * -1));
  }
  .lifted .board {
    opacity: 0;
  }
  .papers {
    display: grid;
    grid-template-rows: auto auto;
    /* tickets come out from under the board: cut at the top, free to leave everywhere else */
    clip-path: inset(0 -600px -900px);
  }
  .slot {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .words {
    grid-area: 2 / 1;
    min-height: 44px;
    padding-top: var(--space-4);
  }
  .reason {
    font: var(--font-headline);
    text-wrap: balance;
  }
  @media (min-height: 800px) {
    .reason {
      font: var(--font-title);
      font-stretch: var(--width-figure);
    }
  }
  .notes {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  @container tight (max-height: 27em) {
    .words {
      min-height: 0;
      padding-top: var(--space-2);
    }
  }
  .room {
    flex: 1;
  }
  .label {
    position: absolute;
    inset-inline: 0;
    font: var(--font-callout);
    font-weight: 600;
    text-align: center;
  }
  @media (prefers-reduced-motion: reduce) {
    .upper,
    .board {
      transition: none;
    }
  }
</style>
