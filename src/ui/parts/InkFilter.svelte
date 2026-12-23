<!-- What makes a rubber stamp's ink: dry spots and rough edges. Its owner prints with `filter: url(#id)`. -->
<script lang="ts">
  let {id}: {id: string} = $props();
</script>

<svg width="0" height="0" aria-hidden="true">
  <filter {id} x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="4" result="grain" />
    <feColorMatrix in="grain" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -4 3.3" result="dry" />
    <feDisplacementMap in="SourceGraphic" in2="grain" scale="2.2" result="rough" />
    <feComposite in="rough" in2="dry" operator="in" />
  </filter>
</svg>

<style>
  svg {
    position: absolute;
  }
</style>
