<!-- A canvas that runs a scene (kit/stage/scene.ts): 2D canvas or three.js. It sizes the canvas to its box at a capped
     pixel ratio, runs frames only while the scene asks for them, the page is visible and the stage is on screen, and
     disposes the scene with the component. It also holds still under an open sheet, and draws at fewer pixels when frames run slow. Reduced motion: no continuous loop (frames on invalidate only). A scene
     that fails to start (no WebGL) shows `fallback`. Give the stage its size with CSS on a wrapper. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import {reducedMotion} from '../motion.ts';
  import {sheets} from '../sheets.svelte.ts';
  import type {Scene, SceneContext, SceneModule, ScenePointer} from './scene.ts';

  let {
    scene,
    label,
    maxPixelRatio = 2,
    fallback,
  }: {
    /** the scene's module, lazily: () => import('../scenes/Orb.ts') */
    scene: () => Promise<SceneModule>;
    /** what the scene shows, for VoiceOver (the canvas is an image to it) */
    label: string;
    /** 3x screens drawn at 2x look the same in motion and cost half the GPU fill */
    maxPixelRatio?: number;
    fallback?: Snippet;
  } = $props();

  /** frames per look at the frame time; slower than this on average and the stage draws at fewer pixels */
  const FRAMES_PER_RESOLUTION_CHECK = 30,
    SLOW_FRAME_MILLISECONDS = 24,
    MIN_RENDER_SCALE = 0.4;
  let failed = $state(false);
  /** set by run(): asks for a frame after something that paused the stage ends */
  let wake = () => {};
  // a sheet over the screen dims it: the scene holds its last frame (like iOS) and costs nothing until it closes
  const coveredBySheet = $derived(sheets.open.length > 0);
  $effect(() => {
    if (!coveredBySheet) wake();
  });

  function run(canvas: HTMLCanvasElement) {
    let instance: Scene | null = null,
      disposed = false,
      frameRequest = 0,
      lastTime = 0,
      framesDrawn = 0,
      // dynamic resolution: a scene whose frames run slow (an older iPhone, software WebGL) draws at fewer pixels,
      // stepping down until it keeps up, instead of stuttering
      renderScale = 1,
      drawnScale = 1,
      slowFrameCheck = {frames: 0, milliseconds: 0},
      onScreen = true,
      animating = false;
    const context: SceneContext = {
      canvas,
      width: 1,
      height: 1,
      pixelRatio: 1,
      reducedMotion: reducedMotion.matches,
      invalidate: () => requestFrame(),
    };
    const canRun = () => !disposed && instance && onScreen && !coveredBySheet && document.visibilityState === 'visible';
    function requestFrame() {
      if (!frameRequest && canRun()) frameRequest = requestAnimationFrame(drawFrame);
    }
    wake = () => {
      lastTime = 0;
      requestFrame();
    };
    function drawFrame(time: number) {
      frameRequest = 0;
      if (!canRun()) return;
      const sinceLastFrame = lastTime ? time - lastTime : 0;
      const delta = lastTime ? Math.min(100, sinceLastFrame) : 16;
      lastTime = time;
      if (sinceLastFrame) adaptResolution(sinceLastFrame);
      animating = !!instance!.frame(time, delta) && !context.reducedMotion;
      // the picture a scene rests on is drawn once at full resolution: only motion needs fewer pixels
      if (drawnScale !== (animating ? renderScale : 1)) {
        fit();
        instance!.frame(time, 0);
      }
      // a count tests read (test/stage.js); a property, not an attribute: a DOM change every frame would never let the
      // page look settled
      (canvas as HTMLCanvasElement & {framesDrawn?: number}).framesDrawn = framesDrawn += 1;
      if (animating) requestFrame();
      else lastTime = 0;
    }
    function adaptResolution(frameMilliseconds: number) {
      slowFrameCheck.frames += 1;
      slowFrameCheck.milliseconds += frameMilliseconds;
      if (slowFrameCheck.frames < FRAMES_PER_RESOLUTION_CHECK) return;
      const averageMilliseconds = slowFrameCheck.milliseconds / slowFrameCheck.frames;
      slowFrameCheck = {frames: 0, milliseconds: 0};
      if (averageMilliseconds <= SLOW_FRAME_MILLISECONDS || renderScale <= MIN_RENDER_SCALE) return;
      renderScale = Math.max(MIN_RENDER_SCALE, renderScale * 0.75);
      fit();
    }
    function fit() {
      measure();
      instance?.resize?.(context);
    }
    function measure() {
      drawnScale = animating ? renderScale : 1;
      const box = canvas.getBoundingClientRect();
      context.width = Math.max(1, Math.round(box.width));
      context.height = Math.max(1, Math.round(box.height));
      context.pixelRatio = Math.min(maxPixelRatio, window.devicePixelRatio || 1) * drawnScale;
      canvas.width = Math.round(context.width * context.pixelRatio);
      canvas.height = Math.round(context.height * context.pixelRatio);
    }
    const resizeObserver = new ResizeObserver(() => {
      fit();
      requestFrame();
    });
    const visibilityObserver = new IntersectionObserver((entries) => {
      // several can come at once, oldest first
      onScreen = entries.at(-1)!.isIntersecting;
      requestFrame();
    });
    const onVisibility = () => {
      lastTime = 0;
      requestFrame();
    };
    const onMotionPreference = () => {
      context.reducedMotion = reducedMotion.matches;
      requestFrame();
    };
    const pointer = (type: ScenePointer['type']) => (event: PointerEvent) => {
      if (!instance?.pointer) return;
      if (type === 'down') canvas.setPointerCapture(event.pointerId);
      const box = canvas.getBoundingClientRect(),
        x = event.clientX - box.left,
        y = event.clientY - box.top;
      instance.pointer({
        type,
        x,
        y,
        normalizedX: (x / box.width) * 2 - 1,
        normalizedY: -((y / box.height) * 2 - 1),
        pointerId: event.pointerId,
      });
      requestFrame();
    };
    const listeners: [string, (event: PointerEvent) => void][] = [
      ['pointerdown', pointer('down')],
      ['pointermove', pointer('move')],
      ['pointerup', pointer('up')],
      ['pointercancel', pointer('up')],
    ];

    measure();
    scene()
      .then(async (module) => {
        const created = await module.default(context);
        if (disposed) return created.dispose();
        instance = created;
        // a scene that ignores the finger leaves its drags to the screen
        if (!created.pointer) canvas.style.touchAction = 'auto';
        canvas.dataset.ready = 'true';
        resizeObserver.observe(canvas);
        visibilityObserver.observe(canvas);
        document.addEventListener('visibilitychange', onVisibility);
        reducedMotion.addEventListener('change', onMotionPreference);
        for (const [type, listener] of listeners) canvas.addEventListener(type, listener as EventListener);
        requestFrame();
      })
      .catch((error: unknown) => {
        console.warn(`Scene "${label}" could not start; showing its fallback`, error);
        failed = true;
      });

    return () => {
      disposed = true;
      cancelAnimationFrame(frameRequest);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      reducedMotion.removeEventListener('change', onMotionPreference);
      for (const [type, listener] of listeners) canvas.removeEventListener(type, listener as EventListener);
      instance?.dispose();
      instance = null;
    };
  }
</script>

{#if failed}
  {@render fallback?.()}
{:else}
  <!-- the label inside a canvas is what VoiceOver reads for it -->
  <canvas class="stage" {@attach run}>{label}</canvas>
{/if}

<style>
  .stage {
    width: 100%;
    height: 100%;
    /* the scene handles its own gestures; vertical page scroll still works where the scene allows it (pan-y) */
    touch-action: pan-y;
  }
</style>
