<!-- My place, posted big, with what it means beside it: one line that answers, then the detail. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import FlapCard from '../FlapCard.svelte';
  import type {FlapFace} from '../flapFaces.ts';
  import {rifflePlaces} from './tableFaces.ts';

  let {face, of, title, children}: {face: FlapFace; of: number; title: string; children: Snippet} = $props();
</script>

<section class="myPlace" aria-label="Your place">
  <div class="post">
    <FlapCard {face} riffle={rifflePlaces} size="final" />
    <span class="of">of {of}</span>
  </div>
  <div class="words">
    <h2>{title}</h2>
    {@render children()}
  </div>
</section>

<style>
  .myPlace {
    display: flex;
    align-items: flex-start;
    gap: var(--space-4);
    padding: var(--space-5) var(--space-1) var(--space-4);
  }
  .post {
    flex: none;
    width: 84px;
    text-align: center;
  }
  .of {
    display: block;
    margin-top: var(--space-1);
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .words {
    min-width: 0;
    display: grid;
    gap: var(--space-1);
  }
  h2 {
    font: var(--font-title);
    font-stretch: var(--width-figure);
    text-wrap: balance;
  }
  .words :global(p) {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
