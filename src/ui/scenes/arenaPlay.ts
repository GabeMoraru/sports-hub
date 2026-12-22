/* The play on the arena's floor, in 3D (its shapes and places: arenaSituation.ts). Football: a ball over its spot, the
   scrimmage line, and the ground still to gain in the offense's color; a play throws the ball to its next spot with a
   streak behind it. Basketball: the lane of a team in the bonus. Baseball: runners who go from base to base. The end zone, or the way home, lights up as a score
   gets close. Nothing moves between plays. */
import {
  AdditiveBlending,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import {isInRedZone, isInScoringPosition, runnersBetween} from '../../model/situation.ts';
import type {BaseballSituation, BasketballSituation, FootballSituation} from '../../model/types.ts';
import {litTeamColor} from './arenaBoard.ts';
import type {ArenaView} from './arenaBoard.ts';
import {END_ZONE_DEPTH, LANE, SURFACES} from './arenaField.ts';
import {
  actingColor,
  BALL,
  basePath,
  basesOf,
  BATTER_AT,
  bonusSides,
  FIELD,
  footballSpot,
  laneX,
  PAWN,
  wayHome,
} from './arenaSituation.ts';
import {cssColor} from './colors.ts';

/** seconds */
const PLAY = 0.95;
const FADE = 0.3;
const PER_BASE = 0.42;
const TRAIL = 26;

const SHADED_VERTEX = `varying vec3 way; varying vec3 own;
void main(){ way = normalize(mat3(modelMatrix) * normal); own = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
/** lit from over the camera's shoulder; the ball adds its laces and its two stripes */
const SHADED_FRAGMENT = `varying vec3 way; varying vec3 own;
uniform vec3 color; uniform vec3 trim; uniform float opacity; uniform float laces;
void main(){
  float light = .6 + .6 * max(0., dot(normalize(way), normalize(vec3(-.3, .8, .65))));
  float across = abs(own.x);
  float stripe = laces * smoothstep(.29, .31, across) * smoothstep(.39, .37, across);
  float seam = laces * step(across, .17) * step(0., own.y) * smoothstep(.05, .03, abs(own.z - .2)) * step(.3, fract(own.x * 17.));
  gl_FragColor = vec4(mix(color, trim, max(stripe, seam)) * light, opacity);
  #include <colorspace_fragment>
}`;
const TRAIL_VERTEX = `attribute float age; varying float fade; uniform float size;
void main(){ fade = 1. - age; gl_PointSize = size * (1. - age * .7); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const TRAIL_FRAGMENT = `varying float fade; uniform vec3 color; uniform float opacity;
void main(){ gl_FragColor = vec4(color, opacity * fade * smoothstep(.5, .1, length(gl_PointCoord - .5))); 
  #include <colorspace_fragment>
}`;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const easeOut = (share: number) => 1 - (1 - share) ** 3;
const between = (from: number, to: number, share: number) => from + (to - from) * share;

function shaded(color: string, laces = 0) {
  return new ShaderMaterial({
    vertexShader: SHADED_VERTEX,
    fragmentShader: SHADED_FRAGMENT,
    uniforms: {
      color: {value: new Color(color)},
      trim: {value: new Color(cssColor('--color-text'))},
      opacity: {value: 1},
      laces: {value: laces},
    },
    transparent: true,
  });
}
const flat = (color: string) => new MeshBasicMaterial({color, transparent: true, depthWrite: false, toneMapped: false});

interface FloorLight {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  level: number;
  to: number;
}
/** lights on the floor go where they are going; true until all are there */
function approach(lights: readonly FloorLight[], delta: number, presence: number): boolean {
  for (const light of lights) {
    const gap = light.to - light.level;
    light.level = Math.abs(gap) < 0.01 ? light.to : light.level + gap * (1 - Math.exp(-delta * 6));
    light.mesh.material.opacity = presence * light.level;
  }
  return lights.some(({level, to}) => level !== to);
}

/** something the scene can fade in and out, and let go of */
interface Play {
  set(view: ArenaView, before: ArenaView | null, isStill: boolean): void;
  /** true while anything still moves */
  advance(delta: number, presence: number): boolean;
  /** px on the canvas per unit */
  resize(scale: number): void;
}

function footballPlay(group: Group, plane: PlaneGeometry): Play {
  const bone = cssColor('--color-text');
  const lie = (color: string, order: number) => {
    const mesh = new Mesh(plane, flat(color));
    mesh.position.set(0, 0.02 * order, FIELD.from + FIELD.depth / 2);
    mesh.scale.set(1, 1, FIELD.depth);
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  };
  const zone = lie(bone, 1);
  zone.material.blending = AdditiveBlending;
  zone.scale.x = END_ZONE_DEPTH;
  const band = lie(bone, 2);
  const gain = lie(bone, 3);
  gain.scale.x = 0.7;
  const scrimmage = lie(bone, 4);
  scrimmage.scale.x = 0.4;
  const shadow = lie(cssColor('--color-seam'), 5);
  shadow.scale.set(BALL.length, 1, BALL.width * 1.4);
  shadow.position.z = FIELD.middle;

  const ball = new Mesh(new SphereGeometry(0.5, 28, 18), shaded(cssColor('--color-warm'), 1));
  // pointed at both ends
  const points = ball.geometry.getAttribute('position');
  for (let at = 0; at < points.count; at++) {
    const slim = Math.sqrt(1 - Math.min(1, Math.abs(points.getX(at)) * 2) ** 2 * 0.45);
    points.setY(at, points.getY(at) * slim);
    points.setZ(at, points.getZ(at) * slim);
  }
  ball.scale.set(BALL.length, BALL.width, BALL.width);
  ball.renderOrder = 7;
  group.add(ball);

  const trailGeometry = new BufferGeometry();
  const trailAt = new Float32BufferAttribute(new Float32Array(TRAIL * 3), 3);
  trailGeometry.setAttribute('position', trailAt);
  trailGeometry.setAttribute(
    'age',
    new Float32BufferAttribute(
      Array.from({length: TRAIL}, (_, dot) => dot / TRAIL),
      1,
    ),
  );
  const trailMaterial = new ShaderMaterial({
    vertexShader: TRAIL_VERTEX,
    fragmentShader: TRAIL_FRAGMENT,
    uniforms: {color: {value: new Color(bone)}, opacity: {value: 0}, size: {value: 1}},
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const trail = new Points(trailGeometry, trailMaterial);
  trail.frustumCulled = false;
  trail.renderOrder = 6;
  group.add(trail);

  const from = {ball: 0, gain: 0};
  const to = {ball: 0, gain: 0};
  let glow = 0;
  let glowTo = 0;
  let share = 1;
  const heightAt = (at: number) =>
    BALL.height + Math.sin(Math.PI * at) * Math.min(7, Math.abs(to.ball - from.ball) * 0.7);

  return {
    set(view, before, isStill) {
      const situation = view.situation as FootballSituation;
      const spot = footballSpot(situation);
      const hasMoved = spot.ballX !== to.ball || spot.gainX !== to.gain;
      if (!hasMoved && before) return;
      const now = easeOut(share);
      from.ball = before ? between(from.ball, to.ball, now) : spot.ballX;
      from.gain = before ? between(from.gain, to.gain, now) : spot.gainX;
      [to.ball, to.gain] = [spot.ballX, spot.gainX];
      share = before && !isStill ? 0 : 1;
      const color = actingColor(view);
      for (const mesh of [band, gain]) mesh.material.color.set(color);
      trailMaterial.uniforms.color.value.set(color);
      const {half} = SURFACES.football;
      // the end zone's own color, brighter
      zone.material.color.set(litTeamColor(view[spot.attacked]));
      zone.position.x = (spot.attacked === 'home' ? 1 : -1) * (half - END_ZONE_DEPTH / 2);
      glowTo = isInRedZone(situation) ? 0.5 : 0;
      if (isStill) glow = glowTo;
    },
    advance(delta, presence) {
      share = Math.min(1, share + delta / PLAY);
      const now = easeOut(share);
      const ballX = between(from.ball, to.ball, now);
      const gainX = between(from.gain, to.gain, now);
      glow = Math.abs(glowTo - glow) < 0.01 ? glowTo : between(glow, glowTo, 1 - Math.exp(-delta * 5));
      ball.position.set(ballX, heightAt(now), FIELD.middle);
      // a throw spirals and lands level
      ball.rotation.x = 0.35 + (1 - now) * 9;
      ball.rotation.z = Math.cos(Math.PI * now) * 0.5 * Math.sign(to.ball - from.ball) * Math.sin(Math.PI * now);
      shadow.position.x = scrimmage.position.x = ballX;
      gain.position.x = gainX;
      band.position.x = (ballX + gainX) / 2;
      band.scale.x = Math.max(0.01, Math.abs(gainX - ballX));
      for (let dot = 0; dot < TRAIL; dot++) {
        const past = clamp(now - (dot / TRAIL) * 0.4);
        trailAt.setXYZ(dot, between(from.ball, to.ball, past), heightAt(past), FIELD.middle);
      }
      trailAt.needsUpdate = true;
      trailMaterial.uniforms.opacity.value = presence * Math.min(1, (1 - share) * 2.5) * 0.7;
      ball.material.uniforms.opacity.value = presence;
      zone.material.opacity = presence * glow;
      band.material.opacity = presence * 0.34;
      shadow.material.opacity = presence * 0.45;
      gain.material.opacity = scrimmage.material.opacity = presence;
      return share < 1 || glow !== glowTo;
    },
    resize(scale) {
      trailMaterial.uniforms.size.value = scale * 1.9;
    },
  };
}

function basketballPlay(group: Group, plane: PlaneGeometry): Play {
  const lanes = (['away', 'home'] as const).map((side) => {
    const mesh = new Mesh(plane, flat(cssColor('--color-text')));
    mesh.position.set(laneX(side), 0.02, LANE.middle);
    mesh.scale.set(LANE.length, 1, LANE.width);
    group.add(mesh);
    return {side, mesh, level: 0, to: 0};
  });
  return {
    set(view, _before, isStill) {
      const sides = bonusSides(view.situation as BasketballSituation);
      for (const lane of lanes) {
        lane.mesh.material.color.set(litTeamColor(view[lane.side]));
        lane.to = sides.includes(lane.side) ? 0.85 : 0;
        if (isStill) lane.level = lane.to;
      }
    },
    advance: (delta, presence) => approach(lanes, delta, presence),
    resize() {},
  };
}

interface Runner {
  pawn: Mesh<CapsuleGeometry, ShaderMaterial>;
  from: number;
  to: number | null;
  seconds: number;
}
function baseballPlay(group: Group, plane: PlaneGeometry): Play {
  const shape = new CapsuleGeometry(PAWN.width / 2, PAWN.height - PAWN.width, 6, 16).translate(0, PAWN.height / 2, 0);
  let color = cssColor('--color-text');
  const addPawn = (x: number, z: number) => {
    const pawn = new Mesh(shape, shaded(color));
    pawn.position.set(x, 0, z);
    pawn.renderOrder = 7;
    group.add(pawn);
    return pawn;
  };
  const batter = addPawn(...BATTER_AT);
  const lights = [1, 2, 3].map((base) => {
    const [x, z] = basePath(base);
    const mesh = new Mesh(plane, flat(color));
    mesh.position.set(x, 0.06, z);
    mesh.rotation.y = Math.PI / 4;
    mesh.scale.set(2.4, 1, 2.4);
    mesh.renderOrder = 3;
    group.add(mesh);
    return {mesh, level: 0, to: 0};
  });
  /** second to third, and third to home */
  const ways = [2, 3].map((base) => {
    const [[x, z], [nextX, nextZ]] = [basePath(base), basePath(base + 1)];
    const mesh = new Mesh(plane, flat(color));
    mesh.position.set((x + nextX) / 2, 0.04, (z + nextZ) / 2);
    mesh.rotation.y = -Math.atan2(nextZ - z, nextX - x);
    mesh.scale.set(Math.hypot(nextX - x, nextZ - z), 1, 0.9);
    mesh.renderOrder = 2;
    group.add(mesh);
    return {mesh, level: 0, to: 0};
  });
  let runners: Runner[] = [];
  const leave = (runner: Runner) => {
    group.remove(runner.pawn);
    runner.pawn.material.dispose();
  };
  const standOn = (base: number): Runner => ({pawn: addPawn(...basePath(base)), from: base, to: base, seconds: 0});

  return {
    set(view, before, isStill) {
      const situation = view.situation as BaseballSituation;
      color = actingColor(view);
      const old = before?.situation?.kind === 'baseball' && before.batting === view.batting ? before : null;
      if (old && !isStill) {
        const scoreOf = ({batting, homeScore, awayScore}: ArenaView) =>
          (batting === 'home' ? homeScore : awayScore) ?? 0;
        const moves = runnersBetween(old.situation as BaseballSituation, situation, scoreOf(view) - scoreOf(old));
        const standing = runners.filter(({to}) => to !== null && to < 4);
        const going = runners.filter((runner) => !standing.includes(runner));
        runners = [
          ...going,
          ...moves.map(({from, to}) => {
            const runner = standing.find((one) => one.to === from) ?? standOn(from);
            if (to === from) return runner;
            return {...runner, from, to, seconds: 0};
          }),
        ];
      } else {
        runners.forEach(leave);
        runners = basesOf(situation).map(standOn);
      }
      const lead = wayHome(situation);
      const taken = basesOf(situation);
      lights.forEach((light, index) => (light.to = taken.includes(index + 1) ? 1 : 0));
      ways.forEach((way, index) => (way.to = lead !== null && lead <= index + 2 ? 0.6 : 0));
      for (const light of [...lights, ...ways]) {
        light.mesh.material.color.set(color);
        if (isStill) light.level = light.to;
      }
      for (const {pawn} of [...runners, {pawn: batter}]) pawn.material.uniforms.color.value.set(color);
    },
    advance(delta, presence) {
      let isMoving = false;
      runners = runners.filter((runner) => {
        const {pawn, from, to} = runner;
        if (from === to) {
          pawn.material.uniforms.opacity.value = presence;
          return true;
        }
        runner.seconds += delta;
        const length = to === null ? FADE : (to - from) * PER_BASE;
        const share = clamp(runner.seconds / length);
        const [x, z] = basePath(between(from, to ?? from, share));
        // a stride's bounce, and home with a bow
        pawn.position.set(x, to === null ? 0 : Math.abs(Math.sin(share * (to - from) * Math.PI * 3)) * 0.5, z);
        const isLeaving = to === null || to === 4;
        const fading = to === 4 ? clamp((runner.seconds - length) / FADE) : to === null ? share : 0;
        pawn.material.uniforms.opacity.value = presence * (1 - fading);
        if (share < 1 || (isLeaving && fading < 1)) {
          isMoving = true;
          return true;
        }
        if (isLeaving) leave(runner);
        else runner.from = to;
        return !isLeaving;
      });
      batter.material.uniforms.opacity.value = presence;
      return approach([...lights, ...ways], delta, presence) || isMoving;
    },
    resize() {},
  };
}

/** a score is close: the red zone, or a runner in scoring position */
export const isThreat = ({situation}: ArenaView) =>
  situation?.kind === 'football'
    ? isInRedZone(situation)
    : situation?.kind === 'baseball' && isInScoringPosition(situation);
/** the end of the floor where it would happen */
export const threatSide = ({situation, batting}: ArenaView) =>
  situation?.kind === 'football' ? footballSpot(situation).attacked : batting;

const PLAYS = {football: footballPlay, baseball: baseballPlay, basketball: basketballPlay};
const KINDS: Partial<Record<ArenaView['league'], keyof typeof PLAYS>> = {
  nfl: 'football',
  ncaaf: 'football',
  mlb: 'baseball',
  nba: 'basketball',
};
/** the game's play, hidden until a view has a situation */
export function createPlay(first: ArenaView) {
  const kind = KINDS[first.league];
  const group = new Group();
  const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const play = kind ? PLAYS[kind](group, plane) : null;
  let shown: ArenaView | null = null;
  let presence = 0;
  group.visible = false;

  function set(view: ArenaView, isStill: boolean) {
    const isOn = view.situation?.kind === kind;
    if (isOn) play?.set(view, shown, isStill);
    shown = isOn ? view : null;
    if (isStill) presence = isOn ? 1 : 0;
  }
  set(first, true);
  return {
    group,
    set,
    advance(delta: number): boolean {
      if (!play) return false;
      const isSettled = presence === (shown ? 1 : 0);
      presence = clamp(presence + (shown ? delta : -delta) / FADE);
      group.visible = presence > 0;
      return play.advance(delta, presence) || !isSettled;
    },
    resize: (scale: number) => play?.resize(scale),
    dispose() {
      group.traverse((one) => {
        if (one instanceof Mesh || one instanceof Points) {
          one.geometry.dispose();
          one.material.dispose();
        }
      });
      plane.dispose();
    },
  };
}
