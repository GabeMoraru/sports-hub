<!-- Where a leg stands against its number, by the score so far: a groove, a notch at the number, and a marker that slides
     as the score changes. The words beside it say the same. -->
<script lang="ts">
  import type {Tone} from './progressWords.ts';

  let {at, mark, tone}: {at: number; mark: number; tone: Tone} = $props();
</script>

<span class={['gauge', tone]} aria-hidden="true">
  <i class="notch" style:left="{mark}%"></i>
  <i class="marker" style:--at={at}></i>
</span>

<style>
  .gauge {
    position: relative;
    display: block;
    height: 14px;
    container-type: inline-size;
    background: linear-gradient(var(--color-flap), var(--color-flap)) 0 50% / 100% 6px no-repeat;
    --tone: var(--color-text);
  }
  .good {
    --tone: var(--color-success);
  }
  .bad {
    --tone: var(--color-warm);
  }
  .notch {
    position: absolute;
    inset-block: 0;
    width: 2px;
    translate: -50% 0;
    background: var(--color-text-muted);
  }
  .marker {
    position: absolute;
    top: 1px;
    left: -6px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--tone);
    box-shadow: 0 0 0 3px var(--color-surface);
    transform: translateX(calc(var(--at) * 1cqw));
    transition:
      transform var(--duration-slow) var(--ease-out),
      background-color var(--duration-base) var(--ease-out);
  }
  @media (prefers-reduced-motion: reduce) {
    .marker {
      transition: none;
    }
  }
</style>
