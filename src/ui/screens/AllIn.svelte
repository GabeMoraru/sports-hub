<!-- An accepted All In, on the big board. -->
<script lang="ts">
  import {navigator} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';

  let {betId}: {betId: string} = $props();
</script>

<Screen id="allIn" title="All in" onback={() => navigator.pop()}>{betId}</Screen>
