<!-- The playoffs: the whole bracket with my path through it, this week's matches live, and before the playoffs who would
     play whom if the season ended today. Once it is decided, the champion goes up on the big board above it. -->
<script lang="ts">
  import {hub, memberById} from '../../app/hub.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import {championId, isBettingClosed, weekRows} from '../../app/table.svelte.ts';
  import {shownChips} from '../../app/unseenResults.svelte.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {liveRound, projectedBracket, roundAsItStands} from '../../model/bracket.ts';
  import {WEEKLY_BANKROLL} from '../../model/limits.ts';
  import {seasonTable} from '../../model/table.ts';
  import type {PlayoffMatch} from '../../model/types.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import BracketTree from '../parts/table/BracketTree.svelte';
  import BracketWords from '../parts/table/BracketWords.svelte';
  import Champion from '../parts/table/Champion.svelte';
  import TableSkeleton from '../parts/table/TableSkeleton.svelte';

  const isProjected = $derived(!hub.bracket?.length);
  const bracket = $derived(isProjected ? projectedBracket(hub.standings ?? []) : hub.bracket!);
  const champion = $derived(memberById(championId() ?? ''));
  const seats = $derived(seasonTable(hub.standings ?? []).seats);

  const rows = $derived(weekRows());
  const standing = $derived(isBettingClosed() && !isProjected ? roundAsItStands(bracket, rows) : []);
  const leaderOf = (match: PlayoffMatch) => standing.find((one) => one.id === match.id)?.winnerId ?? null;
  const liveProfitOf = (memberId: string) => {
    const chips = memberId === hub.memberId ? shownChips() : isBettingClosed() ? hub.bankrolls[memberId] : null;
    return chips === null || chips === undefined ? null : chips - WEEKLY_BANKROLL;
  };
</script>

<Screen id="bracket" title="Playoffs" onback={() => navigator.pop()}>
  {#if !hub.standings || !hub.members || !hub.bracket}
    <TableSkeleton />
  {:else if !bracket.length}
    <EmptyState
      title="No bracket yet"
      text="It fills in once the first week is final. The top {seats} after week seven play for the title."
    />
  {:else}
    {#if champion}
      <Champion {champion} {bracket} />
    {:else}
      <BracketWords {bracket} {isProjected} {leaderOf} round={liveRound(bracket)} />
    {/if}
    <BracketTree {bracket} {isProjected} {leaderOf} {liveProfitOf} />
  {/if}
</Screen>
