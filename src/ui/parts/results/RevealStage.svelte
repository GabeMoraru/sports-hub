<!-- One settled bet: its finals on the board, the lamps running at its line, its ticket under them, why it won or lost.
     A win is then paid: the board goes up out of the way, the chips come across the counter at the foot (`onpay` says
     what and where from), and the winnings run up on the wall of lamps between. A parlay's lamps meanwhile say what
     rides on the next leg. The board stays from one bet to the next; the ticket is printed fresh, and leaves its own way
     (paperMoves.ts). -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {fade} from 'svelte/transition';
  import {gameById, hub} from '../../../app/hub.svelte.ts';
  import {animate, EASE, REDUCED_FADE_MS} from '../../../kit/motion.ts';
  import {rise} from '../../../kit/transitions.ts';
  import type {Followers} from '../../../model/follows.ts';
  import {legCover} from '../../../model/legCover.ts';
  import {betReason, legReason} from '../../../model/reasons.ts';
  import type {Bet} from '../../../model/types.ts';
  import {betProfit, eventWords, ridingAfter, winSizeOf} from '../../../model/winSize.ts';
  import type {Payout} from '../../scenes/payout.ts';
  import {CHIPS_SHARE} from '../../scenes/payoutTiming.ts';
  import {count} from '../figures.ts';
  import {groupHadIt} from '../followWords.ts';
  import {FIGURE_ROWS} from '../lampPanel.ts';
  import Ticket from '../Ticket.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import FinalBoard from './FinalBoard.svelte';
  import {wallFigures, type LampWallEngine} from './lampWall.ts';
  import LampWall, {LAMP_PITCH_PX, wallColumnsFor} from './LampWall.svelte';
  import LineRun from './LineRun.svelte';
  import {companyWords, punchedNamesOf} from './companyWords.ts';
  import {leave, printOut} from './paperMoves.ts';
  import type {Reveal} from './reveal.svelte.ts';
  import {COUNT_MS, legsToShow} from './revealMoments.ts';

  let {
    reveal,
    onpay,
  }: {
    reveal: Reveal;
    onpay: (payout: Payout | null) => void;
  } = $props();

  const bet = $derived(reveal.bet);
  const moment = $derived(reveal.moment);
  const legs = $derived(legsToShow(bet));
  const leg = $derived(legs[moment.leg]);
  const cover = $derived(leg ? legCover(leg, gameById(leg.gameId)) : null);
  const size = $derived(winSizeOf(bet));
  // on their own, so an effect that reads one runs only when it turns
  const isJudged = $derived(moment.isJudged);
  const isWalled = $derived(moment.isWalled);
  const isPaid = $derived(moment.isPaid);
  /** what rides on the leg that is up; null: no parlay, or it is settled */
  const riding = $derived(bet.legs.length > 1 && legs.length && !isJudged ? ridingAfter(bet, moment.marked) : null);

  /** what the board said, once it is out of the way */
  const finalOf = (one: Bet) => {
    const game = one.legs.length === 1 ? gameById(one.legs[0].gameId) : null;
    if (!game || one.legs[0].marketKind === 'moneyline' || game.awayScore === null || game.homeScore === null)
      return '';
    return `${game.away.abbreviation} ${game.awayScore}, ${game.home.abbreviation} ${game.homeScore}`;
  };
  const isInFeed = (one: Bet) =>
    hub.feed?.some((item) => item.betId === one.id && (item.kind === 'bigWin' || item.kind === 'allIn'));
  /** a full moment only on a win; anything else says it in the line of notes */
  const hasStub = (one: Bet, followers: Followers) => one.status === 'won' && punchedNamesOf(followers).length > 0;
  const notesOf = ({bet: one, followers}: Reveal) =>
    [
      !hasStub(one, followers) && companyWords(one, followers).replace(/\.$/, ''),
      one.status === 'won' && finalOf(one),
      // the group's win; a loss is said in the words of any other
      one.status === 'won' && groupHadIt(one),
      one.isAllIn && 'All in',
      one.status === 'won' && one.boostPercent > 0 && `${one.boostPercent}% boost included`,
      one.isPractice && 'Practice bet: tracked, never counted',
      one.status === 'won' && isInFeed(one) && 'Everyone sees it in the feed',
    ]
      .filter(Boolean)
      .join(' · ');

  const LABEL_PX = 30;
  /** between the words and the lamps under them */
  const LAMPS_CLEAR_PX = 14;
  /** where the stamp lands on a ticket, as a share of its height */
  const STAMP_FROM_TOP = 0.74;
  const JOLT = {nod: '0.985', payday: '0.97', event: '0.945'};
  let wall = $state<LampWallEngine | null>(null);
  let stage = $state<HTMLElement>();
  let board = $state<HTMLElement>();
  let papers = $state<HTMLElement>();
  let room = $state<HTMLElement>();
  let labelTop = $state(0);
  const isStill = () => untrack(() => reveal.startsAtEnd);
  const wasCut = () => untrack(() => reveal.wasCutShort);
  const ticketHeight = () => papers?.querySelector<HTMLElement>('.slot')?.offsetHeight ?? 0;

  // the stamp lands: the ticket gives under it, and a ring goes out through the wall
  $effect(() => {
    if (!isJudged || !papers || !wall || bet.status === 'lost' || isStill()) return;
    animate(papers, [{scale: '1'}, {scale: JOLT[size ?? 'nod'], offset: 0.35}, {scale: '1'}], {
      duration: 340,
      delay: 120,
      easing: EASE.out,
    });
    // cut short: the figures are already up, and the ring would come from a ticket that has moved
    if (!size || wasCut()) return;
    const [column, row] = [papers.offsetWidth / 2, papers.offsetTop + ticketHeight() * STAMP_FROM_TOP];
    wall.ring(column / LAMP_PITCH_PX + 2, row / LAMP_PITCH_PX, size, performance.now() + 130);
  });

  // the chips: an event's with the wall they burst from, any other's as the board goes up
  const isPaying = $derived(!!size && (isWalled || isPaid));
  $effect(() => {
    const winSize = size;
    if (!isPaying || !winSize || !stage || !papers || !board) return onpay(null);
    const stampTop = papers.offsetTop + ticketHeight() * STAMP_FROM_TOP;
    onpay({
      chips: bet.payout,
      size: winSize,
      // cut short of its wall, or without one: only the chips
      words: winSize === 'event' && !wasCut() && !untrack(() => reveal.isWithoutWall) ? eventWords(bet) : null,
      isStill: isStill(),
      clearTop: parseFloat(getComputedStyle(stage).paddingTop),
      ledge: papers.offsetTop - board.offsetHeight,
      stamp: {x: stage.offsetWidth / 2, y: stampTop},
    });
  });

  // the figures: what rides, then the winnings, centered between the words and the chips
  let lastRiding = 0;
  $effect(() => {
    const shownRiding = riding;
    if (!wall || !room || !stage) return;
    const isWin = size && isPaid;
    if (!isWin && shownRiding === null) return wall.clear();
    const top = room.offsetTop - (isWin ? (board?.offsetHeight ?? 0) : 0) + LAMPS_CLEAR_PX;
    const bottom = room.offsetTop + room.offsetHeight - (isWin ? CHIPS_SHARE[size] * stage.offsetWidth : 0) - LABEL_PX;
    // a nod's figures stay small: twice the size is for a win that earned it, and for what is riding
    const isLarge = !(isWin && size === 'nod') && bottom - top >= FIGURE_ROWS * 2 * LAMP_PITCH_PX;
    const figures = isWin
      ? {value: betProfit(bet), size, isLarge}
      : {from: lastRiding || shownRiding!, value: shownRiding!, size: null, isLarge};
    lastRiding = isWin ? 0 : shownRiding!;
    const {scale} = wallFigures(figures, wallColumnsFor(stage.offsetWidth));
    // where there is too little room, nearer the chips rather than over the words
    const centerRow = Math.round(
      Math.max((top + bottom) / 2 / LAMP_PITCH_PX, top / LAMP_PITCH_PX + (FIGURE_ROWS * scale) / 2),
    );
    labelTop = (centerRow + (FIGURE_ROWS * scale) / 2) * LAMP_PITCH_PX + 7;
    wall.countUp({...figures, durationMs: isWin ? COUNT_MS[size] : 420, centerRow}, {isStill: isStill()});
  });
  $effect(() => {
    if (reveal.wasCutShort) wall?.finish();
  });
  const figuresLabel = $derived(
    size && isPaid ? 'chips won' : riding !== null ? (moment.marked ? 'riding on this leg' : 'riding') : '',
  );

  const RESULT_WORDS: Partial<Record<Bet['status'], string>> = {won: 'Won', lost: 'Lost', push: 'Push'};
  const announcement = $derived.by(() => {
    if (!isJudged) return '';
    const profit = betProfit(bet);
    const chips = profit ? `, ${count(Math.abs(profit), 'chip')}` : ', stake returned';
    const paid = size ? ` ${count(bet.payout, 'chip')} paid.` : '';
    return `${printOfBet(bet).pick}. ${RESULT_WORDS[bet.status] ?? 'Void'}${chips}.${paid} ${companyWords(bet, reveal.followers)} ${betReason(bet, gameById)}`;
  });
</script>

<LampWall bind:engine={wall} />
<div class="stage" bind:this={stage}>
  <div
    class={['upper', isPaying && 'lifted', isWalled && !isPaid && 'walled']}
    style:--board-height="{board?.offsetHeight ?? 0}px"
  >
    <div class="board" bind:this={board}>
      <FinalBoard legs={legs.length ? legs : bet.legs.slice(0, 1)} legCount={bet.legs.length} {moment} />
      {#if leg}
        {#key leg}
          <LineRun
            {cover}
            result={leg.result}
            reason={legReason(leg, gameById(leg.gameId))}
            isPosted={moment.isPosted}
            isMarked={moment.marked > moment.leg}
            isStill={reveal.startsAtEnd || reveal.wasCutShort}
            runMs={moment.runMs}
          />
        {/key}
      {/if}
    </div>
    <div class="papers" bind:this={papers}>
      {#each [reveal] as one (one)}
        {const isOver = $derived(one.moment.isJudged)}
        <div class="slot" in:printOut|global={{isStill: one.startsAtEnd}} out:leave={{status: one.bet.status}}>
          <Ticket print={printOfBet(isOver ? one.bet : {...one.bet, status: 'open'})} />
        </div>
        <div class="words" out:fade={{duration: REDUCED_FADE_MS}}>
          {#if isOver}
            {#if hasStub(one.bet, one.followers)}
              <div class="stub">
                <!-- code of its own: few wins need it, and it is on the phone before one does -->
                {#await import('./PunchedStub.svelte') then { default: PunchedStub }}
                  <PunchedStub names={punchedNamesOf(one.followers)} isStill={one.startsAtEnd || one.wasCutShort} />
                {/await}
              </div>
              <p class="company" in:rise={{y: 10, delay: 420}}>{companyWords(one.bet, one.followers)}</p>
            {/if}
            <p class="reason" in:rise={{y: 10, delay: 160}}>{betReason(one.bet, gameById)}</p>
            {#if notesOf(one)}<p class="notes" in:rise={{y: 10, delay: 220}}>{notesOf(one)}</p>{/if}
          {/if}
        </div>
      {/each}
      <p class="srOnly" role="status">
        {#key announcement}<span in:fade|global={{duration: REDUCED_FADE_MS}}>{announcement}</span>{/key}
      </p>
    </div>
  </div>
  <div class="room" bind:this={room}></div>
  {#if figuresLabel}
    {#key figuresLabel}
      <p
        class="label"
        style:top="{labelTop}px"
        in:rise|global={{y: 6, delay: isPaid ? 200 : 0}}
        out:fade={{duration: REDUCED_FADE_MS}}
      >
        <span class="srOnly">{size && isPaid ? betProfit(bet) : riding}</span>
        {figuresLabel}
      </p>
    {/key}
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
  /* a win: the board goes up and out for the chips to come from behind it, and the ticket takes its place */
  .lifted {
    transform: translateY(calc(var(--board-height) * -1));
  }
  .lifted .board {
    opacity: 0;
  }
  /* an event: gone once the big board's flaps have fallen over it, and back the moment they go */
  .walled {
    opacity: 0;
    transition:
      transform 0s 700ms,
      opacity 0s 700ms;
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
  .stub {
    /* its room, before it comes */
    min-height: 32px;
    /* out from under the ticket, against its edge */
    margin: calc(var(--space-4) * -1 - 3px) 0 var(--space-3);
  }
  .company {
    font: var(--font-callout);
    font-weight: 650;
    margin-bottom: var(--space-1);
    text-wrap: pretty;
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
    /* the names in words are enough where the winnings need the room */
    .stub {
      /* its room, before it comes */
      min-height: 32px;
      display: none;
    }
  }
  /* the smallest phone with the largest text: the winnings need the line */
  @container tight (max-height: 20em) {
    .notes {
      display: none;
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
