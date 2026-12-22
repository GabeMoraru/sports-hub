<!-- In place of what a finished week I have not seen the results of has changed: my place, my record, the bracket. -->
<script lang="ts">
  import {unseenResults} from '../../app/unseenResults.svelte.ts';
  import EmptyState from './EmptyState.svelte';
  import ResultsLink from './ResultsLink.svelte';

  let {what}: {/** "The season table", "The bracket" */ what: string} = $props();
</script>

<EmptyState title="Your results come first" text="{what} shows once you’ve seen them.">
  {#snippet action()}<ResultsLink count={unseenResults().length} />{/snippet}
</EmptyState>
