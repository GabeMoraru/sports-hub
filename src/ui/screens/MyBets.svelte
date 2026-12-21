<!-- My bets: open, settled, and progress to a counted week. Placeholder. -->
<script lang="ts">
  import EmptyState from '../parts/EmptyState.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
</script>

<TabScreen tab="bets" title="My bets">
  <EmptyState title="Your tickets print here" text="Open bets first, then settled ones." />
</TabScreen>
