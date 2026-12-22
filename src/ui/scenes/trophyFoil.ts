/* The foil: one small studio of strip lights shared by every piece, reflected in pressed metal and in the foil under the
   ink. Color appears only where a strip's edge is split, as on real foil. Adapted from the foil card study: works in
   sRGB on purpose (textures carry no color space), and expects the camera at z = CAMERA_Z. */
import {
  CanvasTexture,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type {Texture} from 'three';
import {cssColor} from './colors.ts';
import type {FoilFinish, TrophyArt} from './trophyArt.ts';

export const CAMERA_Z = 1100;
/** how much bigger than its piece a shadow is drawn, so its soft edge has room */
export const SHADOW_SPREAD = 1.34;

const VERTEX = `varying vec2 vUv;varying vec3 vPosition,vTangent,vBitangent,vNormal;
void main(){
  vUv=uv;vec4 world=modelMatrix*vec4(position,1.);vPosition=world.xyz;mat3 turn=mat3(modelMatrix);
  vTangent=normalize(turn[0]);vBitangent=normalize(turn[1]);vNormal=normalize(turn[2]);
  gl_Position=projectionMatrix*viewMatrix*world;
}`;

const FOIL = `precision highp float;
varying vec2 vUv;varying vec3 vPosition,vTangent,vBitangent,vNormal;
uniform vec2 uLight,uSize;uniform sampler2D uInk,uMask,uShards;uniform float uSweep,uDim,uIsCracked;uniform vec3 uMetal;
float strips(float d){return smoothstep(.17,.05,abs(d))+.42*smoothstep(.06,.015,abs(d-.36))+.3*smoothstep(.2,.02,abs(d+.55));}
vec3 studio(vec3 r,float split){float d=dot(r.xy-uLight,normalize(vec2(1.,.42)));return vec3(strips(d+split),strips(d),strips(d-split));}
void main(){
  vec4 printed=texture2D(uInk,vUv);if(printed.a<.01)discard;
  vec3 ink=printed.rgb;vec3 mask=texture2D(uMask,vUv).rgb;vec2 p=vUv*uSize;vec2 e=vec2(.9)/uSize;
  float hx=texture2D(uMask,vUv+vec2(e.x,0.)).b-texture2D(uMask,vUv-vec2(e.x,0.)).b;
  float hy=texture2D(uMask,vUv+vec2(0.,e.y)).b-texture2D(uMask,vUv-vec2(0.,e.y)).b;
  float s=vUv.y+vUv.x*.18;float front=uSweep*1.36-.1;float isFoil=max(mask.r,mask.g);
  float cover=smoothstep(front+.004,front-.004,s)*isFoil;
  float edge=exp(-pow((s-front)/.03,2.))*step(.001,uSweep)*step(uSweep,.999)*isFoil;
  vec3 shard=texture2D(uShards,p/210.).rgb;
  vec2 etched=vec2(sin(dot(p,vec2(.9,.44))*1.5)*.05,0.)+vec2(sin(p.y*.04+p.x*.024),0.)*.1;
  vec2 lean=mask.g*mix(etched,(shard.rg-.5)*.4,uIsCracked)*(1.-mask.r)-vec2(hx,hy)*.46*mask.r;
  vec3 view=normalize(vec3(0.,0.,${CAMERA_Z}.)-vPosition);
  vec3 normal=normalize(vNormal+vTangent*lean.x+vBitangent*lean.y);vec3 r=reflect(-view,normal);
  vec3 light=studio(r,.02);float ambient=.34+.22*r.y+.10*r.x;
  float key=clamp(dot(normalize(vNormal),normalize(vec3(uLight.x*.6,.35,1.))),0.,1.);
  vec3 flatInk=ink*(.62+.28*key);
  float horizon=clamp(.66+1.15*r.y+.55*r.x,0.,1.);horizon=horizon*horizon*(3.-2.*horizon);
  vec3 bare=mix(uMetal*uMetal*.40,uMetal*.92,horizon)+light*.34*mix(vec3(1.),uMetal,.5);
  vec3 under=ink*(.74+ambient*.5)+(ink*.55+.13)*light*.8+light*light*.05;
  under+=uIsCracked*shard.b*(.05+light*.22);
  vec3 color=mix(flatInk,mix(under,bare,mask.r),cover)+edge*vec3(.42,.41,.40);
  color*=1.-uDim*.88;
  gl_FragColor=vec4(color*printed.a,printed.a);
}`;

/** the card's cut edge, and its shadow: the outline alone, softened by reading a small copy of it */
const OUTLINE_ONLY = `precision highp float;varying vec2 vUv;uniform sampler2D uInk;uniform float uBlur,uStrength,uSpread;uniform vec3 uColor;
void main(){vec2 at=(vUv-.5)*uSpread+.5;
  vec2 past=max(abs(at-.5)-.5,0.);float a=texture2D(uInk,at,uBlur).a*uStrength*smoothstep(.16,0.,length(past));if(a<.004)discard;gl_FragColor=vec4(uColor*a,a);}`;

function textureOf(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.anisotropy = 4;
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}
export function shardTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = textureOf(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/** how soft a shadow is: the ink's copy it reads, for ink this many pixels to an outline unit */
const shadowBlur = (art: TrophyArt, outlineWidth: number) => 4.5 + Math.log2(art.ink.width / outlineWidth / 2.8);

/** a token's color as 0 to 1, as written (no color space) */
function rgbOf(token: string): Vector3 {
  const hex = cssColor(token);
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`${token} must be a six-digit hex color for the foil`);
  return new Vector3(...[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255));
}

export function createFoil(
  art: TrophyArt,
  outlineWidth: number,
  finish: FoilFinish,
  light: {value: Vector2},
  shards: Texture,
) {
  // shared by the face, the cut edge and the shadow, so new art reaches all three
  const ink = {value: textureOf(art.ink)};
  const mask = {value: textureOf(art.mask)};
  const blending = {
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    depthTest: false,
    vertexShader: VERTEX,
  };
  const outline = (blur: number, strength: number, spread: number, color: Vector3) =>
    new ShaderMaterial({
      ...blending,
      fragmentShader: OUTLINE_ONLY,
      uniforms: {
        uInk: ink,
        uBlur: {value: blur},
        uStrength: {value: strength},
        uSpread: {value: spread},
        uColor: {value: color},
      },
    });
  const face = new ShaderMaterial({
    ...blending,
    fragmentShader: FOIL,
    uniforms: {
      uLight: light,
      uInk: ink,
      uMask: mask,
      uShards: {value: shards},
      uSize: {value: new Vector2(1, 1)},
      uSweep: {value: 0},
      uDim: {value: 0},
      uIsCracked: {value: finish === 'diamond' || finish === 'platinum' ? 1 : 0},
      uMetal: {value: rgbOf(`--color-foil-${finish}`)},
    },
  });
  const edge = outline(0, 1, 1, rgbOf(`--color-foil-${finish}`).multiplyScalar(0.42));
  const shadow = outline(shadowBlur(art, outlineWidth), 0.75, SHADOW_SPREAD, new Vector3(0.02, 0.02, 0.05));
  return {
    face,
    edge,
    shadow,
    /** the same piece drawn at another size */
    setArt(next: TrophyArt) {
      ink.value.dispose();
      mask.value.dispose();
      ink.value = textureOf(next.ink);
      mask.value = textureOf(next.mask);
      shadow.uniforms.uBlur.value = shadowBlur(next, outlineWidth);
    },
    dispose() {
      for (const one of [ink.value, mask.value, face, edge, shadow]) one.dispose();
    },
  };
}
export type Foil = ReturnType<typeof createFoil>;
