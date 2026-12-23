<!-- The way in, over everything until there is a member with nowhere else to be (app/firstRun.svelte.ts says which step).
     It starts as the launch screen left it, the icon's flap alone in the middle; then the flap moves up to be the mark
     and the big board posts what this is. The same board takes the new member's name. Then one practice ticket. All of
     that is parts/welcome/WelcomeSteps.svelte, fetched as this comes up: until it is here, this is still the launch
     screen. -->
<script lang="ts">
  import {finishFirstRun, welcomeStep} from '../../app/firstRun.svelte.ts';
  import {hub, loadAgain} from '../../app/hub.svelte.ts';
  import appConfig from '../../../app.config.ts';
  import {DURATION, REDUCED_FADE_MS, reducedMotion} from '../../kit/motion.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import {rise} from '../../kit/transitions.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {later, loadWelcomeSteps} from '../laterScreens.svelte.ts';
  import BrandFlap from '../parts/welcome/BrandFlap.svelte';

  /** how long a wait goes without a word */
  const SLOW_AFTER_MS = 5000;

  void loadWelcomeSteps();
  const steps = $derived(later.welcomeSteps);
  const stepToShow = () => (steps ? welcomeStep() : 'waiting');
  // leaving (the step is null while this fades away): it keeps showing what it showed
  let step = $state(stepToShow() ?? 'waiting');
  $effect.pre(() => {
    const next = stepToShow();
    if (next) step = next;
  });

  let isPracticeOver = $state(false);
  let isSlow = $state(false);
  $effect(() => {
    isSlow = false;
    return step === 'waiting' ? afterPaced(SLOW_AFTER_MS, () => (isSlow = true)) : undefined;
  });

  // ---- the mark: one element, in the middle as on the launch screen, then moved to its place in the bar
  let mark = $state<HTMLElement>();
  let markPlace = $state<HTMLElement>();
  let markInBar = $state('none');
  function placeMark() {
    if (!mark || !markPlace) return;
    const parent = mark.offsetParent!.getBoundingClientRect();
    const place = markPlace.getBoundingClientRect();
    const size = mark.offsetWidth;
    const x = place.left - parent.left + place.width / 2 - (mark.offsetLeft + size / 2);
    const y = place.top - parent.top + place.height / 2 - (mark.offsetTop + size / 2);
    markInBar = `translate(${x}px, ${y}px) scale(${place.width / size})`;
  }
  $effect(() => {
    void step;
    placeMark();
  });

  const clear = (_: Element) => ({
    duration: reducedMotion.matches ? REDUCED_FADE_MS : DURATION.base,
    css: (t: number) => `opacity: ${t}`,
  });
  const fadeQuickly = (_: Element) => ({duration: REDUCED_FADE_MS, css: (t: number) => `opacity: ${t}`});
</script>

<svelte:window onresize={placeMark} />

{#snippet leading()}
  <span class="brand">
    <span class="markPlace" bind:this={markPlace}></span>
    <span class={['logotype', step !== 'waiting' && 'shown']}>{appConfig.name}</span>
  </span>
{/snippet}
{#snippet actions()}
  {#if step === 'practice' && !isPracticeOver}
    <button class="button skip" id="skipPractice" in:rise out:fadeQuickly onclick={finishFirstRun}>Skip</button>
  {/if}
{/snippet}

<div class="welcome" data-step={step} out:clear|global>
  <Screen id="welcome" title={appConfig.name} {leading} {actions}>
    <div class="page">
      {#if step === 'waiting'}
        <div class="wait" role="status">
          {#if hub.isOffline}
            <p in:rise>No connection. This opens by itself once you’re back online.</p>
            {#if hub.hasLoadFailed}
              <button class="button" id="loadAgain" in:rise onclick={loadAgain}>Try again</button>
            {/if}
          {:else if isSlow}
            <p in:rise>Still connecting…</p>
          {/if}
        </div>
      {/if}
      {#if steps}<steps.default {step} bind:isPracticeOver />{/if}
    </div>
  </Screen>
  <span class="mark" aria-hidden="true" style:transform={step === 'waiting' ? 'none' : markInBar} bind:this={mark}>
    <BrandFlap />
  </span>
</div>

<style>
  .welcome {
    position: absolute;
    inset: 0;
    z-index: 30;
    height: var(--screen);
    overflow: clip;
    background: var(--color-background);
  }
  .page {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    min-height: 100%;
    padding-top: var(--space-2);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    /* the bar's own edge is 4 px outside the page's */
    margin-left: var(--space-1);
  }
  .markPlace {
    width: 32px;
    height: 32px;
  }
  .logotype {
    font: var(--font-logotype);
    font-size: min(1.375em, 7.6vw);
    font-stretch: var(--width-wide);
    white-space: nowrap;
    opacity: 0;
    transition: opacity var(--duration-base) var(--ease-out) 260ms;
  }
  .shown {
    opacity: 1;
  }
  /* 34vw in the middle of the screen: exactly where brand/splash.html draws it */
  .mark {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 20;
    width: min(34vw, calc(var(--app-column-width) * 0.34));
    margin: calc(min(34vw, var(--app-column-width) * 0.34) / -2);
    pointer-events: none;
    transition: transform var(--duration-slow) var(--ease-screen);
  }
  .wait {
    position: absolute;
    inset: auto 0 14%;
    text-align: center;
    color: var(--color-text-muted);
  }
  .skip {
    flex: none;
    min-height: var(--tap-min);
    background: none;
    pointer-events: auto;
  }
  @media (prefers-reduced-motion: reduce) {
    .mark {
      transition: none;
    }
  }
</style>
