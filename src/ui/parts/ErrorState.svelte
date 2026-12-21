<!-- Something this screen needs did not come: what, in plain words, and a way to try again when there is one. For a
     whole empty area; beside a control use the .problem class (src/styles/components.css). -->
<script lang="ts">
  import EmptyState from './EmptyState.svelte';

  let {title = 'This didn’t load', text, onretry}: {title?: string; text: string; onretry?: () => void} = $props();
</script>

{#snippet retry()}<button class="button" onclick={onretry}>Try again</button>{/snippet}

<div role="alert"><EmptyState {title} {text} action={onretry && retry} /></div>
