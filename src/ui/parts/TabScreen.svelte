<!-- A tab's screen: its title at the left of the bar, my bankroll in lamps at the right, the offline line under both, and
     room for the foot. Everything a tab shows goes in `children`; `actions` stand beside the bankroll. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import type {Tab} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import Bankroll from './Bankroll.svelte';
  import OfflineLine from './OfflineLine.svelte';

  let {
    tab,
    title,
    actions: extraActions,
    children,
  }: {tab: Tab; title: string; actions?: Snippet; children: Snippet} = $props();
</script>

<Screen id={tab} {title}>
  {#snippet leading()}<h1 class={['title', tab === 'home' && 'logotype']}>{title}</h1>{/snippet}
  {#snippet actions()}
    <Bankroll />
    {@render extraActions?.()}
  {/snippet}
  <OfflineLine />
  {@render children()}
</Screen>

<style>
  .title {
    padding-left: var(--space-1);
    font: var(--font-title);
    letter-spacing: -0.01em;
    white-space: nowrap;
  }
  .logotype {
    font: var(--font-logotype);
    font-stretch: var(--width-wide);
    letter-spacing: -0.02em;
  }
</style>
