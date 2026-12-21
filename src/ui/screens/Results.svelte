<!-- Settled bets not seen yet, revealed one at a time (losses first, the biggest win last). Placeholder. -->
<script lang="ts">
  import {navigator} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import EmptyState from '../parts/EmptyState.svelte';

  let {betId}: {betId?: string} = $props();
</script>

<Screen id="result" title="Results" onback={() => navigator.pop()}>
  <EmptyState title={betId ? 'This ticket’s result' : 'Nothing new'} text="Settled tickets open here." />
</Screen>
