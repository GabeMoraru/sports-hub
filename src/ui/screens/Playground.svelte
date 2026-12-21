<!-- An immersive screen: the 3D scene fills the phone, under the status bar; one floating back button. -->
<script lang="ts">
  import {navigator} from '../../app/navigation.ts';
  import Stage from '../../kit/stage/Stage.svelte';
  import Screen from '../../kit/ui/Screen.svelte';

  const back = () => navigator.pop();
</script>

<Screen id="playground" title="Playground" immersive onback={back}>
  <div class="full">
    <Stage scene={() => import('../scenes/orb.ts')} label="A glass orb that spins when dragged" maxPixelRatio={2}>
      {#snippet fallback()}<div class="stageFallback"></div>{/snippet}
    </Stage>
  </div>
  <button class="barButton floatingBack" id="back" aria-label="Back" onclick={back}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
  </button>
  <p class="caption">Drag to spin. Flick to let it go.</p>
</Screen>

<style>
  .full {
    position: absolute;
    inset: 0;
    view-transition-name: orb-stage;
    background: radial-gradient(
      70% 50% at 50% 45%,
      color-mix(in srgb, var(--color-accent) 18%, transparent),
      transparent
    );
  }
  .stageFallback {
    height: 100%;
    background: radial-gradient(circle at 50% 45%, var(--color-accent), transparent 45%);
  }
  .floatingBack {
    position: absolute;
    top: var(--top-clear);
    left: calc(var(--space-3) + var(--safe-left));
    z-index: 11;
  }
  .caption {
    position: absolute;
    inset: auto 0 calc(var(--bottom-clear) + var(--space-4));
    margin: 0;
    text-align: center;
    font: var(--font-callout);
    color: var(--color-text-muted);
    pointer-events: none;
  }
</style>
