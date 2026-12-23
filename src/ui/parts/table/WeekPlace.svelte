<!-- My week in one look: my place, and what it rests on. What a week needs to count is on Home. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {isMyWeekHeld} from '../../../app/unseenResults.svelte.ts';
  import {
    BETS_FOR_A_COUNTED_WEEK,
    CHIPS_FOR_A_COUNTED_WEEK,
    MIN_STAKE,
    WEEKLY_BANKROLL,
  } from '../../../model/limits.ts';
  import type {WeekRow} from '../../../model/table.ts';
  import ClockFlaps from '../home/ClockFlaps.svelte';
  import {timeLeft} from '../home/times.ts';
  import {createTicker} from '../ticker.svelte.ts';
  import MyPlace from './MyPlace.svelte';
  import {dayAndTime, placeFace} from './tableFaces.ts';
  import {count, recordWords} from '../figures.ts';

  let {rows, isClosed, isRevealing}: {rows: readonly WeekRow[]; isClosed: boolean; isRevealing: boolean} = $props();

  const mine = $derived(rows.find((row) => row.memberId === hub.memberId));
  const isHeld = $derived(isMyWeekHeld());
  const isFinal = $derived(hub.week?.status === 'final');

  const MINUTE = 60_000;
  const ticker = createTicker(MINUTE);
  const untilReveal = $derived(hub.week ? timeLeft(hub.week.bettingClosesAt, ticker.now) : []);

  const title = $derived.by(() => {
    if (isRevealing) return 'Betting is closed. Here is how everyone did.';
    if (!mine) return '';
    if (isClosed) {
      if (isHeld) return 'Your results come first';
      if (!mine.canCount) return 'This week won’t count';
      if (!mine.record) return 'Results are on their way';
      const {wins, losses, ties} = mine.record;
      const verb = isFinal ? 'beat' : 'are beating';
      return wins + losses + ties ? `You ${verb} ${wins} of ${wins + losses + ties}` : 'Nobody to play this week';
    }
    if (mine.won + mine.lost + mine.pushed === 0) return mine.open ? 'Your bets are in' : 'No bets yet this week';
    return `${recordWords({wins: mine.won, losses: mine.lost, ties: mine.pushed})} on settled bets`;
  });
</script>

<MyPlace face={placeFace(mine?.place ?? null, mine?.isTied)} of={rows.length} {title}>
  {#if isRevealing}
    <p>The most profit takes first place.</p>
  {:else if !isClosed}
    {#if hub.week}
      <div class="reveal">
        <p>Everyone’s profit is revealed {untilReveal.length ? 'in' : 'any moment now'}</p>
        {#if untilReveal.length}<ClockFlaps parts={untilReveal} until={hub.week.bettingClosesAt} />{/if}
      </div>
    {/if}
  {:else if mine}
    {#if isHeld}
      <p>Your place shows once you’ve seen them.</p>
    {:else if !mine.canCount}
      <p>It takes {BETS_FOR_A_COUNTED_WEEK} bets and {CHIPS_FOR_A_COUNTED_WEEK} chips that count.</p>
    {:else if mine.riding}
      <p>{count(mine.riding, 'chip')} still riding. {count(mine.open, 'bet')} can move this.</p>
    {:else if mine.chips !== null && mine.chips < MIN_STAKE}
      <p>Out of chips. A fresh {WEEKLY_BANKROLL.toLocaleString()} comes with the next week.</p>
    {:else}
      <p>{count(mine.chips ?? 0, 'chip')}, all settled.</p>
    {/if}
    {#if hub.week && !isFinal}<p>Final {dayAndTime(hub.week.finalizesAt)}.</p>{:else}<p>The week is final.</p>{/if}
  {/if}
</MyPlace>

<style>
  .reveal {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .reveal p {
    flex: 1 1 8em;
  }
</style>
