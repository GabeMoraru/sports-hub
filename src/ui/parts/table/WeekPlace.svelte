<!-- My week in one look: my place, then what holds it up or what it still needs. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {isMyWeekHeld} from '../../../app/unseenResults.svelte.ts';
  import {
    BETS_FOR_A_COUNTED_WEEK,
    CHIPS_FOR_A_COUNTED_WEEK,
    MIN_STAKE,
    WEEKLY_BANKROLL,
  } from '../../../model/limits.ts';
  import {progressOfWeek, type WeekRow} from '../../../model/table.ts';
  import MyPlace from './MyPlace.svelte';
  import {count, dayAndTime, placeFace, recordText} from './tableFaces.ts';

  let {rows, isClosed, isRevealing}: {rows: WeekRow[]; isClosed: boolean; isRevealing: boolean} = $props();

  const mine = $derived(rows.find((row) => row.memberId === hub.memberId));
  const progress = $derived(progressOfWeek(hub.myBets ?? [], hub.memberId ?? '', hub.week?.id ?? ''));
  const isHeld = $derived(isMyWeekHeld());
  const isFinal = $derived(hub.week?.status === 'final');

  const title = $derived.by(() => {
    if (isRevealing) return 'Betting is closed. Bankrolls are turning over.';
    if (!mine) return '';
    if (isClosed) {
      if (isHeld) return 'Your results come first';
      if (!mine.canCount) return 'This week won’t count';
      if (!mine.record) return 'Bankrolls are on their way';
      const {wins, losses, ties} = mine.record;
      const verb = isFinal ? 'beat' : 'are beating';
      return wins + losses + ties ? `You ${verb} ${wins} of ${wins + losses + ties}` : 'Nobody to play this week';
    }
    if (mine.won + mine.lost + mine.pushed === 0) return mine.open ? 'Your bets are in' : 'No bets yet this week';
    return `${recordText({wins: mine.won, losses: mine.lost, ties: mine.pushed})} on settled bets`;
  });
</script>

<MyPlace face={placeFace(mine?.place ?? null, mine?.isTied)} of={rows.length} {title}>
  {#if isRevealing}
    <p>Places follow the chips.</p>
  {:else if !isClosed}
    <p>
      {#if progress.isCounted}
        Your week counts: {count(progress.settledBets, 'settled bet')}, {progress.settledChips.toLocaleString()} chips on
        them.
      {:else}
        To count: {progress.settledBets} of {BETS_FOR_A_COUNTED_WEEK} bets settled, {progress.settledChips.toLocaleString()}
        of {CHIPS_FOR_A_COUNTED_WEEK} chips on them.
      {/if}
    </p>
    {#if hub.week}<p>Bankrolls turn over {dayAndTime(hub.week.bettingClosesAt)}, when betting closes.</p>{/if}
  {:else if mine}
    {#if isHeld}
      <p>Your place shows once you’ve seen them.</p>
    {:else if !mine.canCount}
      <p>It takes {BETS_FOR_A_COUNTED_WEEK} bets with {CHIPS_FOR_A_COUNTED_WEEK} chips on them.</p>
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
