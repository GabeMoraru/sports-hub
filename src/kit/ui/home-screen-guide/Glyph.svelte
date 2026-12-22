<script lang="ts">
  import {GLYPH, type GlyphName} from './glyphs.ts';

  let {name}: {name: GlyphName} = $props();
</script>

<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d={GLYPH[name]} /></svg>

<style>
  .glyph {
    width: 12px;
    height: 12px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
