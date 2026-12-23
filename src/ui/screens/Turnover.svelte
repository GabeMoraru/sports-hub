<!-- The turnover: betting has closed and everyone's slips turn over at once. The way in, light enough to come with the other
     screens: my own results first, and the show itself (parts/turnover/TurnoverShow.svelte) once it is here. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {hub} from '../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {turnoverBets} from '../../app/turnover.svelte.ts';
  import {isMyWeekHeld} from '../../app/unseenResults.svelte.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
  import ResultsFirst from '../parts/ResultsFirst.svelte';

  // one that settles while I watch waits for its own reveal, and stays out of this
  const isHeld = untrack(isMyWeekHeld);
  let hasStarted = $state(false);
  $effect(() => {
    if (!isHeld && turnoverBets()?.length) hasStarted = true;
  });
  const loading = $derived(hub.week === undefined || !hub.myBets || !hub.otherBets);
  const back = () => navigator.pop();
</script>

{#snippet instead(title: string, text: string)}
  <EmptyState {title} {text}>
    {#snippet action()}<button class="button" onclick={() => openTab('standings')}>See the standings</button>{/snippet}
  </EmptyState>
{/snippet}

{#if hasStarted}
  {#await import('../parts/turnover/TurnoverShow.svelte')}
    <Screen id="turnover" title="Everyone’s bets" onback={back}><div aria-busy="true"></div></Screen>
  {:then { default: TurnoverShow }}
    <TurnoverShow />
  {:catch}
    <Screen id="turnover" title="Everyone’s bets" onback={back}>
      {@render instead('This couldn’t load', 'You’re offline. Everyone’s bets are in the standings too.')}
    </Screen>
  {/await}
{:else}
  <Screen id="turnover" title="Everyone’s bets" onback={back}>
    {#if isHeld}
      <ResultsFirst what="Everyone’s bets" />
    {:else if !loading}
      {@render instead('Nothing to turn over yet', 'Everyone’s bets turn face up when betting closes for the week.')}
    {/if}
  </Screen>
{/if}
