/* The live game in 3D: the flap wall as the scoreboard over a field, a court or a diamond in the teams' colors. It
   sleeps between changes. A score is the big moment: the wall goes over to the scoring team's color from their end, says
   how many, and turns back to the new score, while the lights go to their end of the floor. A basket only turns the
   score and lights the hoop, unless it takes the lead. Between scores the floor carries the play (arenaPlay.ts), and the
   lights lean to where the next score would come from. `arenaScene(link)` makes the scene; `link.show()` feeds it.
   Slow frames cost it the crowd first, then the falls between two faces (the stage already draws fewer pixels). */
import {
  BoxGeometry,
  BufferGeometry,
  AdditiveBlending,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  Scene as ThreeScene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import type {SceneContext, SceneFactory} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {BOARD_COLUMNS, boardCells, boardColors, litTeamColor, loadBoardFont, mixed, momentCells} from './arenaBoard.ts';
import type {ArenaView, ScoreMoment, Side} from './arenaBoard.ts';
import {CAMERA_DISTANCE, endOf, fixturesOf, FLOOR_WIDTH, frameArena, paintFloor, sportOf} from './arenaField.ts';
import type {Point} from './arenaField.ts';
import {createPlay, isThreat, threatSide} from './arenaPlay.ts';
import {createFlapWall} from './arenaWall.ts';
import {cssColor} from './colors.ts';

export interface ArenaUpdate {
  view: ArenaView;
  moment: (ScoreMoment & {isBig: boolean}) | null;
}
/** the screen's end of the scene: what to show, before it exists and after */
export interface ArenaLink {
  update: ArenaUpdate;
  topInset: number;
  /** set by the scene */
  onUpdate: ((update: ArenaUpdate) => void) | null;
  /** called by the scene once its first frame is up */
  onReady: () => void;
}

const CROWD = 1100;
const HALF_BOARD = BOARD_COLUMNS / 2;
/** seconds: the wall is the team's until then, and the whole moment */
const TURN_BACK_AT = 2.3;
const MOMENT_SECONDS = 4;
const BASKET_SECONDS = 1.3;

const FLOOR_VERTEX = `varying vec2 at; varying vec2 spot;
void main(){ at = uv; spot = vec2(position.x, position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FLOOR_FRAGMENT = `varying vec2 at; varying vec2 spot;
uniform sampler2D map; uniform float level; uniform vec2 ends[2]; uniform vec2 pools; uniform vec3 tints[2]; uniform vec2 tinted;
float pool(vec2 center, float size){ vec2 off = (spot - center) / size; return exp(-dot(off, off)); }
void main(){
  vec3 paint = texture2D(map, at).rgb;
  float away = pool(ends[0], 17.), home = pool(ends[1], 17.);
  float light = level * (.34 + .5 * pool(vec2(0., 16.), 30.)) + away * pools.x + home * pools.y;
  vec3 color = paint * light * 1.25;
  color += tints[0] * away * tinted.x * .45 + tints[1] * home * tinted.y * .45;
  color *= smoothstep(0., 3.5, spot.y) * .35 + .65; // the wall's own shadow
  gl_FragColor = vec4(color, 1.);
  #include <colorspace_fragment>
}`;
const CROWD_VERTEX = `attribute vec2 own; attribute vec3 color; uniform float time, flash, size; uniform vec2 cheer; varying vec3 ink; varying float pop;
void main(){
  vec4 place = modelViewMatrix * vec4(position + vec3(0., abs(sin(time * 11. + own.x * 40.)) * .7 * (position.x < 0. ? cheer.x : cheer.y), 0.), 1.);
  float beat = time * 3. + own.x * 40.;
  pop = step(1. - flash * .07, fract(sin(floor(beat) * 12.9898 + own.y * 78.233) * 43758.5453)) * (1. - fract(beat));
  ink = color * (.12 + .5 * own.y * own.y);
  gl_PointSize = size * (.75 + own.y * .35 + pop * 2.6);
  gl_Position = projectionMatrix * place; }`;
const CROWD_FRAGMENT = `varying vec3 ink; varying float pop; uniform float level;
void main(){ float edge = smoothstep(.5, .3, length(gl_PointCoord - .5));
  gl_FragColor = vec4(ink * level + vec3(1., .96, .86) * pop * 1.6, edge);
  #include <colorspace_fragment>
}`;

const smooth = (from: number, to: number, at: number) => {
  const share = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

function barMesh(bars: [Point, Point][], thickness: number, color: string) {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({color}), Math.max(1, bars.length));
  mesh.count = bars.length;
  const [from, to, along, up] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(0, 1, 0)];
  const turn = new Quaternion();
  bars.forEach((bar, index) => {
    from.set(...bar[0]);
    to.set(...bar[1]);
    along.subVectors(to, from);
    const length = along.length();
    turn.setFromUnitVectors(up, along.normalize());
    const middle = from.add(to).multiplyScalar(0.5);
    mesh.setMatrixAt(index, new Matrix4().compose(middle, turn, new Vector3(thickness, length + thickness, thickness)));
  });
  mesh.frustumCulled = false;
  return mesh;
}

/** heads along the foot of the wall, the visitors' side then the home side */
function crowdPoints() {
  const positions: number[] = [];
  const own: number[] = [];
  for (let head = 0; head < CROWD; head++) {
    const row = Math.floor(Math.random() * 4);
    positions.push((Math.random() - 0.5) * 100, 0.5 + row * 0.75, 2.2 - row * 0.5);
    own.push(Math.random(), Math.random());
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('own', new Float32BufferAttribute(own, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(CROWD * 3), 3));
  return geometry;
}

/** the light a team's end takes: its own color, never its second one, which would wash the paint out */
const glowOf = (color: string) => new Color(mixed(color, cssColor('--color-text'), 0.15));

export const arenaScene =
  (link: ArenaLink): SceneFactory =>
  async (context: SceneContext) => {
    const three = createThreeRenderer(context, {transparent: false});
    await loadBoardFont();
    let {view} = link.update;
    const sport = sportOf(view.league);
    const scene = new ThreeScene();
    scene.background = new Color(cssColor('--color-seam'));
    const camera = new PerspectiveCamera(40, 1, 1, 400);
    camera.matrixAutoUpdate = true;

    const wall = createFlapWall(boardColors(view));
    wall.set(boardCells(view));
    scene.add(wall.mesh);

    const floorTexture = new CanvasTexture(paintFloor(view));
    floorTexture.colorSpace = SRGBColorSpace;
    floorTexture.anisotropy = 4;
    const end = endOf(sport);
    const floorUniforms = {
      map: {value: floorTexture},
      level: {value: 1},
      ends: {value: [new Vector2(-end.x, end.z), new Vector2(end.x, end.z)]},
      pools: {value: new Vector2()},
      tints: {value: [glowOf(view.away.color), glowOf(view.home.color)]},
      tinted: {value: new Vector2()},
    };
    const depth = floorTexture.image.height / (floorTexture.image.width / FLOOR_WIDTH);
    const floorGeometry = new PlaneGeometry(FLOOR_WIDTH, depth).rotateX(-Math.PI / 2).translate(0, 0, depth / 2);
    const floorMaterial = new ShaderMaterial({
      vertexShader: FLOOR_VERTEX,
      fragmentShader: FLOOR_FRAGMENT,
      uniforms: floorUniforms,
    });
    scene.add(new Mesh(floorGeometry, floorMaterial));

    const play = createPlay(view);
    scene.add(play.group);

    const {bars, thickness} = fixturesOf(sport);
    const fixtures = barMesh(bars, thickness, cssColor('--color-text'));
    scene.add(fixtures);

    const crowdUniforms = {
      time: {value: 0},
      flash: {value: 0},
      level: {value: 1},
      size: {value: 1},
      cheer: {value: new Vector2()},
    };
    const crowdGeometry = crowdPoints();
    const crowdMaterial = new ShaderMaterial({
      vertexShader: CROWD_VERTEX,
      fragmentShader: CROWD_FRAGMENT,
      uniforms: crowdUniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const crowd = new Points(crowdGeometry, crowdMaterial);
    crowd.frustumCulled = false;
    scene.add(crowd);
    function dressCrowd() {
      const color = crowdGeometry.getAttribute('color');
      const place = crowdGeometry.getAttribute('position');
      const neutral = new Color(cssColor('--color-text-muted'));
      const team = new Color();
      for (let head = 0; head < CROWD; head++) {
        team.set(litTeamColor(place.getX(head) < 0 ? view.away : view.home));
        if (head % 3 === 0) team.lerp(neutral, 0.8);
        color.setXYZ(head, team.r, team.g, team.b);
      }
      color.needsUpdate = true;
    }
    dressCrowd();

    let framing = frameArena(context.width, context.height, link.topInset);
    let moment: {side: Side; isBig: boolean; hasTurnedBack: boolean; seconds: number} | null = null;
    /** the finger's lean, and where it is going */
    let lean = 0;
    let leanTo = 0;
    let dragFrom: number | null = null;
    /** the lights as they are; they go where restingLights() says */
    const lights = {level: 0.2, away: 0, home: 0};
    let quality = 2;
    let slow = {frames: 0, milliseconds: 0};
    let hasDrawn = false;

    function restingLights() {
      const {state, awayScore, homeScore, batting, isResting} = view;
      if (state === 'postponed' || state === 'canceled') return {level: 0.42, away: 0, home: 0};
      if (state === 'final') {
        const lead = (homeScore ?? 0) - (awayScore ?? 0);
        return {level: 0.72, away: lead < 0 ? 0.55 : 0, home: lead > 0 ? 0.55 : 0};
      }
      if (isResting) return {level: 0.62, away: 0, home: 0};
      if (view.situation?.kind === 'football') {
        const near = isThreat(view) ? 0.7 : 0.16;
        return {level: 1, away: 0.1, home: 0.1, [threatSide(view) ?? 'home']: near};
      }
      const isUp = (side: Side) => (batting === side ? (isThreat(view) ? 0.65 : 0.4) : batting ? 0 : 0.16);
      return {level: 1, away: isUp('away'), home: isUp('home')};
    }

    function lens(zoom: number, focusX: number, across: number) {
      const {wallRows, below, cameraHeight} = framing;
      const near = camera.near / CAMERA_DISTANCE;
      const focusY = 12;
      const left = focusX + (-HALF_BOARD - focusX) / zoom;
      const right = focusX + (HALF_BOARD - focusX) / zoom;
      const top = focusY + (wallRows - focusY) / zoom;
      const bottom = focusY + (-below - focusY) / zoom;
      camera.position.set(across, cameraHeight, CAMERA_DISTANCE);
      camera.projectionMatrix.makePerspective(
        (left - across) * near,
        (right - across) * near,
        (top - cameraHeight) * near,
        (bottom - cameraHeight) * near,
        camera.near,
        camera.far,
      );
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }

    function restBoard(from: [number, number], isSlow = false) {
      wall.turnTo(boardCells(view), {from, secondsPerUnit: isSlow ? 0.0085 : 0.004, falls: quality ? 4 : 1});
    }
    function show({view: next, moment: scored}: ArenaUpdate) {
      const isRecolored = next.away.color !== view.away.color || next.home.color !== view.home.color;
      const threat = isThreat(next) && !(view.situation && isThreat(view)) ? threatSide(next) : null;
      view = next;
      play.set(view, context.reducedMotion);
      if (isRecolored) {
        wall.recolor(boardColors(view));
        floorTexture.image = paintFloor(view);
        floorTexture.needsUpdate = true;
        dressCrowd();
      }
      if (context.reducedMotion) {
        moment = null;
        wall.set(boardCells(view));
      } else if (scored) {
        const from: [number, number] = [scored.side === 'away' ? -HALF_BOARD : HALF_BOARD, 6];
        moment = {side: scored.side, isBig: scored.isBig, hasTurnedBack: !scored.isBig, seconds: 0};
        wall.rattle(from[0], from[1], scored.isBig ? 1 : 0.5);
        if (scored.isBig)
          wall.turnTo(momentCells(view, scored, framing.clearRows), {
            from,
            secondsPerUnit: 0.0075,
            falls: quality ? 5 : 1,
          });
        else restBoard(from);
      } else {
        // the crowd gets up when a score comes within reach
        if (threat && !moment) moment = {side: threat, isBig: false, hasTurnedBack: true, seconds: 0};
        if (!moment || moment.hasTurnedBack) restBoard([0, 26]);
      }
      context.invalidate();
    }
    link.onUpdate = show;
    if (link.update.view !== view) show({...link.update, moment: null});

    function stepDown(delta: number) {
      slow.frames++;
      slow.milliseconds += delta;
      if (slow.frames < 24) return;
      const average = slow.milliseconds / slow.frames;
      slow = {frames: 0, milliseconds: 0};
      if (average < 24 || quality === 0) return;
      quality--;
      crowd.visible = false;
    }

    /** plays the moment `delta` further; what it adds to the picture */
    function playMoment(delta: number) {
      const nothing = {surge: 0, zoom: 0, side: 1};
      if (!moment) return nothing;
      moment.seconds += delta;
      const {seconds, isBig, side} = moment;
      if (!moment.hasTurnedBack && seconds >= TURN_BACK_AT) {
        moment.hasTurnedBack = true;
        restBoard([side === 'away' ? -HALF_BOARD : HALF_BOARD, 6], true);
      }
      const length = isBig ? MOMENT_SECONDS : BASKET_SECONDS;
      const surge = smooth(0, isBig ? 0.35 : 0.12, seconds) * (1 - smooth(length * 0.55, length, seconds));
      const sign = side === 'away' ? -1 : 1;
      if (seconds >= length) moment = null;
      return {surge, zoom: isBig ? surge : surge * 0.3, side: sign};
    }

    // iOS takes a hidden app's GPU memory back; three.js uploads everything again, but nothing would draw it
    const onRestored = () => context.invalidate();
    context.canvas.addEventListener('webglcontextrestored', onRestored);

    return {
      resize(latest) {
        three.fit(latest);
        framing = frameArena(latest.width, latest.height, link.topInset);
        play.resize(framing.scale * latest.pixelRatio);
      },
      frame(_time, deltaMilliseconds) {
        const isStill = context.reducedMotion;
        const delta = Math.min(0.05, deltaMilliseconds / 1000);
        if (!isStill) stepDown(deltaMilliseconds);
        // both, always: `||` would hold one still
        const [isTurning, isPlaying] = [wall.advance(delta), play.advance(delta)];
        const {surge, zoom, side} = playMoment(delta);
        const rest = restingLights();
        const near = (from: number, to: number, rate: number) =>
          isStill ? to : Math.abs(to - from) < 0.004 ? to : from + (to - from) * (1 - Math.exp(-delta * rate));
        const dim = 1 - 0.5 * surge;
        lights.level = near(lights.level, rest.level * dim, 7);
        lights.away = near(lights.away, rest.away * dim + (side < 0 ? surge : 0), 10);
        lights.home = near(lights.home, rest.home * dim + (side > 0 ? surge : 0), 10);
        lean = near(lean, leanTo, 9);

        floorUniforms.level.value = lights.level;
        floorUniforms.pools.value.set(lights.away, lights.home);
        floorUniforms.tinted.value.set(side < 0 ? surge : 0, side > 0 ? surge : 0);
        wall.light(0.55 + 0.45 * Math.min(1, lights.level + surge), framing.clearRows);
        crowdUniforms.time.value += delta;
        crowdUniforms.flash.value = surge;
        crowdUniforms.cheer.value.set(side < 0 ? surge : 0, side > 0 ? surge : 0);
        crowdUniforms.level.value = 0.08 + 0.26 * lights.level + 1.2 * surge;
        crowdUniforms.size.value = framing.scale * context.pixelRatio;
        lens(1 + zoom * 0.075, side * HALF_BOARD * 0.55, lean + side * zoom * 9);
        three.renderer.render(scene, camera);
        if (!hasDrawn) {
          hasDrawn = true;
          link.onReady();
        }
        const isSettling =
          lean !== leanTo ||
          lights.level !== rest.level * dim ||
          (!moment && (lights.away !== rest.away || lights.home !== rest.home));
        return isTurning || isPlaying || moment !== null || isSettling || dragFrom !== null;
      },
      pointer({type, normalizedX}) {
        if (type === 'down') dragFrom = normalizedX;
        else if (type === 'up') {
          dragFrom = null;
          leanTo = 0;
        } else if (dragFrom !== null) leanTo = Math.max(-1, Math.min(1, dragFrom - normalizedX)) * 26;
      },
      dispose() {
        link.onUpdate = null;
        context.canvas.removeEventListener('webglcontextrestored', onRestored);
        wall.dispose();
        floorTexture.dispose();
        floorGeometry.dispose();
        floorMaterial.dispose();
        play.dispose();
        fixtures.geometry.dispose();
        fixtures.material.dispose();
        fixtures.dispose();
        crowdGeometry.dispose();
        crowdMaterial.dispose();
        three.dispose();
      },
    };
  };
