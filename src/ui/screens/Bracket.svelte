<!-- The playoffs: the whole bracket with my path through it, this week's matches live, and before the playoffs who would
     play whom if the season ended today. Once it is decided, the crowning comes first. -->
<script lang="ts">
  import {hub, memberById} from '../../app/hub.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import {championId, crownHidden, hasClinch, isClinchWaiting, myBeat} from '../../app/crowning.ts';
  import {areEveryonesProfitsOut, shownProfitIn, weekRows} from '../../app/table.svelte.ts';
  import {isMySeasonHeld} from '../../app/unseenResults.svelte.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {liveRound, projectedBracket, roundAsItStands} from '../../model/bracket.ts';
  import {seasonTable} from '../../model/table.ts';
  import type {PlayoffMatch} from '../../model/types.ts';
  import ChampionWords from '../parts/crowning/ChampionWords.svelte';
  import CrownWaiting from '../parts/crowning/CrownWaiting.svelte';
  import {showClinchFirst} from '../parts/crowning/showClinchFirst.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import ResultsFirst from '../parts/ResultsFirst.svelte';
  import BracketTree from '../parts/table/BracketTree.svelte';
  import BracketWords from '../parts/table/BracketWords.svelte';
  import TableSkeleton from '../parts/table/TableSkeleton.svelte';

  $effect(showClinchFirst);
  const beat = $derived(myBeat());

  const isProjected = $derived(!hub.bracket?.length);
  const bracket = $derived(isProjected ? projectedBracket(hub.standings ?? []) : hub.bracket!);
  const champion = $derived(memberById(championId() ?? ''));
  const seats = $derived(seasonTable(hub.standings ?? []).seats);

  const rows = $derived(weekRows());
  const standing = $derived(areEveryonesProfitsOut() && !isProjected ? roundAsItStands(bracket, rows) : []);
  const leaderOf = (match: PlayoffMatch) => standing.find((one) => one.id === match.id)?.winnerId ?? null;
</script>

<Screen id="bracket" title="Playoffs" onback={() => navigator.pop()}>
  {#if !hub.standings || !hub.members || !hub.bracket || isClinchWaiting()}
    <TableSkeleton />
  {:else if isMySeasonHeld()}
    <ResultsFirst what="The bracket" />
  {:else if crownHidden()}
    <CrownWaiting seasonId={hub.week!.seasonId} />
  {:else if !bracket.length}
    <EmptyState
      title="No bracket yet"
      text="It fills in once the first week is final. The top {seats} after week seven play for the title."
    />
  {:else}
    {#if champion}
      <ChampionWords {champion} {bracket} />
    {:else}
      <BracketWords {bracket} {isProjected} {leaderOf} round={liveRound(bracket)} />
    {/if}
    <BracketTree {bracket} {isProjected} {leaderOf} liveProfitOf={(memberId) => shownProfitIn(rows, memberId)} />
    {#if beat && hasClinch(beat)}
      <button class="again" id="clinchAgain" onclick={() => navigator.push({screen: 'clinch'})}>
        {beat.kind === 'qualified' ? 'Watch your seed go up' : 'Watch your win go up'}
      </button>
    {/if}
  {/if}
</Screen>

<style>
  .again {
    display: block;
    min-height: var(--tap-min);
    margin: var(--space-4) auto 0;
    padding: 0 var(--space-4);
    border: 0;
    background: none;
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text-muted);
  }
  .again:active {
    color: var(--color-text);
  }
</style>
