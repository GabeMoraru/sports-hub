/* A 3D scene (three.js): a glassy, iridescent orb in a soft studio light, ringed by drifting motes. Drag spins it with
   inertia; left alone it turns slowly (still under reduced motion: it only moves under the finger). Copy this file to
   start a new 3D scene: a SceneFactory (kit/stage/scene.ts) that builds, frames, follows the pointer and disposes. */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Points,
  PointsMaterial,
  Scene,
} from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import type {SceneFactory} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {cssColor} from './colors.ts';

const MOTE_COUNT = 320;
const IDLE_TURN_RADIANS_PER_SECOND = 0.25;
/** how fast a flick's spin dies away, per second */
const SPIN_FRICTION_PER_SECOND = 2.6;

const createOrbScene: SceneFactory = (context) => {
  const {renderer, fit, dispose: disposeRenderer} = createThreeRenderer(context);
  const scene = new Scene();
  const environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04);
  scene.environment = environment.texture;

  const camera = new PerspectiveCamera(35, context.width / context.height, 0.1, 50);
  camera.position.set(0, 0, 6.2);

  const accent = new Color(cssColor('--color-accent'));
  const warm = new Color(cssColor('--color-warm'));
  const orb = new Mesh(
    new IcosahedronGeometry(1.25, 24),
    new MeshPhysicalMaterial({
      color: accent,
      roughness: 0.18,
      metalness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      iridescence: 1,
      iridescenceIOR: 1.35,
      sheen: 0.6,
      sheenColor: warm,
    }),
  );

  const motePositions = new Float32Array(MOTE_COUNT * 3);
  for (let index = 0; index < MOTE_COUNT; index++) {
    const radius = 1.8 + Math.random() * 1.4,
      angle = Math.random() * Math.PI * 2,
      height = (Math.random() - 0.5) * 1.6;
    motePositions.set([Math.cos(angle) * radius, height, Math.sin(angle) * radius], index * 3);
  }
  const moteGeometry = new BufferGeometry();
  moteGeometry.setAttribute('position', new BufferAttribute(motePositions, 3));
  const motes = new Points(
    moteGeometry,
    new PointsMaterial({color: warm, size: 0.035, transparent: true, opacity: 0.8, blending: AdditiveBlending}),
  );

  const spinning = new Group();
  spinning.add(orb, motes);
  spinning.rotation.x = 0.35;
  scene.add(spinning);

  // the finger: drag turns the group; on release the turn keeps its speed and slows down
  let drag: {x: number; y: number} | null = null;
  let spinVelocity = {x: 0, y: 0};

  return {
    resize(latest) {
      fit(latest);
      camera.aspect = latest.width / latest.height;
      camera.updateProjectionMatrix();
    },
    pointer(pointer) {
      if (pointer.type === 'down') {
        drag = {x: pointer.x, y: pointer.y};
        spinVelocity = {x: 0, y: 0};
      } else if (pointer.type === 'move' && drag) {
        const turnY = (pointer.x - drag.x) * 0.01,
          turnX = (pointer.y - drag.y) * 0.01;
        spinning.rotation.y += turnY;
        spinning.rotation.x += turnX;
        spinVelocity = {x: turnX * 60, y: turnY * 60};
        drag = {x: pointer.x, y: pointer.y};
      } else if (pointer.type === 'up') drag = null;
    },
    frame(_time, delta) {
      const seconds = delta / 1000;
      if (!drag) {
        spinning.rotation.y += spinVelocity.y * seconds;
        spinning.rotation.x += spinVelocity.x * seconds;
        const slowdown = Math.exp(-SPIN_FRICTION_PER_SECOND * seconds);
        spinVelocity = {x: spinVelocity.x * slowdown, y: spinVelocity.y * slowdown};
        if (!context.reducedMotion) spinning.rotation.y += IDLE_TURN_RADIANS_PER_SECOND * seconds;
      }
      motes.rotation.y -= context.reducedMotion ? 0 : seconds * 0.08;
      renderer.render(scene, camera);
      // keep going while it turns by itself or a flick is still spinning
      return !context.reducedMotion || !!drag || Math.abs(spinVelocity.y) + Math.abs(spinVelocity.x) > 0.01;
    },
    dispose() {
      orb.geometry.dispose();
      orb.material.dispose();
      moteGeometry.dispose();
      motes.material.dispose();
      environment.dispose();
      disposeRenderer();
    },
  };
};
export default createOrbScene;
