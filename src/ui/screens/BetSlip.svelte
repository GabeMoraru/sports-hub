<!-- The bet slip, on the counter. -->
<script lang="ts">
  import {navigator} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
</script>

<Screen id="slip" title="Bet slip" onback={() => navigator.pop()}>Bet slip</Screen>
