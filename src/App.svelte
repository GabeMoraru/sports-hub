<!-- The app shell: the screen on top of the navigator's stack, and the open sheets. -->
<script lang="ts">
  import {navigator} from './app/navigation.ts';
  import SheetHost from './kit/ui/SheetHost.svelte';
  import Home from './ui/screens/Home.svelte';
  import Playground from './ui/screens/Playground.svelte';

  const route = $derived(navigator.current);
</script>

{#if route.screen === 'home'}
  <Home />
{:else if route.screen === 'playground'}
  <Playground />
{/if}

<SheetHost />
