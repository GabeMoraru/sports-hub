<!-- The playoff bracket. Placeholder. -->
<script lang="ts">
  import {navigator} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
</script>

<Screen id="bracket" title="Playoffs" onback={() => navigator.pop()}>
  <EmptyState title="No bracket yet" text="Seeds are set after week seven." />
</Screen>
