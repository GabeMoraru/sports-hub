/* The cup's gold and lacquer. No environment map: the studio it reflects (a dark enamel room, a window of light, tall
   strips, a lamp overhead) is worked out for each pixel from the way that pixel looks, with every light's edge as soft as
   the metal turning under it, so it stays sharp up close and never shimmers far away. Works in linear light and does its
   own film curve, so the crowning and the trophy case draw the same gold. */
import {
  CanvasTexture,
  FrontSide,
  LinearMipmapLinearFilter,
  NoColorSpace,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import {BAND, type Engraving} from './cupEngraving.ts';

const VERTEX = `
attribute vec2 aLook;
varying vec3 vObject,vWorld,vNormal,vObjectNormal;varying vec2 vLook;
void main(){
  vObject=position;vLook=aLook;vObjectNormal=normal;
  vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;
  vNormal=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*world;
}`;

/** what the metal sees, for a look along `r`; shared with the floor */
export const STUDIO = `
uniform vec4 uLights;uniform float uSway;
float pane(vec3 r,vec3 at,vec2 size,float soft){
  float d=dot(r,at);if(d<=.02)return 0.;
  vec3 side=normalize(vec3(at.z,0.,-at.x));vec3 up=cross(at,side);
  vec2 p=abs(vec2(dot(r,side),dot(r,up))/d);
  vec2 e=smoothstep(size+soft,size-soft,p);return e.x*e.y;
}
vec3 studio(vec3 r,float soft){
  float c=cos(uSway),s=sin(uSway);r=vec3(r.x*c-r.z*s,r.y,r.x*s+r.z*c);
  vec3 room=mix(vec3(.010,.011,.022),vec3(.10,.11,.21),smoothstep(-.35,1.,r.y));
  room*=.35+.65*max(max(uLights.x,uLights.w),.12);
  // the window: a big soft light, up and to the left, with its frame
  vec3 key=normalize(vec3(-.74,.42,.52));
  float window=pane(r,key,vec2(.40,.78),.05+soft);
  float frame=1.-.75*smoothstep(.035+soft,.012,abs(dot(r,normalize(vec3(key.z,0.,-key.x)))/max(.05,dot(r,key))-.05))*exp(-soft*9.);
  vec3 light=vec3(1.,.95,.86)*window*frame*3.6*uLights.x*(.72+.5*smoothstep(-.2,.9,r.y));
  // a tall strip on the right, and a thin one beside it
  light+=vec3(.93,.96,1.)*(pane(r,normalize(vec3(.93,.10,.36)),vec2(.13,1.5),.03+soft)*3.4
    +pane(r,normalize(vec3(.60,.06,.80)),vec2(.022,1.1),.012+soft)*1.1)*uLights.y;
  // two behind it draw its outline out of the dark
  light+=vec3(.80,.88,1.)*(pane(r,normalize(vec3(-.80,.12,-.60)),vec2(.16,1.6),.04+soft)
    +pane(r,normalize(vec3(.86,.16,-.52)),vec2(.13,1.6),.04+soft))*2.7*uLights.z;
  // a wide dim one in front: the middle of the bowl is where the words are
  light+=vec3(1.,.93,.82)*pane(r,normalize(vec3(-.06,.20,.97)),vec2(.60,.60),.52+soft)*.72*(uLights.x*.6+uLights.w*.4);
  // overhead
  light+=vec3(1.,.97,.9)*smoothstep(.80-soft,.93+soft,r.y)*2.6*uLights.w;
  // the table: dark, with what the lamps leave on it
  float below=smoothstep(-.02,-.5,r.y);
  room+=vec3(.075,.052,.028)*below*(uLights.x+uLights.w)*.8;
  return room+light;
}
/** a film curve: bright metal goes pale before it goes flat */
vec3 film(vec3 x){x*=.86;return pow(clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.),vec3(1./2.2));}
`;

/** how high up the cup the table still shows it */
const REACH_OF_PICTURE = '46.';
const FRAGMENT = `precision highp float;
varying vec3 vObject,vWorld,vNormal,vObjectNormal;varying vec2 vLook;
uniform sampler2D uWords;uniform vec2 uTexel;uniform float uCut,uHot,uFade,uMirror;uniform vec3 uGold;uniform mat3 uTurn;
${STUDIO}
const float PI=3.14159265;
void main(){
  vec3 n=normalize(vObjectNormal);
  float angle=atan(vObject.x,vObject.z);float down=110.-vObject.y;
  float isLacquer=step(.5,vLook.x)*step(vLook.x,1.5);float isInside=step(1.5,vLook.x);
  float open=vLook.y;float outward=length(vObject.xz);
  vec3 around=vec3(cos(angle),0.,-sin(angle));
  float isGold=(1.-isLacquer)*(1.-isInside);
  // raised by hand: the light on it is never quite ruled straight
  n+=isGold*.006*vec3(sin(vObject.y*.31+angle*3.),sin(angle*5.+vObject.y*.17),cos(vObject.y*.23-angle*4.));
  // ribs round the foot of the bowl and of the stem
  float ribs=smoothstep(89.6,93.,down)*smoothstep(123.,112.,down)*step(outward,51.);
  float feet=smoothstep(160.,163.5,down)*smoothstep(170.,167.,down);
  float ribbing=(ribs+feet*.7)*isGold;
  float wave=angle*28.;
  // each rib is a half round with a sharp valley between: fades out where they are finer than a pixel
  float fine=1.-smoothstep(1.2,2.6,fwidth(wave));
  float across=fract(wave/(2.*PI))*2.-1.;
  n+=around*across*.62*ribbing*fine;
  float valley=mix(1.,1.-.72*pow(abs(across),7.),ribbing*fine);

  // the engraving: the front band, and the back one half a turn round
  float cut=0.,hot=0.;
  float isBack=step(PI*.5,abs(angle));
  float side=angle-isBack*sign(angle)*PI;
  vec2 at=vec2(side/${(BAND.halfAngle * 2).toFixed(4)}+.5,(down-${BAND.top.toFixed(1)})/${(BAND.bottom - BAND.top).toFixed(1)});
  if(isGold>.5&&outward>50.&&outward<55.&&at.x>0.&&at.x<1.&&at.y>0.&&at.y<1.){
    vec2 uv=vec2(at.x,1.-(at.y+isBack)*.5);
    vec4 here=texture2D(uWords,uv);
    float reached=mix(smoothstep(uCut+.004,uCut-.004,here.g),1.,isBack);
    float l=texture2D(uWords,uv-vec2(uTexel.x,0.)).r,r=texture2D(uWords,uv+vec2(uTexel.x,0.)).r;
    float u=texture2D(uWords,uv+vec2(0.,uTexel.y)).r,d=texture2D(uWords,uv-vec2(0.,uTexel.y)).r;
    cut=here.r*reached;
    n+=(around*(r-l)+vec3(0.,1.,0.)*(u-d))*1.25*reached;
    hot=exp(-max(0.,uCut-here.g)*16.)*cut*uHot*(1.-isBack)*smoothstep(.049,.06,here.g);
  }
  n=normalize(uTurn*normalize(n));if(uMirror>.5)n.y=-n.y;
  vec3 v=normalize(cameraPosition-vWorld);
  float facing=clamp(dot(n,v),0.,1.);
  vec3 ray=reflect(-v,n);if(uMirror>.5)ray.y=-ray.y;
  float soft=clamp(length(fwidth(ray))*.7,0.,.5);
  float edge=pow(1.-facing,5.);

  vec3 gold=mix(uGold,vec3(1.),edge*.8);
  vec3 seen=studio(ray,soft+.012);
  // where the metal mostly sees itself, the light has been off gold more than once and comes back deeper
  vec3 deep=mix(gold*gold*.55,vec3(1.),smoothstep(.1,.95,open*valley));
  vec3 metal=seen*gold*deep*mix(.55,1.,open);
  metal+=gold*vec3(.030,.021,.012)*(uLights.x+uLights.w)*open;
  // a cut is matte, and darker than the polish round it
  vec3 matte=gold*gold*(studio(normalize(n+vec3(-.2,.35,.3)),.55)*.085+.006);
  metal=mix(metal,matte,smoothstep(.12,.7,cut)*.92);
  metal+=vec3(1.,.62,.24)*hot*2.6+vec3(1.,.9,.7)*hot*hot*hot*7.;

  // the inside is gilt, lit from the mouth down
  vec3 inside=gold*gold*(seen*.35+vec3(.16,.13,.10)*(uLights.x+uLights.w)*.6)*(.10+.9*open*open);

  // lacquer: black, with the room lying on it like water
  float gloss=.045+.955*edge;
  vec3 lacquer=vec3(.0042,.0046,.0098)*(1.+uLights.x)+seen*gloss*open*.95;

  vec3 color=metal*isGold+inside*isInside+lacquer*isLacquer;
  float fade=uFade;
  // the table's picture of it: weaker the further it stands off the table
  if(uMirror>.5)fade*=.42*smoothstep(${REACH_OF_PICTURE},0.,211.-down);
  gl_FragColor=vec4(film(color)*fade,fade);
}`;

export function textureOfEngraving({canvas}: Engraving) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

/** gold in linear light: a pale 18 carat, as the trophies' foil */
const GOLD_LIGHT = new Vector3(1, 0.7, 0.29);

export function createCupMaterial(engraving: Engraving) {
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: FrontSide,
    transparent: true,
    premultipliedAlpha: true,
    uniforms: {
      uWords: {value: textureOfEngraving(engraving)},
      uTexel: {value: [0, 0]},
      uLights: {value: new Vector4(1, 1, 1, 1)},
      uSway: {value: 0},
      uCut: {value: 1.1},
      uHot: {value: 0},
      uFade: {value: 1},
      uMirror: {value: 0},
      uGold: {value: GOLD_LIGHT},
      uTurn: {value: null},
    },
  });
  setEngraving(material, engraving);
  return material;
}
export function setEngraving(material: ShaderMaterial, engraving: Engraving) {
  const {uWords, uTexel} = material.uniforms;
  (uWords.value as CanvasTexture).dispose();
  uWords.value = textureOfEngraving(engraving);
  const {width, height} = engraving.canvas;
  uTexel.value = [1.6 / width, 1.6 / height];
}
/** the season is on the cup already; the name is not */
export const BEFORE_THE_NAME = 0.02;
/** `share` of the name, as the engraving's green counts it (cupEngraving.ts) */
export const cutUpTo = (share: number) => (12 + Math.min(1.05, share) * 243) / 255;
