<!-- My season in one look: inside the playoffs or not, and by how many games, and what this week can still do to it. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {REGULAR_WEEKS} from '../../../model/season.ts';
  import {reachOfOneWeek, type SeasonTable} from '../../../model/table.ts';
  import MyPlace from './MyPlace.svelte';
  import {placeFace} from './tableFaces.ts';
  import {count, ordinal} from '../figures.ts';

  let {table}: {table: SeasonTable} = $props();

  const mine = $derived(table.rows.find((row) => row.memberId === hub.memberId));
  const isRegular = $derived(hub.week?.stage === 'regular');
  const reach = $derived(
    isRegular && hub.week?.status !== 'final' ? reachOfOneWeek(hub.standings ?? [], hub.memberId ?? '') : null,
  );
  const title = $derived.by(() => {
    if (!table.hasStarted) return 'Everyone starts level';
    if (!mine) return '';
    if (mine.isShortOfWeeks) return 'Out: too few counted weeks';
    if (!isRegular) return mine.isInPlayoffPosition ? `${ordinal(mine.rank)} seed` : 'Missed the playoffs';
    const games = mine.gamesFromLine;
    if (games === null) return 'Everyone here makes the playoffs';
    if (mine.isInPlayoffPosition)
      return games > 0 ? `${count(games, 'game')} inside the playoffs` : 'Inside the playoffs on a tiebreak';
    return games < 0 ? `${count(-games, 'game')} outside the playoffs` : 'Outside the playoffs on a tiebreak';
  });
</script>

<MyPlace face={placeFace(table.hasStarted ? (mine?.rank ?? null) : null)} of={table.rows.length} {title}>
  {#if !isRegular}
    <p>The table is final after {REGULAR_WEEKS} weeks.</p>
  {:else}
    {#if table.hasStarted && reach}
      <p>
        {#if reach.best === reach.worst}
          This week can’t move you.
        {:else}
          This week can put you anywhere from {ordinal(reach.best)} to {ordinal(reach.worst)}.
        {/if}
      </p>
    {/if}
    <p>
      {hub.week && hub.week.number < REGULAR_WEEKS ? `Week ${hub.week.number} of ${REGULAR_WEEKS}.` : 'Last week.'}
      {#if table.lineAfter !== null}
        The top {table.seats} make the playoffs.
      {:else}
        Your place decides who you meet.
      {/if}
    </p>
  {/if}
</MyPlace>
