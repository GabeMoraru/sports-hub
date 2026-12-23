<!-- One place to punch: a printed ring, or a real hole with the lamp behind it. `isPlugged`: it was punched and the chad
     went back in. `isLit`: the lamp behind the hole is on, for a pick that was right. punch.ts moves its parts. -->
<script lang="ts">
  let {
    isPunched,
    isPlugged = false,
    isLit = false,
  }: {isPunched: boolean; isPlugged?: boolean; isLit?: boolean} = $props();
</script>

<span class={['spot', isPunched && 'punched', isPlugged && 'plugged', isLit && 'lit']} aria-hidden="true">
  <i class="hole"><i class="lamp"></i></i>
  <i class="plug"></i>
  <i class="chad"></i>
  <i class="flash"></i>
  <i class="die"></i>
  <i class="beam"></i>
</span>

<style>
  .spot {
    position: relative;
    flex: none;
    width: calc(26 * var(--pt));
    height: calc(26 * var(--pt));
    border: 1.5px dashed var(--color-paper-plain-ink-soft);
    border-radius: 50%;
  }
  .punched,
  .plugged {
    border-color: transparent;
  }
  i {
    position: absolute;
    inset: 0;
    border-radius: 50%;
  }
  .hole,
  .plug,
  .chad,
  .flash,
  .die {
    inset: -1.5px;
    opacity: 0;
    pointer-events: none;
  }
  /* through the card: the board behind it, in the shadow of the paper's edge */
  .hole {
    background: var(--color-seam);
    box-shadow:
      inset 0 3px 3px var(--color-flap),
      inset 0 1px 0 var(--color-paper-plain-wave),
      0 1px 0 var(--color-paper-plain-wave);
  }
  .punched .hole,
  .plugged .plug {
    opacity: 1;
  }
  .lamp {
    inset: 21%;
    background: radial-gradient(circle at 36% 32%, var(--color-line) 0 14%, var(--color-lamp-off) 24%);
  }
  .lamp::after {
    content: '';
    position: absolute;
    /* lit, it nearly fills the hole: the dark rim is what sets it off from the paper */
    inset: -16%;
    border-radius: 50%;
    background: radial-gradient(
      circle,
      var(--color-text) 0 18%,
      var(--color-lamp) 36%,
      color-mix(in srgb, var(--color-lamp) 35%, var(--color-warm)) 72%
    );
    opacity: 0;
    /* a filament: it heats at once and cools slowly */
    transition: opacity 95ms linear;
  }
  .lit .lamp::after {
    opacity: 1;
    transition-duration: 28ms;
  }
  .plug,
  .chad {
    background: var(--color-paper-plain);
    box-shadow:
      inset 0 0 0 1px var(--color-paper-plain-wave),
      inset 0 -2px 2px var(--color-paper-plain-wave);
  }
  .chad {
    background: color-mix(in srgb, var(--color-paper-plain) 55%, white);
    box-shadow:
      inset 0 0 0 1px var(--color-paper-plain-wave),
      0 5px 7px -1px color-mix(in srgb, var(--color-paper-ink) 45%, transparent);
  }
  .flash {
    background: radial-gradient(circle, var(--color-text) 0 18%, var(--color-lamp) 38%, transparent 70%);
  }
  /* thrown up through the hole by shine.ts */
  .beam {
    inset: auto calc(50% - 34px) 50%;
    z-index: 3;
    height: 300px;
    border-radius: 0;
    background: linear-gradient(to top, var(--color-lamp), transparent);
    clip-path: polygon(38% 100%, 62% 100%, 100% 0, 0 0);
    transform-origin: 50% 100%;
    opacity: 0;
    pointer-events: none;
  }
  .die {
    border: 3px solid var(--color-paper-ink);
  }
</style>
