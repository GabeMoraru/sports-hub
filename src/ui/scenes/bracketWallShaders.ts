/* The champion's board on the GPU. Each flap is three pieces: the upper half of the face coming, the lower half of the
   face going, and the leaf between them, which falls about the hinge with the old upper half on its front and the new
   lower half on its back. */
export const VERTEX_SHADER = /* glsl */ `
  uniform float flapWidth;
  attribute vec3 place;
  attribute vec4 faces;
  attribute float fallen;
  varying vec2 onFlap;
  varying vec3 at;
  varying vec3 facing;
  varying float shade;
  // flat: a letter's number must reach every pixel exactly as it is
  flat varying vec4 shown;
  flat varying float piece;

  void main() {
    piece = place.z;
    shown = faces;
    float angle = fallen * 3.14159265;
    float reach = position.y * 0.5;
    vec3 local = vec3(position.x * flapWidth, 0.0, 0.0);
    facing = vec3(0.0, 0.0, 1.0);
    onFlap = vec2(position.x + 0.5, position.y);
    shade = 1.0;
    if (piece < 0.5) {
      local.y = reach;
      // the coming upper half lies in the leaf's shadow until it has dropped away
      shade = mix(0.35, 1.0, smoothstep(0.0, 0.5, fallen));
    } else if (piece < 1.5) {
      local.y = -reach;
      shade = mix(1.0, 0.3, smoothstep(0.15, 0.95, fallen));
    } else {
      local.y = cos(angle) * reach;
      local.z = sin(angle) * reach + 0.006;
      facing = vec3(0.0, -sin(angle), cos(angle));
    }
    vec3 world = local + vec3(place.xy, 0.0);
    at = world;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
  }
`;

export const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D glyphs;
  uniform float glyphColumns;
  uniform float flapWidth;
  uniform vec3 black;
  uniform vec3 ivory;
  uniform vec3 prize;
  uniform vec3 ink;
  uniform vec3 light;
  varying vec2 onFlap;
  varying vec3 at;
  varying vec3 facing;
  varying float shade;
  // flat: a letter's number must reach every pixel exactly as it is
  flat varying vec4 shown;
  flat varying float piece;

  void main() {
    bool isBack = piece > 1.5 && !gl_FrontFacing;
    bool isUpper = piece < 0.5 || (piece > 1.5 && !isBack);
    bool isComing = piece < 0.5 || isBack;
    vec2 face = isComing ? shown.zw : shown.xy;

    // rounded outer corners
    vec2 corner = vec2(min(onFlap.x, 1.0 - onFlap.x) * flapWidth, (1.0 - onFlap.y) * 0.5);
    float radius = 0.05;
    if (corner.x < radius && corner.y < radius && distance(corner, vec2(radius)) > radius) discard;

    float height = isUpper ? 0.5 + onFlap.y * 0.5 : 0.5 - onFlap.y * 0.5;
    vec2 square = vec2(mod(face.x, glyphColumns), floor(face.x / glyphColumns));
    vec2 uv = (square + vec2(onFlap.x, 1.0 - height)) / glyphColumns;
    float letter = texture2D(glyphs, vec2(uv.x, 1.0 - uv.y)).a;

    bool isPrize = face.y > 0.5;
    vec3 base = isPrize ? prize : black;
    vec3 color = mix(base, isPrize ? ink : ivory, letter);

    vec3 normal = normalize(isBack ? -facing : facing);
    vec3 toLight = normalize(light - at);
    vec3 toEye = normalize(cameraPosition - at);
    float lit = max(dot(normal, toLight), 0.0);
    float shine = pow(max(dot(normal, normalize(toLight + toEye)), 0.0), 26.0);
    color *= (0.62 + 0.62 * lit) * shade;
    // black enamel takes the lamp as a sheen; a printed face stays matte
    color += shine * (isPrize ? 0.05 : 0.2) * shade;
    // the hinge: a dark seam, and the lower half a touch darker than the upper
    color *= isUpper ? 1.0 : 0.9;
    color *= mix(0.25, 1.0, smoothstep(0.0, 0.035, onFlap.y));
    // the pins at both ends of the hinge
    if (onFlap.y < 0.13 && min(onFlap.x, 1.0 - onFlap.x) < 0.045) color *= 0.2;
    gl_FragColor = vec4(color, 1.0);
  }
`;
