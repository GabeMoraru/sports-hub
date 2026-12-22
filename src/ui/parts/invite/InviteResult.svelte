<!-- What came of an invitation, when the share sheet didn't take it: copied, or the link to copy by hand. -->
<script lang="ts">
  import {INVITE_LINK, type InviteOutcome} from '../../../app/invite.ts';
  import {rise} from '../../../kit/transitions.ts';

  let {outcome}: {outcome: InviteOutcome | null} = $props();
</script>

<div role="status">
  {#if outcome === 'copied'}
    <p in:rise>Message and link copied. Paste it to anyone you’d like to beat.</p>
  {:else if outcome === 'refused'}
    <p in:rise>Couldn’t copy it. This is the link: <span class="link">{INVITE_LINK}</span></p>
  {/if}
</div>

<style>
  p {
    margin-top: 2px;
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .link {
    color: var(--color-text);
    overflow-wrap: anywhere;
    -webkit-user-select: all;
    user-select: all;
  }
</style>
