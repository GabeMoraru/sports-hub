/* What is round the cup while it is crowned: the engraver's tool and its sparks, the table, the room behind, and for the
   winner the punched paper of a season's tickets. One draw call each. All of it is worked out from the time, so any moment
   can be shown without the ones before. */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LatheGeometry,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
  type IUniform,
} from 'three';
import {cssColor} from './colors.ts';
import {onCup, type Engraving} from './cupEngraving.ts';
import {STUDIO} from './cupMetal.ts';

/** a token's color as it is written, for shaders that do not work in linear light */
const written = (token: string) => new Color().setStyle(cssColor(token), 'srgb-linear');

/** the same dice every time: a replay is the same show */
function dice(seed: number) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

// ---- the tool: a steel graver in a lacquer handle, its point at the origin

export function createTool(lights: IUniform, sway: IUniform) {
  const geometry = new LatheGeometry(
    [
      [0, 0],
      [0.5, 1.6],
      [1.15, 5],
      [1.3, 30],
      [2.1, 31],
      [2.1, 34],
      [3.6, 38],
      [4.4, 48],
      [3.7, 62],
      [4.6, 76],
      [2.6, 84],
      [0, 85],
    ].map(([radius, along]) => new Vector2(radius, along)),
    20,
  );
  const material = new ShaderMaterial({
    vertexShader: `varying vec3 vWorld,vNormal;varying float vAlong;void main(){vAlong=position.y;
      vNormal=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `precision highp float;varying vec3 vWorld,vNormal;varying float vAlong;uniform float uHeat;
      ${STUDIO}
      void main(){vec3 v=normalize(cameraPosition-vWorld),n=normalize(vNormal);vec3 r=reflect(-v,n);
      float edge=pow(1.-clamp(dot(n,v),0.,1.),5.);vec3 seen=studio(r,.06);
      float isHandle=step(34.,vAlong);
      vec3 color=mix(seen*vec3(.72,.75,.80)+.004,vec3(.006,.006,.012)+seen*(.05+.95*edge),isHandle);
      color+=vec3(1.,.55,.2)*uHeat*exp(-vAlong*.9)*1.6;gl_FragColor=vec4(film(color),1.);}`,
    uniforms: {uLights: lights, uSway: sway, uHeat: {value: 0}},
  });
  const mesh = new Mesh(geometry, material);
  /** the way the handle points from the metal: down to the right, and at whoever is watching */
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(0.56, -0.5, 0.66).normalize());
  return mesh;
}

// ---- the sparks: each leaves the point where the tool was

const SPARKS = 420;
const SPARK_LIFE = 0.62;

/** `secondsAt`: when a share of the name is cut, from the start of the cutting */
export function createSparks(engraving: Engraving, secondsAt: (share: number) => number) {
  const random = dice(77);
  const origins = new Float32Array(SPARKS * 3);
  const speeds = new Float32Array(SPARKS * 4);
  for (let index = 0; index < SPARKS; index++) {
    const share = (index + random()) / SPARKS;
    const {angle, radius, up} = onCup(engraving.tipAt(share));
    origins.set([Math.sin(angle) * (radius + 0.4), up, Math.cos(angle) * (radius + 0.4)], index * 3);
    // most are dust; a few fly
    const force = 9 + random() ** 4 * 62;
    const spread = angle + (random() - 0.5) * 2.2 - 0.35;
    speeds.set(
      [Math.sin(spread) * force, (random() - 0.12) * force * 1.1, Math.cos(spread) * force, secondsAt(share)],
      index * 4,
    );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(origins, 3));
  geometry.setAttribute('speed', new BufferAttribute(speeds, 4));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `attribute vec4 speed;uniform float uSeconds,uPixels;varying float vAge;
      void main(){float age=uSeconds-speed.w;vAge=age/${SPARK_LIFE.toFixed(2)};
      vec3 p=position+speed.xyz*age*(1.-.35*vAge)-vec3(0.,1.,0.)*age*age*120.;
      vec4 seen=modelViewMatrix*vec4(p,1.);gl_Position=age<0.||vAge>1.?vec4(2.,2.,2.,1.):projectionMatrix*seen;
      gl_PointSize=uPixels/-seen.z*(.55+.45*fract(speed.w*913.))*(1.-vAge*.6);}`,
    fragmentShader: `precision highp float;varying float vAge;void main(){float d=length(gl_PointCoord-.5)*2.;
      float a=smoothstep(1.,.35,d);vec3 c=mix(vec3(1.,.93,.74),vec3(1.,.42,.08),smoothstep(0.,.6,vAge));
      gl_FragColor=vec4(c*a*(1.-vAge*vAge),1.);}`,
    uniforms: {uSeconds: {value: -1}, uPixels: {value: 1}},
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

// ---- the paper: punched out of a season's tickets, only ever for the one who won it

const PIECES = 190;
export const PAPER_SECONDS = 5.2;

export function createPaper() {
  const random = dice(1913);
  const base = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute('position', base.getAttribute('position'));
  const places = new Float32Array(PIECES * 4);
  const turns = new Float32Array(PIECES * 4);
  const colors = new Float32Array(PIECES * 3);
  const stock = ['--color-paper', '--color-paper', '--color-paper', '--color-accent-strong', '--color-text'].map(
    written,
  );
  for (let index = 0; index < PIECES; index++) {
    places.set([(random() - 0.5) * 230, (random() - 0.4) * 260, random() ** 1.6 * 1.5, random()], index * 4);
    turns.set([random() * 6.3, 2.4 + random() * 5, random() * 6.3, 0.75 + random() * 0.6], index * 4);
    stock[Math.floor(random() * stock.length)].toArray(colors, index * 3);
  }
  geometry.setAttribute('place', new InstancedBufferAttribute(places, 4));
  geometry.setAttribute('turn', new InstancedBufferAttribute(turns, 4));
  geometry.setAttribute('tint', new InstancedBufferAttribute(colors, 3));
  const material = new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    vertexShader: `attribute vec4 place,turn;attribute vec3 tint;uniform float uSeconds,uTop,uFall;varying vec3 vTint;varying vec2 vUv;varying float vFade;
      mat3 spin(float a,float b){float c=cos(a),s=sin(a),d=cos(b),e=sin(b);return mat3(d,0.,-e,s*e,c,s*d,c*e,-s,c*d);}
      void main(){float age=uSeconds-place.z;float life=clamp(age,0.,99.);
      // thrown down hard, then the air has it
      float fell=(life*.30+.16*(1.-exp(-life*3.)))*turn.w*uFall;
      vec3 p=vec3(place.x+sin(life*turn.y*.55+turn.x)*7.,uTop-fell,place.y+cos(life*turn.y*.4+turn.z)*6.);
      mat3 m=spin(life*turn.y+turn.x,life*turn.y*.6+turn.z);
      vec3 n=m*vec3(0.,0.,1.);float lit=.52+.48*abs(dot(n,normalize(vec3(-.4,.7,.6))));
      vTint=tint*lit;vUv=position.xy;
      vFade=smoothstep(${PAPER_SECONDS.toFixed(1)},${(PAPER_SECONDS - 1).toFixed(1)},uSeconds);
      vec2 size=place.w<.22?vec2(5.6):vec2(4.2,9.4);
      gl_Position=age<0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p+m*vec3(position.xy*size,0.),1.);vUv=place.w<.22?position.xy:vec2(0.);}`,
    fragmentShader: `precision highp float;varying vec3 vTint;varying vec2 vUv;varying float vFade;void main(){if(length(vUv)>.5||vFade<.01)discard;gl_FragColor=vec4(vTint,vFade);}`,
    uniforms: {uSeconds: {value: -1}, uTop: {value: 200}, uFall: {value: 300}},
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

// ---- the table and the room

/** `foot`: how far out the cup's own foot reaches */
export function createTable(foot: number, lights: IUniform) {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vAt;void main(){vAt=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `precision highp float;varying vec2 vAt;uniform vec4 uLights;uniform vec3 uShade,uEnamel;
      void main(){float r=length(vAt);float shade=smoothstep(${(foot * 1.55).toFixed(1)},${(foot * 0.94).toFixed(1)},length(vAt-vec2(4.,-3.)))*.62;
      float pool=smoothstep(190.,40.,length(vAt*vec2(1.,1.15)))*(uLights.x*.5+uLights.w*.5);
      vec3 c=mix(uShade,uEnamel*1.5,pool*.8);float a=smoothstep(210.,70.,r)*.5;
      c=mix(c,uShade,shade);a=max(a,shade);gl_FragColor=vec4(c,a);}`,
    uniforms: {
      uLights: lights,
      uShade: {value: written('--color-seam')},
      uEnamel: {value: written('--color-surface')},
    },
  });
  const mesh = new Mesh(new CircleGeometry(210, 48), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** the room fills the canvas: dark, then the page's own enamel with a pool of light on the wall behind the cup */
export function createRoom(lights: IUniform) {
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 vAt;void main(){vAt=position.xy;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: `precision highp float;varying vec2 vAt;uniform vec4 uLights;uniform vec3 uShade,uEnamel,uWall;uniform vec2 uMiddle,uReach;
      void main(){float on=clamp(uLights.x*.6+uLights.w*.4,0.,1.);
      float d=length((vAt-uMiddle)/uReach);
      vec3 lit=mix(uEnamel,uWall,exp(-d*d*1.5)*.85);
      lit=mix(lit,uShade,smoothstep(.35,1.25,vAt.y)*.55);
      vec3 c=mix(uShade,lit,on);
      float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
      gl_FragColor=vec4(c+grain*.006,1.);}`,
    uniforms: {
      uLights: lights,
      uShade: {value: written('--color-seam')},
      uEnamel: {value: written('--color-background')},
      uWall: {value: written('--color-surface-pressed')},
      uMiddle: {value: new Vector2()},
      uReach: {value: new Vector2(1, 1)},
    },
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return mesh;
}
