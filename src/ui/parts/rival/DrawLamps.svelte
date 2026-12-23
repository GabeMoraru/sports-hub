<!-- The strip of lamps under the draw: two runs that close in from both ends as long as the names run, stop short of each other
     while the name is held back, and meet with two flashes as it locks. -->
<script lang="ts">
  import {DRAW_RUN_MS} from './rivalMoments.ts';

  let {isRunning, haveMet}: {isRunning: boolean; haveMet: boolean} = $props();
</script>

<div class={['lamps', isRunning && 'running', haveMet && 'met']} style:--run="{DRAW_RUN_MS}ms" aria-hidden="true">
  <i></i><i></i>
</div>

<style>
  .lamps {
    display: grid;
    grid-template-columns: 1fr 1fr;
    height: 12px;
    margin-bottom: var(--space-2);
    padding: 3px 6px;
    border-radius: var(--radius-flap);
    background:
      radial-gradient(circle, var(--color-lamp-off) 2px, transparent 2.5px) 6px 3px / 8px 6px content-box round,
      var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  i {
    --gone: inset(0 100% 0 0);
    background: radial-gradient(circle, var(--color-lamp) 2px, transparent 2.5px) 0 0 / 8px 6px round;
    clip-path: var(--gone);
  }
  i + i {
    --gone: inset(0 0 0 100%);
  }
  .running i {
    clip-path: inset(0 14% 0 0);
    transition: clip-path var(--run) ease-out;
  }
  .running i + i {
    clip-path: inset(0 0 0 14%);
  }
  .met i {
    clip-path: inset(0);
    animation: meet 460ms linear;
  }
  @keyframes meet {
    25%,
    75% {
      opacity: 0.1;
    }
    50% {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .running i {
      transition: none;
    }
    .met i {
      animation: none;
    }
  }
</style>
