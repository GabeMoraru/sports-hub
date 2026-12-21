/* A 2D scene (canvas 2D): a finger drawn across it leaves sparks that drift, glow and fade. It sleeps (no frames)
   once the last spark is gone, so an idle screen costs no battery. Copy this file to start a new 2D scene. */
import type {SceneFactory} from '../../kit/stage/scene.ts';
import {cssColor} from './colors.ts';

interface Spark {
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  /** 1 when born, 0 when gone */
  life: number;
  hue: string;
}
const SPARK_LIFETIME_SECONDS = 1.1;
const SPARKS_PER_MOVE = 3;
const MAX_SPARKS = 400;

const createSparksScene: SceneFactory = (context) => {
  const canvas2d = context.canvas.getContext('2d');
  if (!canvas2d) throw new Error('No 2D canvas');
  const hues = [cssColor('--color-accent'), cssColor('--color-warm'), cssColor('--color-success')];
  const sparks: Spark[] = [];
  let lastPoint: {x: number; y: number} | null = null;

  const spawn = (x: number, y: number, count: number) => {
    for (let index = 0; index < count && sparks.length < MAX_SPARKS; index++) {
      const angle = Math.random() * Math.PI * 2,
        speed = context.reducedMotion ? 0 : 20 + Math.random() * 60;
      sparks.push({
        x,
        y,
        velocityX: Math.cos(angle) * speed,
        velocityY: Math.sin(angle) * speed - 20,
        life: 1,
        hue: hues[Math.floor(Math.random() * hues.length)],
      });
    }
  };

  return {
    pointer(pointer) {
      if (pointer.type === 'up') return void (lastPoint = null);
      // along the stroke, so a quick swipe leaves an unbroken trail
      const from = lastPoint ?? pointer,
        steps = Math.max(1, Math.ceil(Math.hypot(pointer.x - from.x, pointer.y - from.y) / 8));
      for (let step = 1; step <= steps; step++)
        spawn(
          from.x + ((pointer.x - from.x) * step) / steps,
          from.y + ((pointer.y - from.y) * step) / steps,
          SPARKS_PER_MOVE,
        );
      lastPoint = {x: pointer.x, y: pointer.y};
    },
    frame(_time, delta) {
      const seconds = delta / 1000;
      canvas2d.setTransform(context.pixelRatio, 0, 0, context.pixelRatio, 0, 0);
      canvas2d.clearRect(0, 0, context.width, context.height);
      canvas2d.globalCompositeOperation = 'lighter';
      for (let index = sparks.length - 1; index >= 0; index--) {
        const spark = sparks[index];
        spark.life -= seconds / SPARK_LIFETIME_SECONDS;
        if (spark.life <= 0) {
          sparks.splice(index, 1);
          continue;
        }
        spark.x += spark.velocityX * seconds;
        spark.y += spark.velocityY * seconds;
        spark.velocityY += 40 * seconds;
        canvas2d.globalAlpha = spark.life;
        canvas2d.fillStyle = spark.hue;
        canvas2d.beginPath();
        canvas2d.arc(spark.x, spark.y, 1.5 + spark.life * 2.5, 0, Math.PI * 2);
        canvas2d.fill();
      }
      canvas2d.globalAlpha = 1;
      // under reduced motion sparks still fade (the stage then draws only on input): no continuous loop either way
      return sparks.length > 0;
    },
    dispose() {
      sparks.length = 0;
    },
  };
};
export default createSparksScene;
