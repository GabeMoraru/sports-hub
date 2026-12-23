<!-- Why someone likes the pick they shared, in one of five phrases (pickReasons.ts). -->
<script lang="ts">
  import {PICK_REASON_WORDS} from '../../model/pickReasons.ts';
  import type {PickReason} from '../../model/types.ts';

  let {reason}: {reason: PickReason} = $props();
</script>

<span class="reason">{PICK_REASON_WORDS[reason]}</span>

<style>
  .reason {
    display: inline-block;
    justify-self: start;
    width: fit-content;
    padding: 2px 7px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    font: var(--font-caption);
    white-space: nowrap;
    color: var(--color-text);
  }
</style>
