<!-- The turnover: betting has closed and everyone's slips turn over at once. All of it is code of its own, once a week, and this only waits for it:
     parts/turnover/TurnoverGate.svelte. -->
<script lang="ts">
  import {navigator} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
</script>

{#snippet waiting(title = '', text = '')}
  <Screen id="turnover" title="Everyone’s bets" onback={() => navigator.pop()}>
    {#if title}<EmptyState {title} {text} />{/if}
  </Screen>
{/snippet}

{#await import('../parts/turnover/TurnoverGate.svelte')}
  {@render waiting()}
{:then { default: TurnoverGate }}
  <TurnoverGate />
{:catch}
  {@render waiting('This couldn’t load', 'You’re offline. Everyone’s bets are in the standings too.')}
{/await}
