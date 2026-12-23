<!-- A member's daily card on their page: the run they are on, their best, and the weeks they had the best eye. Nothing for
     someone who has never had a pick decided. -->
<script lang="ts">
  import {hub, showCardTable} from '../../../app/hub.svelte.ts';
  import SectionHeading from '../SectionHeading.svelte';
  import RunLamps from './RunLamps.svelte';

  let {memberId}: {memberId: string} = $props();
  $effect(showCardTable);
  const MOST_LAMPS = 10;
  const row = $derived(hub.cardTable?.rows.find((one) => one.memberId === memberId));
  const bestEyes = $derived(
    Object.values(hub.history[memberId]?.seasons ?? {})
      .flatMap(({weeks}) => Object.values(weeks))
      .filter(({card}) => card?.isBestEye).length,
  );
</script>

{#if row}
  <SectionHeading title="Daily card" />
  <dl>
    <div>
      <dt>Right in a row</dt>
      <dd><RunLamps run={row.run} most={MOST_LAMPS} />{row.run}</dd>
    </div>
    <div>
      <dt>Best run</dt>
      <dd>{row.bestRun}</dd>
    </div>
    {#if bestEyes}
      <div>
        <dt>Best eye of the week</dt>
        <dd>{bestEyes === 1 ? 'Once' : `${bestEyes} times`}</dd>
      </div>
    {/if}
  </dl>
{/if}

<style>
  dl {
    margin: 0;
  }
  div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 48px;
    padding-top: 1px;
    box-shadow: var(--shadow-groove);
  }
  dt {
    color: var(--color-text-muted);
  }
  dd {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
  }
</style>
