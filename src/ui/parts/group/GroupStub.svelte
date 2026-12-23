<!-- The last line of a group parlay once it is locked: the machine's number and the stamp, beside each other. -->
<script lang="ts">
  let {id, picks, isMine, stamp}: {id: string; picks: number; isMine: boolean; stamp: 'awaited' | 'pressed' | 'there'} =
    $props();
  const inkId = $props.id();
  const serial = $derived('No. ' + id.replace(/\W/g, '').slice(-6).toUpperCase());
</script>

<svg class="inkFilter" width="0" height="0" aria-hidden="true">
  <filter id={inkId} x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="4" result="grain" />
    <feColorMatrix in="grain" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -4 3.3" result="dry" />
    <feDisplacementMap in="SourceGraphic" in2="grain" scale="2" result="rough" />
    <feComposite in="rough" in2="dry" operator="in" />
  </filter>
</svg>
<span class="stub">
  <span class="serial"><span>SPORTS HUB</span><span>{serial}</span><span>{picks}-leg parlay</span></span>
  <span class={['stamp', stamp]} style:filter="url(#{inkId})">{isMine ? 'Placed' : 'Locked'}</span>
</span>

<style>
  .inkFilter {
    position: absolute;
  }
  .stub {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: calc(58 * var(--pt));
  }
  .serial {
    display: grid;
    gap: 5px;
    font: var(--font-serial);
    color: var(--ink-soft);
  }
  .stamp {
    padding: 4px 11px 3px;
    border: 4px solid;
    border-radius: var(--radius-small);
    rotate: -6deg;
    font: var(--font-stamp);
    font-size: 1.75em;
    font-stretch: var(--width-condensed);
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--color-stamp);
  }
  .awaited {
    visibility: hidden;
  }
  .pressed {
    animation: press 210ms var(--ease-flap) both;
  }
  @keyframes press {
    from {
      opacity: 0;
      scale: 2.1;
      rotate: -13deg;
    }
    62% {
      opacity: 1;
      scale: 0.95;
      rotate: -6deg;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pressed {
      animation: none;
    }
  }
</style>
