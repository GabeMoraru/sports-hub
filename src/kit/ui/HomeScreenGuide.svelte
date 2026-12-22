<!-- Add to Home Screen, shown not told: a looping miniature iOS 26 Safari that acts out each tap, then the app
     opening from its new icon. Scene k shows the screen before tap k; once the miniature has settled, the touch dot
     travels to the element marked data-target={k}, and only once it is there presses it (the dot's ring and the
     target's highlight, `pressedStep`). The clip's clock runs in app time (kit/pace), so tests can freeze it or run it
     fast. The app's name and icon come from app.config.ts; `preview` draws the app's first screen in miniature
     (about 200×392 px), else a plain one from the theme. -->
<script lang="ts">
  import {onMount, type Snippet} from 'svelte';
  import appConfig from '../../../app.config.ts';
  import {paced} from '../pace.svelte.ts';
  import {pulse} from '../transitions.ts';
  import Glyph from './home-screen-guide/Glyph.svelte';
  import MiniBrowser from './home-screen-guide/MiniBrowser.svelte';
  import MiniHomeScreen from './home-screen-guide/MiniHomeScreen.svelte';
  import MiniShareSheet from './home-screen-guide/MiniShareSheet.svelte';

  let {
    preview,
    why = 'Full screen, like an app, and it opens offline.',
    ondone,
  }: {preview?: Snippet; why?: string; ondone: () => void} = $props();

  const SCENES = [
    {say: 'Tap the menu in the address bar', ms: 2200},
    {say: 'Tap Share', ms: 1900},
    {say: 'Tap View More', ms: 1900},
    {say: 'Tap Add to Home Screen', ms: 2000},
    {say: 'Tap Add', ms: 1900},
    {say: `Open ${appConfig.shortName} from your Home Screen`, ms: 2300},
    {say: 'Full screen, like any app', ms: 2600},
  ];
  /** the scenes that end in a tap (the last one only shows the app open) */
  const TAPS = SCENES.length - 1;
  // a scene's entrance (the sheets' slide, --duration-slow) is over by then; the dot aims once it has finished
  const SETTLE_MS = 450;
  // the press: after the dot's travel (.touch, 0.48 s); it waits for the dot if the aim ran late
  const PRESS_AT_MS = 1100;
  const ICON = './icons/icon-180.png';
  const HOST = location.host;

  let step = $state(0);
  let screen: HTMLElement;
  // the touch dot: where it is and whether it shows. Unseen, it rests low in the middle (`resting`): before the first
  // tap and once the app is open, so it always fades in there and glides to its target, never in from a corner
  let touch = $state({x: 0, y: 0, shown: false});
  let touchElement: HTMLElement;
  /** the scene whose tap is being pressed (its target lights up), -1 between presses */
  let pressedStep = $state(-1);
  /** the current scene's aim, done once the dot has been sent on its way (a slow page can finish it late) */
  let aimed: Promise<void> = Promise.resolve();
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

  /** the center of `element` in `root`'s own (unscaled) coordinates */
  function centerWithin(element: HTMLElement, root: HTMLElement) {
    const a = element.getBoundingClientRect(),
      b = root.getBoundingClientRect(),
      scale = b.width / root.offsetWidth; // the phone shrinks on short screens (.phone --k)
    return {x: (a.left + a.width / 2 - b.left) / scale, y: (a.top + a.height / 2 - b.top) / scale};
  }

  // the clock: the current scene's events are timers; pausing keeps how far into the scene it was
  let playing = $state(true);
  /** the current scene's events (by index) that have run */
  // bookkeeping, never rendered
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const firedEvents = new Set<number>();
  let sceneElapsedMs = 0,
    resumedAt = 0,
    timers: ReturnType<typeof setTimeout>[] = [];
  /** moves the dot to the scene's target once everything in the miniature has landed: measured mid-slide (a slow
      phone, a busy page), the dot would press where the target was, not where it ends up. The dot's own motion is
      not waited on: it is what moves next. */
  const resting = () => ({x: screen.offsetWidth / 2, y: screen.offsetHeight * 0.6, shown: false});
  async function aim(scene: number) {
    // a timer can fire after the guide closed: bind:this has already cleared `screen`
    if (!screen) return;
    const sliding = screen
      .getAnimations({subtree: true})
      .filter(
        (animation) =>
          animation.effect?.getComputedTiming().iterations !== Infinity &&
          !touchElement.contains((animation.effect as KeyframeEffect | null)?.target ?? null),
      );
    await Promise.allSettled(sliding.map((animation) => animation.finished));
    if (step !== scene || !screen?.isConnected) return;
    const target = screen.querySelector<HTMLElement>(`[data-target="${scene}"]`);
    touch = target ? {...centerWithin(target, screen), shown: true} : resting();
  }
  /** presses the scene's target once the dot has arrived on it */
  async function press(scene: number) {
    // after the aim, however late it ran, and once its move has started (a frame later), when the dot has landed
    await aimed;
    await nextFrame();
    await nextFrame();
    if (!touchElement) return; // closed meanwhile
    await Promise.allSettled(touchElement.getAnimations().map((animation) => animation.finished));
    if (step === scene && touch.shown) pressedStep = scene;
  }
  function schedule() {
    resumedAt = performance.now();
    const scene = step;
    const events: [number, () => void][] = [
      [paced(SETTLE_MS), () => (aimed = aim(scene))],
      ...(scene < TAPS ? [[paced(PRESS_AT_MS), () => void press(scene)] as [number, () => void]] : []),
      [paced(SCENES[scene].ms), () => show((scene + 1) % SCENES.length)],
    ];
    // after a pause, every event that hasn't run yet runs, the overdue ones at once: going by the clock alone, a pause
    // just after an event's time but before its timer ran (a busy page) would skip it for good
    timers = events
      .map((event, index) => [event, index] as const)
      .filter(([, index]) => !firedEvents.has(index))
      .map(([[at, run], index]) =>
        setTimeout(
          () => {
            firedEvents.add(index);
            run();
          },
          Math.max(0, at - sceneElapsedMs),
        ),
      );
  }
  function stop() {
    timers.forEach(clearTimeout);
    timers = [];
  }
  function show(scene: number) {
    stop();
    firedEvents.clear();
    pressedStep = -1;
    step = scene;
    sceneElapsedMs = 0;
    schedule();
  }
  function togglePlay() {
    if (playing) {
      stop();
      sceneElapsedMs += performance.now() - resumedAt;
    } else schedule();
    playing = !playing;
  }
  onMount(() => {
    touch = resting(); // before the first frame, so it starts there instead of travelling there
    schedule();
    return stop;
  });
</script>

{#snippet page()}
  {#if preview}
    {@render preview()}
  {:else}
    <div class="defaultPreview">
      <img src={ICON} alt="" /><b>{appConfig.name}</b>
    </div>
  {/if}
{/snippet}

<p class="why">{why}</p>
<ol class="srOnly">
  {#each SCENES.slice(0, TAPS) as scene (scene.say)}<li>{scene.say}</li>{/each}
</ol>
<section class={['clip', !playing && 'paused']} aria-label="How to add {appConfig.name} to your Home Screen">
  <div class="stage">
    <div class="phone" aria-hidden="true">
      <div class="screen" data-step={step} bind:this={screen}>
        <MiniBrowser {step} {pressedStep} host={HOST} {page} />
        <MiniShareSheet
          {step}
          {pressedStep}
          host={HOST}
          name={appConfig.name}
          shortName={appConfig.shortName}
          icon={ICON}
        />
        <MiniHomeScreen {step} {pressedStep} shortName={appConfig.shortName} icon={ICON} {page} />
        <i
          class={['touch', touch.shown && 'shown', pressedStep === step && 'pressing']}
          style:translate="{touch.x}px {touch.y}px"
          bind:this={touchElement}
        >
          {#key step}<b></b>{/key}
        </i>
      </div>
    </div>
  </div>
  <div class="progress" aria-hidden="true">
    {#each SCENES as scene, index (scene.say)}<span class={[index <= step && 'lit']} style:flex-grow={scene.ms}
      ></span>{/each}
  </div>
  <div class="controls">
    <button
      class="playback"
      id="homeScreenGuidePlay"
      aria-label={playing ? 'Pause demonstration' : 'Play demonstration'}
      onclick={togglePlay}
    >
      <span class="playbackLabel" {@attach pulse(playing)}>
        <Glyph name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : 'Play'}
      </span>
    </button>
    <p class="say" {@attach pulse(step)}>{SCENES[step].say}</p>
  </div>
</section>
<button class="button primary done" id="homeScreenGuideDone" onclick={ondone}>Got it</button>

<style>
  .why {
    margin: 0 0 var(--space-3);
    color: var(--color-text-muted);
    font: var(--font-callout);
  }
  .clip {
    overflow: hidden;
    border-radius: var(--radius-medium);
    background: var(--color-background);
    box-shadow: inset 0 0 0 1px var(--color-line);
  }
  .stage {
    padding: 14px 0;
    background:
      radial-gradient(ellipse at 50% 35%, color-mix(in srgb, var(--color-accent) 24%, transparent), transparent 70%),
      var(--color-surface-raised);
  }
  .phone {
    --k: 1;
    width: 212px;
    margin: 0 auto calc(404px * (var(--k) - 1));
    padding: 6px;
    border-radius: 34px;
    background: #000;
    box-shadow:
      0 0 0 1px #3a3a48,
      0 20px 40px -20px #000;
    transform: scale(var(--k));
    transform-origin: top center;
  }
  @media (max-height: 760px) {
    .phone {
      --k: 0.72;
    }
  }
  /* inside the phone: iOS's own dark chrome, in its own system font */
  .screen {
    position: relative;
    height: 392px;
    border-radius: 28px;
    overflow: hidden;
    background: var(--color-background);
    font:
      500 8px/1.2 -apple-system,
      system-ui,
      sans-serif;
    color: #f2f2f7;
    isolation: isolate;
  }
  .screen :global(b) {
    font-weight: 700;
  }
  .defaultPreview {
    height: 100%;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 10px;
    background:
      radial-gradient(70% 45% at 50% 40%, color-mix(in srgb, var(--color-accent) 30%, transparent), transparent),
      var(--color-background);
    font: var(--font-headline);
    color: var(--color-text);
  }
  .defaultPreview img {
    width: 56px;
    border-radius: 22%;
  }
  .touch {
    position: absolute;
    top: -14px;
    left: -14px;
    z-index: 1;
    width: 28px;
    height: 28px;
    pointer-events: none;
    opacity: 0;
    transition:
      translate 0.48s var(--ease-out),
      opacity var(--duration-fast) var(--ease-out);
  }
  .touch.shown {
    opacity: 1;
  }
  .touch b {
    position: relative;
    display: block;
    height: 100%;
    border-radius: 50%;
    background: #ffffffb0;
    box-shadow:
      0 0 0 1px #0003,
      0 4px 12px #0007;
  }
  .pressing b {
    animation: press 0.4s var(--ease-out);
  }
  .touch b::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 2px solid #fff;
    border-radius: 50%;
    opacity: 0;
  }
  .pressing b::after {
    animation: ring 0.5s var(--ease-out) 0.1s;
  }
  @keyframes press {
    40% {
      scale: 0.7;
      background: #fff;
    }
  }
  @keyframes ring {
    from {
      opacity: 0.8;
      scale: 0.6;
    }
    to {
      opacity: 0;
      scale: 2;
    }
  }
  .paused :is(.touch b, .touch b::after),
  .paused :global(.newIcon) {
    animation-play-state: paused;
  }
  /* one segment per scene, sized by its time; lit up to the current one */
  .progress {
    display: flex;
    gap: 2px;
    height: 3px;
  }
  .progress span {
    flex-basis: 0;
    background: var(--color-line);
    transition: background-color var(--duration-base) var(--ease-out);
  }
  .progress .lit {
    background: var(--color-accent);
  }
  .controls {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap-min);
    padding-right: var(--space-3);
  }
  .playback {
    appearance: none;
    border: 0;
    background: none;
    min-height: var(--tap-min);
    padding: 0 var(--space-3);
    color: var(--color-accent);
    font: var(--font-headline);
  }
  .playbackLabel {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  /* room for two lines, so a long caption (a 12-letter name) never moves the clip when it wraps */
  .say {
    flex: 1;
    min-height: 2lh;
    margin: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    text-align: right;
    text-wrap: balance;
    font: var(--font-headline);
  }
  .done {
    width: 100%;
    margin-top: var(--space-4);
  }
  @media (prefers-reduced-motion: reduce) {
    .touch {
      transition: opacity 0.15s linear;
    }
    .touch b,
    .touch b::after {
      animation: none;
    }
  }
</style>
