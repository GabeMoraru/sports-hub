<!-- The Home Screen with the new icon popping in (tap 5), then the app opening from it, full screen with no Safari
     around it (the app's own preview again). -->
<script lang="ts">
  import type {Snippet} from 'svelte';

  let {
    step,
    pressedStep,
    shortName,
    icon,
    page,
  }: {step: number; pressedStep: number; shortName: string; icon: string; page: Snippet} = $props();
</script>

<div class={['home', step >= 5 && 'shown', step === 5 && 'popping']}>
  <div class="grid">
    {#each {length: 11}, index (index)}<i></i>{/each}
    <span class={['newIcon', pressedStep === 5 && 'hit']} data-target="5"><img src={icon} alt="" />{shortName}</span>
  </div>
  <div class="dock">
    {#each {length: 4}, index (index)}<i></i>{/each}
  </div>
</div>
<div class={['opened', step === 6 && 'shown']}>{@render page()}</div>

<style>
  .home {
    position: absolute;
    inset: 0;
    padding: 40px 14px 0;
    background: radial-gradient(120% 80% at 30% 10%, #4a5a9a, #1a2040 60%, #080a14);
    opacity: 0;
    transition: opacity var(--duration-base) var(--ease-out);
  }
  .home.shown {
    opacity: 1;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 18px 12px;
    justify-items: center;
  }
  .grid i,
  .dock i,
  img {
    display: block;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    background: #ffffff1f;
  }
  .newIcon {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    margin-bottom: -11px;
    border-radius: 10px;
    color: #fff;
    font-size: 7px;
  }
  .popping .newIcon {
    animation: iconPop 0.55s var(--ease-spring) 0.35s both;
  }
  @keyframes iconPop {
    from {
      opacity: 0;
      scale: 0.2;
    }
  }
  .dock {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 10px;
    height: 50px;
    display: flex;
    align-items: center;
    justify-content: space-around;
    border-radius: 18px;
    background: #ffffff1a;
  }
  /* the app zooms open out of its icon (last cell of the third row) */
  .opened {
    position: absolute;
    inset: 0;
    overflow: hidden;
    opacity: 0;
    transform: scale(0.17);
    transform-origin: 169px 161px;
    border-radius: 28px;
    transition:
      transform var(--duration-slow) var(--ease-out),
      opacity var(--duration-fast) var(--ease-out);
  }
  .opened.shown {
    opacity: 1;
    transform: none;
  }
  .hit img {
    filter: brightness(0.7);
    transition: filter 0.12s;
  }
  @media (prefers-reduced-motion: reduce) {
    .popping .newIcon {
      animation: none;
    }
    .opened {
      transform: none;
      transition: opacity 0.15s linear;
    }
  }
</style>
