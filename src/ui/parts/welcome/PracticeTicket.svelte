<!-- One practice bet, learned by placing it: a price on a flap, a stake, what it wins, then the game in lamps and the
     ticket stamped and torn. The bet slip's own ticket and counter: the chips wait there from the start, and cross the line
     when there is something to bet on. Four steps, three taps, about 20 seconds. All of it is made up on this phone
     (app/practiceTicket.ts): no chips move. -->
<script lang="ts">
  import {finishFirstRun} from '../../../app/firstRun.svelte.ts';
  import {
    PRACTICE_BEATS,
    PRACTICE_GAME,
    PRACTICE_MARKET,
    PRACTICE_STAKES,
    PRACTICE_TEAMS,
    practicePayout,
    practiceProfit,
    practiceScore,
    practiceSelection,
    type PracticeSide,
  } from '../../../app/practiceTicket.ts';
  import {MIN_STAKE, WEEKLY_BANKROLL} from '../../../model/limits.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {arrive} from '../../../kit/motion.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import {popIn, pulse, rise} from '../../../kit/transitions.ts';
  import {formatPrice} from '../../../model/odds.ts';
  import Flap from '../Flap.svelte';
  import LampDigits from '../LampDigits.svelte';
  import StakeLane from '../StakeLane.svelte';
  import Ticket from '../Ticket.svelte';
  import type {TicketPrint} from '../ticketPrint.ts';
  import {takeFocus} from './takeFocus.ts';

  const SIDES: PracticeSide[] = ['away', 'home'];
  const BEAT_MS = 850;

  let {isOver = $bindable(false)}: {isOver?: boolean} = $props();

  let picked = $state<PracticeSide | null>(null);
  let stake = $state<number>(PRACTICE_STAKES[1]);
  /** -1 until the bet is placed, then the beat of the game being played */
  let beat = $state(-1);
  const isPlaced = $derived(beat >= 0);
  $effect(() => {
    isOver = beat >= PRACTICE_BEATS;
  });

  const print = $derived.by((): TicketPrint | null => {
    if (!picked) return null;
    return {
      pick: PRACTICE_TEAMS[picked],
      price: formatPrice(practiceSelection(picked).price),
      detail: `Moneyline, ${PRACTICE_GAME}`,
      serial: 'PRACTICE',
      code: 'M',
      stake,
      figure: isOver ? practicePayout(picked, stake) : practiceProfit(picked, stake),
      figureLabel: isOver ? 'Paid' : 'To win',
      state: isOver ? 'won' : isPlaced ? 'open' : 'draft',
      stamp: isPlaced && !isOver ? 'PLACED' : undefined,
    };
  });
  const title = $derived(
    isOver ? 'It won' : isPlaced ? 'Your ticket is in' : picked ? 'Choose your stake' : 'Pick who wins',
  );
  const text = $derived.by(() => {
    if (!picked) return '+120 means 100 chips win 120. -140 means you bet 140 to win 100.';
    const profit = practiceProfit(picked, stake);
    if (isOver) return `Your ${stake} back, plus ${profit}. Practice bets always win. Real ones don’t.`;
    if (isPlaced) return `If the ${PRACTICE_TEAMS[picked]} win, you get your ${stake} back and ${profit} more.`;
    return 'If it wins, you get your stake back and the “to win” on top. If it loses, the stake is gone.';
  });

  function pick(side: PracticeSide) {
    if (isPlaced) return;
    picked = side;
    haptic();
  }
  function place() {
    haptic();
    beat = 0;
  }
  $effect(() => {
    if (beat < 0 || beat >= PRACTICE_BEATS) return;
    return afterPaced(BEAT_MS, () => beat++);
  });

  /** the ticket feeds out of the slot in the short pulls of a printer */
  const feed = (paper: HTMLElement) => {
    arrive(paper, [{transform: 'translateY(-101%)'}, {transform: 'none'}], {duration: 620, easing: 'steps(9, end)'});
  };
</script>

<div class="practice">
  <div class="say">
    {#key title}<h1 tabindex="-1" in:rise={{y: 8}} {@attach takeFocus}>{title}</h1>{/key}
    <p aria-live="polite">
      {#key text}<span in:rise={{y: 6}}>{text}</span>{/key}
    </p>
  </div>

  <div class="game">
    {#each SIDES as side (side)}
      <div class="team">
        <span class="name">{PRACTICE_TEAMS[side]}</span>
        <span class="posted">
          {#if isPlaced && picked}
            <span class="score" in:popIn>
              <LampDigits
                value={practiceScore(beat, side, picked)}
                figures={2}
                pitch={4}
                label="{PRACTICE_TEAMS[side]} {practiceScore(beat, side, picked)}"
              />
            </span>
          {:else}
            <Flap
              market={PRACTICE_MARKET}
              selection={practiceSelection(side)}
              label={PRACTICE_TEAMS[side]}
              isPicked={picked === side}
              onclick={() => pick(side)}
            />
          {/if}
        </span>
      </div>
    {/each}
  </div>

  <div class="slot">
    <div class="mouth" aria-hidden="true"></div>
    {#if print}
      <div class="feed"><div {@attach feed}><Ticket {print} words="" /></div></div>
    {:else}
      <p class="note">
        Tap a price and your ticket prints here. The game is made up, and no chips leave your bankroll.
      </p>
    {/if}
  </div>

  <!-- the chips cross the line with the pick, and the stake comes back with the win -->
  <div class="counter">
    <StakeLane
      bankroll={WEEKLY_BANKROLL}
      stake={picked && !isOver ? stake : 0}
      isLocked={!picked || isPlaced}
      onstake={(chips) => (stake = Math.max(MIN_STAKE, chips))}
    />
  </div>

  <div class="actions">
    {#if isOver}
      <button class="button primary" id="finishPractice" in:rise onclick={finishFirstRun}>See the real odds</button>
    {:else if picked && !isPlaced}
      <div class="stakes" role="radiogroup" aria-label="Stake" in:rise>
        {#each PRACTICE_STAKES as chips (chips)}
          <button
            class={['button', 'stake', chips === stake && 'chosen']}
            role="radio"
            aria-checked={chips === stake}
            onclick={() => (stake = chips)}
          >
            {chips}
          </button>
        {/each}
      </div>
      <button class="button primary" id="placePractice" in:rise={{delay: 60}} onclick={place}>
        <span {@attach pulse(stake)}>Bet {stake} chips</span>
      </button>
    {/if}
  </div>
</div>

<style>
  .practice {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .say {
    display: grid;
    gap: var(--space-1);
  }
  h1 {
    font: var(--font-title);
  }
  .say p {
    /* two lines' room: the game below stays put as the words change */
    min-height: 2.7em;
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .say span {
    display: block;
  }
  .team {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 52px;
    box-shadow: var(--shadow-groove);
  }
  .team .name {
    font: var(--font-team);
    font-size: 1.2em;
    font-stretch: var(--width-condensed);
  }
  .posted {
    display: grid;
    justify-items: end;
    align-items: center;
    width: 96px;
    height: calc(46 * var(--pt));
  }
  .slot {
    position: relative;
    /* the ticket's room, there from the start: the counter under it keeps its size */
    min-height: calc(174 * var(--pt));
  }
  .counter {
    display: flex;
    flex-direction: column;
    flex: 1 1 0;
    min-height: 130px;
    margin-inline: calc(var(--page-gutter) * -1);
  }
  .mouth {
    height: 8px;
    margin-inline: calc(var(--space-2) * -1);
    border-radius: var(--radius-flap);
    background: var(--color-seam);
    box-shadow: var(--shadow-recess);
  }
  /* what is still in the machine doesn't show; the sides stay open for the ticket's shadow */
  .feed {
    margin-top: -4px;
    clip-path: inset(0 -24px -40px);
  }
  .actions {
    display: flex;
    gap: var(--space-3);
    min-height: 50px;
  }
  .actions > .primary {
    flex: 1;
  }
  .stakes {
    display: flex;
    gap: var(--space-2);
  }
  .stake {
    width: 52px;
    padding: 0;
  }
  .chosen {
    background: var(--color-text);
    color: var(--color-background);
  }
  .note {
    margin-top: var(--space-4);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  /* a short phone: the buttons stay on it. On the shortest there is no room to push chips, and the ticket says it alone */
  @media (max-height: 700px) {
    .practice {
      gap: var(--space-2);
    }
    .counter {
      min-height: 112px;
    }
  }
  @media (max-height: 600px) {
    .counter {
      display: none;
    }
  }
</style>
