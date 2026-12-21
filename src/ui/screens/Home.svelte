<!-- Home: the week at a glance. Placeholder: the week's progress, open bets, the boosted game and the feed come here. -->
<script lang="ts">
  import appConfig from '../../../app.config.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
  import {openTab} from '../../app/navigation.ts';
</script>

<TabScreen tab="home" title={appConfig.name}>
  <EmptyState title="The week starts on the board" text="Pick a game and place your first bet.">
    {#snippet action()}
      <button class="button primary" id="goToOdds" onclick={() => openTab('odds')}>See the odds</button>
    {/snippet}
  </EmptyState>
</TabScreen>
