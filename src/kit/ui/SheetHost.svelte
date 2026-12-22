<!-- Renders the open sheets of kit/sheets.svelte.ts, the newest on top. A sheet given as a loader shows once its code
     has loaded (a failed load says so in the sheet). Mounted once, in App.svelte. -->
<script lang="ts">
  import {removeSheet, sheets, type OpenSheet} from '../sheets.svelte.ts';
  import {reloadForNewBuildHasStarted} from '../update.ts';
  import Sheet from './Sheet.svelte';

  // bookkeeping of loads started, never rendered
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const loading = new Set<number>();
  function loadComponent(entry: OpenSheet) {
    if (!entry.load || loading.has(entry.id)) return;
    loading.add(entry.id);
    entry
      .load()
      .then((loaded) => (entry.component = loaded.default))
      .catch((error: unknown) => {
        // a deploy removed this build's chunk: kit/update.ts is already reloading onto the new one
        if (reloadForNewBuildHasStarted()) return removeSheet(entry.id);
        console.error('A sheet failed to load', error);
        entry.loadFailure = navigator.onLine
          ? 'This didn’t open. Close it and try again.'
          : 'This needs a connection the first time it opens.';
      });
  }
  $effect(() => {
    for (const entry of sheets.open) if (!entry.component) loadComponent(entry);
  });
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') sheets.open.at(-1)?.close();
  }}
/>

{#each sheets.open as entry, depth (entry.id)}
  {#if entry.component || entry.loadFailure}
    <Sheet
      title={entry.title}
      {depth}
      onclosed={() => removeSheet(entry.id)}
      registerClose={(close) => (entry.close = close)}
    >
      {#if entry.component}
        <entry.component {...entry.props} close={() => entry.close()} />
      {:else}
        <p class="loadFailure" role="alert">{entry.loadFailure}</p>
      {/if}
    </Sheet>
  {/if}
{/each}

<style>
  .loadFailure {
    margin: 0 0 var(--space-4);
    color: var(--color-text-muted);
  }
</style>
