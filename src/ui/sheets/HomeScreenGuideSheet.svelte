<!-- Add to Home Screen. Give HomeScreenGuide a `preview` snippet: your first screen in miniature. -->
<script lang="ts">
  import type {SheetProps} from '../../kit/sheets.svelte.ts';
  import HomeScreenGuide from '../../kit/ui/HomeScreenGuide.svelte';

  let {close}: SheetProps = $props();
</script>

<HomeScreenGuide ondone={close} />
