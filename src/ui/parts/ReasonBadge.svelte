<!-- Why someone likes the pick they shared, in one of five phrases (pickReasons.ts). -->
<script lang="ts">
  import {PICK_REASON_WORDS} from '../../model/pickReasons.ts';
  import type {PickReason} from '../../model/types.ts';

  let {reason}: {reason: PickReason} = $props();
</script>

<span class="reason">{PICK_REASON_WORDS[reason]}</span>

<style>
  .reason {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
</style>
