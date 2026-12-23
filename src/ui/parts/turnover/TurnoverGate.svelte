<!-- Whether there is something to turn over: my own results first, then the show, once everyone's bets are in. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {hub} from '../../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../../app/navigation.ts';
  import {turnoverBets} from '../../../app/turnover.svelte.ts';
  import {isBettingClosed} from '../../../app/table.svelte.ts';
  import {isMyWeekHeld} from '../../../app/unseenResults.svelte.ts';
  import Screen from '../../../kit/ui/Screen.svelte';
  import EmptyState from '../EmptyState.svelte';
  import ResultsFirst from '../ResultsFirst.svelte';
  import TurnoverShow from './TurnoverShow.svelte';

  // one that settles while I watch waits for its own reveal, and stays out of this
  const isHeld = untrack(isMyWeekHeld);
  let hasStarted = $state(false);
  $effect(() => {
    if (!isHeld && turnoverBets()?.length) hasStarted = true;
  });
  const loading = $derived(hub.week === undefined || (isBettingClosed() && !turnoverBets() && !hub.isOffline));
  const back = () => navigator.pop();
</script>

{#snippet instead(title: string, text: string)}
  <EmptyState {title} {text}>
    {#snippet action()}<button class="button" onclick={() => openTab('standings')}>See the standings</button>{/snippet}
  </EmptyState>
{/snippet}

{#if hasStarted}
  <TurnoverShow />
{:else}
  <Screen id="turnover" title="Everyone’s bets" onback={back}>
    {#if isHeld}
      <ResultsFirst what="Everyone’s bets" />
    {:else if !loading}
      {@render instead('Nothing to turn over yet', 'Everyone’s bets turn face up when betting closes for the week.')}
    {/if}
  </Screen>
{/if}
