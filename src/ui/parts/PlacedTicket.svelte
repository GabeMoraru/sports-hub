<!-- The bet slip's ticket, and the moment the book takes it, as big as the bet (`placedSizeOf`). Small: the stamp, at once.
     More at stake: the paper lifts to meet the stamp and gives under it; a parlay prints its legs below first, one by one,
     and the stamp comes last. All of it is only looks: the ticket is placed, and the buttons work, from the start. -->
<script lang="ts">
  import type {ComponentProps} from 'svelte';
  import {untrack} from 'svelte';
  import {haptic} from '../../kit/haptics.ts';
  import {animate, arrive, DURATION, EASE, reducedMotion} from '../../kit/motion.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import {formatPrice, priceOf} from '../../model/odds.ts';
  import {placedSizeOf} from '../../model/placedSize.ts';
  import type {Bet} from '../../model/types.ts';
  import Paper from './Paper.svelte';
  import Ticket from './Ticket.svelte';

  let {
    bet,
    print,
    words,
    ...ticket
  }: ComponentProps<typeof Ticket> & {/** once the book has taken it */ bet: Bet | undefined} = $props();

  /** how long the paper is held up for the stamp, and how far */
  const LIFTS = {solid: {ms: 150, y: 3, turn: 0}, big: {ms: 340, y: 9, turn: -0.7}};
  const LEG_MS = 115;
  /** the stamp's own way down, to where it touches (TicketStamp.svelte) */
  const FALL_MS = 130;

  const size = $derived.by(() => {
    // practice counts for nothing, and is made nothing of
    if (!bet || bet.isPractice) return 'small';
    return placedSizeOf({stake: bet.stake, price: priceOf(bet), isAllIn: bet.isAllIn});
  });
  const lift = $derived(size === 'solid' || size === 'big' ? LIFTS[size] : null);
  const legs = $derived(bet && lift && bet.legs.length > 1 ? bet.legs : []);
  const stampAfter = $derived(lift ? lift.ms + legs.length * LEG_MS : 0);

  let paper = $state<HTMLElement>();
  /** opened again with the bet already placed: nothing happens a second time */
  const wasPlaced = untrack(() => !!bet);
  let isTaken = wasPlaced;
  const feed = (tape: HTMLElement) => {
    if (reducedMotion.matches) return void arrive(tape, []);
    // short pulls, a leg at a time, as a printer feeds
    const pulls = legs.flatMap((_, leg): Keyframe[] => {
      const from = `translateY(${-100 + (leg / legs.length) * 100}%)`;
      const to = `translateY(${-100 + ((leg + 1) / legs.length) * 100}%)`;
      return [
        {transform: from, offset: leg / legs.length, easing: EASE.out},
        {transform: to, offset: (leg + 0.7) / legs.length},
      ];
    });
    animate(tape, [...pulls, {transform: 'none'}], {
      duration: legs.length * LEG_MS,
      delay: DURATION.fast,
      fill: 'backwards',
      easing: 'linear',
    });
  };
  $effect(() => {
    if (isTaken || !bet) return;
    isTaken = true;
    if (!lift || reducedMotion.matches) return;
    const {ms, y, turn} = lift;
    const touches = stampAfter + FALL_MS;
    const duration = touches + DURATION.slow;
    const up = {transform: `translateY(${-y}px) rotate(${turn}deg) scale(${1 + y / 400})`};
    animate(
      paper,
      [
        {transform: 'none', easing: EASE.out},
        {...up, offset: ms / duration},
        {...up, offset: touches / duration, easing: EASE.out},
        {
          transform: `translateY(${y * 0.8}px) scale(${1 - y / 500})`,
          offset: (touches + 50) / duration,
          easing: EASE.spring,
        },
        {transform: 'none'},
      ],
      {duration, easing: 'linear'},
    );
    return afterPaced(touches, haptic);
  });
</script>

<div class="placed" style:--press-delay="{stampAfter}ms" bind:this={paper}>
  <!-- legs that are printed below are not on it a second time, nor is how they win -->
  <Ticket
    {...ticket}
    print={legs.length ? {...print, detail: print.sameGame?.gameLabel ?? '', sameGame: undefined} : print}
    words={legs.length ? null : words}
  />
  {#if legs.length}
    <div class="feed">
      <ol class="tape" {@attach (tape) => untrack(() => (wasPlaced ? undefined : feed(tape)))}>
        <Paper edges="both" />
        {#each legs as leg (leg.marketId)}
          <li>
            <span class="leg">{leg.label}</span>
            <!-- picks from one game have one price between them, which is on the ticket -->
            {#if bet?.sameGamePrice === undefined}<span>{formatPrice(leg.price)}</span>{/if}
          </li>
        {/each}
      </ol>
    </div>
  {/if}
</div>

<style>
  .placed {
    position: relative;
    z-index: 1;
  }
  /* what is still in the machine does not show; it runs out over the counter and takes no room from the chips */
  .feed {
    position: absolute;
    inset: 100% 0 auto;
    margin-top: -1px;
    clip-path: inset(0 -24px -40px);
    pointer-events: none;
  }
  .tape {
    position: relative;
    margin: 0;
    padding: 9px 18px 10px;
    list-style: none;
    filter: drop-shadow(0 8px 12px rgb(0 0 0 / 0.4));
    font: var(--font-callout);
    font-weight: 650;
    color: var(--color-paper-ink);
  }
  li {
    position: relative;
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    line-height: 1.45;
  }
  .leg {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* the smallest phone with the largest text: clear of the button under the counter */
  @container tight (max-height: 25em) {
    .tape {
      padding-block: 6px 7px;
      font: var(--font-caption);
      font-weight: 650;
    }
    li {
      line-height: 1.25;
    }
  }
</style>
