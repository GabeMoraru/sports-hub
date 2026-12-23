<!-- Home, for someone out of the bracket: what there is still to win, and where I stand for it. `out`: how the bracket
     ended for me, in a few words. -->
<script lang="ts">
  import type {MyPlace} from '../../../app/homeWeek.ts';
  import {navigator} from '../../../app/navigation.ts';
  import PlaceLine from '../home/PlaceLine.svelte';
  import SectionHeading from '../SectionHeading.svelte';
  import {PLATE_RULE} from './plateWords.ts';

  let {mine, out, isPosting}: {mine: MyPlace; out: string; isPosting: boolean} = $props();
</script>

<section>
  <SectionHeading title="You play for the Plate">
    {#snippet aside()}
      <button class="headingLink" id="seeBracket" onclick={() => navigator.push({screen: 'bracket'})}>
        See the bracket
      </button>
    {/snippet}
  </SectionHeading>
  <p>{out ? `${out}. ` : ''}{PLATE_RULE}</p>
  <PlaceLine id="seePlate" {mine} {isPosting} onopen={() => navigator.push({screen: 'plate'})} />
</section>

<style>
  p {
    margin-top: calc(var(--space-2) * -1);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
