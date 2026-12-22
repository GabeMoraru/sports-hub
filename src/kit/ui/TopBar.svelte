<!-- A screen's bar under the status bar: back button, a title, actions. Its scroll edge, iOS style: while the content
     beneath is scrolled, the bar frosts (a blur that fades out at its foot) so nothing reads through the status bar.
     `scrolled` (0-1) comes from the screen's scroll (kit/ui/Screen.svelte); `title` shows once the large title has
     scrolled under the bar (titleShown). `leading` replaces the back button and the centered title (a tab's own title). -->
<script lang="ts">
  import type {Snippet} from 'svelte';

  let {
    title = '',
    titleShown = true,
    onback,
    backLabel = 'Back',
    leading,
    actions,
  }: {
    title?: string;
    titleShown?: boolean;
    onback?: () => void;
    backLabel?: string;
    leading?: Snippet;
    actions?: Snippet;
  } = $props();
</script>

<header class="topBar">
  <div class="frost" aria-hidden="true"></div>
  <div class="row">
    <div class="leading">
      {#if onback}
        <button class="barButton back" id="back" aria-label={backLabel} onclick={onback}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
      {:else}
        {@render leading?.()}
      {/if}
    </div>
    <!-- the screen's heading is its large title or VoiceOver's screen label; this is its visual echo -->
    <span class={['title', titleShown && (onback || !leading) && 'shown']} aria-hidden="true">
      {leading && !onback ? '' : title}
    </span>
    <div class="trailing">{@render actions?.()}</div>
  </div>
</header>

<style>
  .topBar {
    /* what stands in the bar can ask how wide it is */
    container: bar / inline-size;
    position: absolute;
    inset: 0 0 auto;
    z-index: 10;
    padding-top: var(--top-clear);
    pointer-events: none;
  }
  /* the frost: fades in with --scrolled (set on the screen), and fades out toward its foot so there is no hard edge */
  .frost {
    position: absolute;
    inset: 0 0 -18px;
    opacity: var(--scrolled, 0);
    background: linear-gradient(
      color-mix(in srgb, var(--color-background) 88%, transparent),
      color-mix(in srgb, var(--color-background) 55%, transparent) 70%,
      transparent
    );
    -webkit-backdrop-filter: blur(14px) saturate(1.3);
    backdrop-filter: blur(14px) saturate(1.3);
    mask-image: linear-gradient(black 60%, transparent);
  }
  .row {
    position: relative;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--space-2);
    height: 52px;
    padding: 0 calc(var(--space-3) + var(--safe-right)) 0 calc(var(--space-3) + var(--safe-left));
  }
  .leading,
  .trailing {
    display: flex;
    gap: var(--space-2);
    pointer-events: auto;
  }
  .trailing {
    justify-content: flex-end;
  }
  .title {
    justify-self: center;
    font: var(--font-headline);
    max-width: 52cqi;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    opacity: 0;
    transform: translateY(6px);
    transition:
      opacity var(--duration-fast) var(--ease-out),
      transform var(--duration-fast) var(--ease-out);
  }
  .title.shown {
    opacity: 1;
    transform: none;
  }
  .back svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
