<!-- A tab's screen: its title at the left of the bar, my bankroll in lamps at the right, the offline line under both, and
     room for the foot. A swipe in empty space slides to the tab beside it. Everything a tab shows goes in `children`; `actions` stand beside the bankroll. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import {swipeToTabBeside, type Tab} from '../../app/navigation.ts';
  import {notifications} from '../../app/notifications.svelte.ts';
  import {fold} from '../../kit/transitions.ts';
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

<Screen id={tab} {title} onswipeleft={swipeToTabBeside(tab, 'right')} onswiperight={swipeToTabBeside(tab, 'left')}>
  {#snippet leading()}<h1 class={['title', tab === 'home' && 'logotype']}>{title}</h1>{/snippet}
  {#snippet actions()}
    <Bankroll />
    {@render extraActions?.()}
  {/snippet}
  <OfflineLine />
  {#if notifications.note?.tab === tab}
    <p class="note" role="status" transition:fold>{notifications.note.text}</p>
  {/if}
  {@render children()}
</Screen>

<style>
  .title {
    padding-left: var(--space-1);
    font: var(--font-title);
    letter-spacing: -0.01em;
    white-space: nowrap;
  }
  /* what a tapped notification was about is over */
  .note {
    padding: var(--space-1) var(--space-1) var(--space-3);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .logotype {
    font: var(--font-logotype);
    font-stretch: var(--width-wide);
    letter-spacing: -0.02em;
  }
</style>
