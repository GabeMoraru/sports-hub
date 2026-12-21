/* The contract between a Stage (kit/stage/Stage.svelte) and a scene: one file per scene in src/ui/scenes/, its default
   export a SceneFactory. The stage owns the canvas, its size, the frame loop and its pausing; the scene draws.
   2D: getContext('2d') on context.canvas. 3D: kit/stage/three.ts createThreeRenderer(context). */

export interface SceneContext {
  canvas: HTMLCanvasElement;
  /** CSS pixels */
  width: number;
  height: number;
  /** device pixels per CSS pixel the canvas is drawn at (capped: see Stage `maxPixelRatio`) */
  pixelRatio: number;
  /** the user prefers reduced motion: draw still frames; the stage runs no continuous loop */
  reducedMotion: boolean;
  /** asks for one more frame (a scene that draws on demand calls this after a change) */
  invalidate: () => void;
}

/** a pointer on the canvas, in CSS pixels from its top-left, and as -1..1 from its center (y up, like 3D) */
export interface ScenePointer {
  type: 'down' | 'move' | 'up';
  x: number;
  y: number;
  normalizedX: number;
  normalizedY: number;
  /** one finger's id, to tell fingers apart */
  pointerId: number;
}

export interface Scene {
  /** the canvas changed size; context.width/height/pixelRatio already hold the new values */
  resize?(context: SceneContext): void;
  /** draws one frame. Return true to keep animating; false (or nothing) to sleep until invalidate() */
  frame(timeMilliseconds: number, deltaMilliseconds: number): boolean | void;
  pointer?(pointer: ScenePointer): void;
  /** frees GPU memory, listeners and workers: a scene is created and disposed with its screen */
  dispose(): void;
}

/** makes the scene; throwing (e.g. no WebGL) shows the stage's fallback instead */
export type SceneFactory = (context: SceneContext) => Scene | Promise<Scene>;
/** a scene's module, imported lazily so its code (three.js) loads with the screen that shows it */
export type SceneModule = {default: SceneFactory};
