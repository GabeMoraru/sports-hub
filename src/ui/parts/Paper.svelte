<!-- Canary ticket stock: punched edges and the wave a ticket machine prints under everything. It fills its parent, which
     lays the print on top. `edges`: which sides are punched ('none': a length in the middle of one); `spent`: a lost ticket's gray; `plain`: the
     stock of a ticket that is somebody else's. -->
<script lang="ts">
  let {
    edges = 'both',
    spent = false,
    plain = false,
  }: {edges?: 'both' | 'top' | 'left' | 'none'; spent?: boolean; plain?: boolean} = $props();
  const patternId = $props.id();
</script>

<span class={['paper', edges, spent && 'spent', plain && 'plain']} aria-hidden="true">
  <svg width="100%" height="100%">
    <defs>
      <pattern id={patternId} width="26" height="9" patternUnits="userSpaceOnUse">
        <path d="M0 4.5q6.5-6 13 0t13 0M0 4.5q6.5 6 13 0t13 0" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#{patternId})" />
  </svg>
</span>

<style>
  .paper {
    --hole-top: radial-gradient(circle at 6px 0, transparent 2.8px, black 3.2px) 0 0 / 12px 100%;
    --hole-bottom: radial-gradient(circle at 6px 100%, transparent 2.8px, black 3.2px) 0 0 / 12px 100%;
    --hole-left: radial-gradient(circle at 0 6px, transparent 2.8px, black 3.2px) 0 0 / 100% 12px;
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--color-paper);
    transition: background-color var(--duration-slow) var(--ease-out);
  }
  .top {
    mask: var(--hole-top);
  }
  .left {
    mask: var(--hole-left);
  }
  .both {
    mask: var(--hole-top), var(--hole-bottom);
    mask-composite: intersect;
  }
  .spent {
    background: var(--color-paper-spent);
  }
  path {
    fill: none;
    stroke: var(--color-paper-wave);
    stroke-width: 0.8;
  }
  .plain {
    background: var(--color-paper-plain);
  }
  .plain path {
    stroke: var(--color-paper-plain-wave);
  }
  .spent path {
    stroke: color-mix(in srgb, var(--color-paper-spent) 86%, black);
  }
</style>
