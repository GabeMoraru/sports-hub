/* three.js on a stage: a WebGL2 renderer set up for an iPhone (pixel ratio capped, sRGB output, filmic tone mapping,
   no wasted depth buffer precision) that follows the stage's size. Scenes in src/ui/scenes/ import three themselves;
   this only owns the renderer's lifecycle, a lost and restored GPU context included. */
import {ACESFilmicToneMapping, SRGBColorSpace, WebGLRenderer} from 'three';
import type {SceneContext} from './scene.ts';

/** Lets the page answer a tap or draw a frame between two heavy steps of building a scene. */
export const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve));

/** The renderer alone is a long task on a phone: three.js's own start before it and the scene's making after it are tasks of
    their own. */
export async function createThreeRenderer(context: SceneContext, {transparent = true} = {}) {
  await nextTask();
  const renderer = new WebGLRenderer({
    canvas: context.canvas,
    antialias: context.pixelRatio < 2.5,
    alpha: transparent,
    powerPreference: 'high-performance',
    // throws when WebGL is unavailable: the stage then shows its fallback
    failIfMajorPerformanceCaveat: false,
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  // both at once: setPixelRatio() and setSize() would each make the canvas anew
  const fit = (latest: SceneContext) => {
    renderer.setDrawingBufferSize(latest.width, latest.height, latest.pixelRatio);
  };
  fit(context);
  // iOS takes a hidden app's GPU memory back. three.js, which hears of the return first, uploads everything again as it is
  // drawn, but a scene at rest draws nothing and a held shadow map stays empty: ask for both
  const onRestored = () => {
    renderer.shadowMap.needsUpdate = true;
    context.invalidate();
  };
  context.canvas.addEventListener('webglcontextrestored', onRestored);
  await nextTask();
  return {
    renderer,
    /** call from the scene's resize */
    fit,
    dispose() {
      context.canvas.removeEventListener('webglcontextrestored', onRestored);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
