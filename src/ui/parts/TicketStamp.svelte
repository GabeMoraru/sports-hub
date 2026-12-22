<!-- The rubber stamp on a ticket, in ink with dry spots and rough edges. Centered on the money half: ink may cross a figure,
     never the pick. `isSmall`: on the bet slip's short ticket it sits at the right, clear of the stake. -->
<script lang="ts">
  import type {Attachment} from 'svelte/attachments';

  let {
    words,
    isWon,
    isSmall,
    press,
  }: {
    words: string;
    isWon: boolean;
    isSmall: boolean;
    /** plays its landing by adding `pressing` */ press: Attachment<HTMLElement>;
  } = $props();

  const inkId = $props.id();
</script>

<svg class="inkFilter" width="0" height="0" aria-hidden="true">
  <!-- dry spots and rough edges, as a rubber stamp leaves -->
  <filter id={inkId} x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="4" result="grain" />
    <feColorMatrix in="grain" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -4 3.3" result="dry" />
    <feDisplacementMap in="SourceGraphic" in2="grain" scale="2.2" result="rough" />
    <feComposite in="rough" in2="dry" operator="in" />
  </filter>
</svg>
<span class={['stamp', isWon && 'won', isSmall && 'small']} style:filter="url(#{inkId})" {@attach press}>{words}</span>

<style>
  .inkFilter {
    position: absolute;
  }
  .stamp {
    position: absolute;
    left: 50%;
    bottom: calc(var(--money-height) / 2);
    padding: 5px 13px 4px;
    border: 5px solid;
    border-radius: var(--radius-small);
    translate: -50% 50%;
    rotate: -9deg;
    font: var(--font-stamp);
    font-size: 2.2em;
    font-stretch: var(--width-condensed);
    white-space: nowrap;
    color: var(--color-stamp);
  }
  .won {
    font: var(--font-stamp);
    font-size: min(2.875em, 13.5cqi);
    font-stretch: var(--width-condensed);
  }
  @container tight (max-height: 38em) {
    .small {
      left: auto;
      right: 14px;
      top: calc(8px + 46 * var(--pt));
      bottom: auto;
      padding: 3px 9px 2px;
      border-width: 3px;
      translate: none;
      font-size: 1.1em;
    }
  }
  /* the animation runs once, when the ending happens: the class is added by press() */
  .stamp:global(.pressing) {
    animation: press 210ms var(--ease-flap) both;
  }
  @keyframes press {
    from {
      opacity: 0;
      scale: 2.1;
      rotate: -15deg;
    }
    62% {
      opacity: 1;
      scale: 0.95;
      rotate: -9deg;
    }
  }
</style>
