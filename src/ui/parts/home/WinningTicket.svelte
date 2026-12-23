<!-- A longshot that came in, as the ticket it was: plain stock (canary is only ever mine), its corner torn off because it
     has been paid. The corner comes off as the ticket is first seen, once. No chips on it: nobody else's are said. -->
<script lang="ts" module>
  /** tickets whose corner has been seen to come off, while the app is open */
  const tornIds: string[] = [];
</script>

<script lang="ts">
  import {animate, EASE} from '../../../kit/motion.ts';
  import Paper from '../Paper.svelte';

  let {id, pick, price, legs}: {id: string; pick: string; price: string; /** '' for a single */ legs: string} =
    $props();

  function tearOnSight(scrap: HTMLElement) {
    if (tornIds.includes(id)) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        tornIds.push(id);
        animate(
          scrap,
          [
            {opacity: 1, transform: 'none', easing: EASE.in},
            {opacity: 1, transform: 'translate(3px, -2px) rotate(7deg)', offset: 0.35, easing: EASE.in},
            {opacity: 1, transform: 'translate(12px, 34px) rotate(38deg)', offset: 0.8},
            {opacity: 0, transform: 'translate(15px, 52px) rotate(52deg)'},
          ],
          {duration: 760, delay: 260, fill: 'backwards'},
        );
      },
      {threshold: 0.9},
    );
    observer.observe(scrap.parentElement!);
    return () => observer.disconnect();
  }
</script>

{#snippet printed()}
  <Paper plain />
  <span class="pick">{pick}</span>
  <span class="price">{price}</span>
  {#if legs}<span class="legs">{legs}</span>{/if}
{/snippet}

<span class="winningTicket" style:--letters={(pick + price).length}>
  <span class="whole">{@render printed()}</span>
  <span class="scrap" aria-hidden="true" {@attach tearOnSight}><Paper plain /></span>
</span>

<style>
  .winningTicket {
    /* what is printed is as large as the ticket is wide */
    container-type: inline-size;
    position: relative;
    display: block;
    color: var(--color-paper-ink);
    filter: drop-shadow(0 4px 7px rgb(0 0 0 / 0.35));
  }
  .whole {
    position: relative;
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    gap: 3px var(--space-3);
    padding: 15px 34px 14px var(--space-4);
    /* paid: the corner is gone */
    clip-path: polygon(0 0, 88% 0, 89% 12%, 91.5% 15%, 93% 27%, 96% 30%, 97% 41%, 100% 45%, 100% 100%, 0 100%);
  }
  .scrap {
    position: absolute;
    inset: 0;
    clip-path: polygon(88% 0, 100% 0, 100% 45%, 97% 41%, 96% 30%, 93% 27%, 91.5% 15%, 89% 12%);
    transform-origin: 100% 0;
    opacity: 0;
  }
  .pick,
  .price {
    position: relative;
    font: var(--font-ticket-pick);
    font-size: clamp(1.1em, 165cqi / var(--letters), 1.75em);
    font-stretch: var(--width-poster);
    letter-spacing: -0.015em;
  }
  .pick {
    min-width: 0;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  .price {
    white-space: nowrap;
  }
  .legs {
    position: relative;
    grid-column: 1 / -1;
    font: var(--font-caption);
    color: var(--color-paper-plain-ink-soft);
    text-wrap: pretty;
  }
</style>
