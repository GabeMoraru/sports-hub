/* three.js on a stage: a WebGL2 renderer set up for an iPhone (pixel ratio capped, sRGB output, filmic tone mapping,
   no wasted depth buffer precision) that follows the stage's size. Scenes in src/ui/scenes/ import three themselves;
   this only owns the renderer's lifecycle, a lost and restored GPU context included. */
import {ACESFilmicToneMapping, SRGBColorSpace, WebGLRenderer} from 'three';
import type {SceneContext} from './scene.ts';

export function createThreeRenderer(context: SceneContext, {transparent = true} = {}) {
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
  const fit = (latest: SceneContext) => {
    renderer.setPixelRatio(latest.pixelRatio);
    // false: the stage sizes the canvas with CSS
    renderer.setSize(latest.width, latest.height, false);
  };
  fit(context);
  // iOS takes a hidden app's GPU memory back. three.js, which hears of the return first, uploads everything again as it is
  // drawn, but a scene at rest draws nothing and a held shadow map stays empty: ask for both
  const onRestored = () => {
    renderer.shadowMap.needsUpdate = true;
    context.invalidate();
  };
  context.canvas.addEventListener('webglcontextrestored', onRestored);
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
