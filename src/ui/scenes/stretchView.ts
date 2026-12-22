/* The camera over the home stretch, and what is where on screen. The lanes lie on the ground, but every one is as tall on
   screen as the next, so the rows a finger taps (parts/stretch/Field.svelte) lie exactly over them. World units are CSS
   pixels at the field's near edge. */
import type {PerspectiveCamera} from 'three';

/** how much smaller the far edge is drawn than the near one */
const FAR_SCALE = 0.87;
/** the lens, in pixels: longer is flatter */
const FOCAL_LENGTH = 1300;

export interface FieldBox {
  width: number;
  height: number;
  /** the field's edges on screen, px */
  top: number;
  bottom: number;
}
export interface CameraMove {
  /** 0 to 1: down toward the track and closer */
  dip: number;
  /** px of shake */
  shake: number;
}

export function createView(camera: PerspectiveCamera) {
  let box: FieldBox = {width: 1, height: 1, top: 0, bottom: 1};
  let pitch = 0;
  let cameraHeight = 0;
  let cameraZ = 0;
  /** the horizon's y on screen, far above it */
  let horizon = 0;

  const groundZ = (y: number) =>
    cameraZ - cameraHeight / Math.tan(pitch + Math.atan((y - box.height / 2) / FOCAL_LENGTH));

  return {
    get box() {
      return box;
    },
    get pitch() {
      return pitch;
    },
    fit(next: FieldBox) {
      box = next;
      const {width, height, top, bottom} = box;
      horizon = (top - FAR_SCALE * bottom) / (1 - FAR_SCALE);
      pitch = Math.atan((height / 2 - horizon) / FOCAL_LENGTH);
      cameraHeight = Math.cos(pitch) * (bottom - horizon);
      cameraZ = cameraHeight / Math.tan(pitch + Math.atan((bottom - height / 2) / FOCAL_LENGTH));
      camera.fov = (Math.atan(height / 2 / FOCAL_LENGTH) * 360) / Math.PI;
      camera.aspect = width / height;
      camera.near = cameraHeight * 0.15;
      camera.far = cameraHeight * 6;
      camera.updateProjectionMatrix();
    },
    /** the ground under the screen's middle column at height `y` */
    groundZ,
    /** px on screen to one unit there */
    scaleAt: (y: number) => (Math.cos(pitch) * (y - horizon)) / cameraHeight,
    /** ground at `x` across the lanes and `y` down the screen, brought `closer` units toward the camera */
    pointAt(x: number, y: number, closer: number): [x: number, y: number, z: number] {
      const z = groundZ(y);
      const [dx, dy, dz] = [-x, cameraHeight, cameraZ - z];
      const share = closer / Math.hypot(dx, dy, dz);
      return [x + dx * share, dy * share, z + dz * share];
    },
    aim({dip, shake}: CameraMove, time: number) {
      const middle = groundZ((box.top + box.bottom) / 2);
      const distance = Math.hypot(cameraHeight, cameraZ - middle);
      const from = Math.atan2(cameraHeight, cameraZ - middle);
      const angle = from - dip * 0.42;
      const reach = distance * (1 - dip * 0.09);
      camera.position.set(
        Math.sin(time * 0.071) * shake,
        Math.sin(angle) * reach + Math.sin(time * 0.093) * shake,
        middle + Math.cos(angle) * reach,
      );
      // at rest exactly the pitch `fit` worked out; on the way down it keeps the field's middle where it was
      camera.rotation.set(-pitch + (from - angle), 0, 0);
    },
  };
}
export type StretchView = ReturnType<typeof createView>;
