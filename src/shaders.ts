import type { Charm } from './stats';

export const FIELDS = ['arcs', 'folds', 'swirl', 'rays', 'liquid', 'plumes', 'glow'] as const;
export type Field = (typeof FIELDS)[number];

const common = /* glsl */ `#version 300 es
precision highp float;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Two lights a step apart. Alone each keeps its colour; where they meet they burn white.
vec3 split(float a, float b, vec3 c[3]) {
  a = smoothstep(.06, .82, a); b = smoothstep(.06, .82, b);
  vec3 o = c[0] + c[1] * a * (.35 + .75 * a) + c[2] * b * (.35 + .75 * b);
  return min(o, 1.) + .12 * a * b;
}`;

export const fullVert = `#version 300 es
in vec2 corner; void main() { gl_Position = vec4(corner, 0., 1.); }`;

/** Liquid light. A height map drawn twice in two colours, strong at the edges, empty where the words are. */
export const fieldFrag = `${common}
uniform vec2 size; uniform float time; uniform float mixAB; uniform vec3 touch;
uniform vec3 pairA[3]; uniform vec3 pairB[3]; uniform vec4 lookA; uniform vec4 lookB; // kind, top, bottom, seed
out vec4 color;
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float field(vec4 look, vec2 p, float a, float flood, float lag) {
  int kind = int(look.x + .5); float seed = look.w, t = time + seed * 13. - lag;
  float wob = noise(p * 1.3 + vec2(seed, t * .12)) - .5;
  float v = p.y / a;
  float top = look.y * smoothstep(1.02 - .72 * look.y, 1.08, v + wob * .3), low = look.z * smoothstep(1.02 - .72 * look.z, 1.08, -v + wob * .3);
  float env = max(max(top, low), flood);
  float h = 0.;
  if (kind == 0) { // arcs
    float s = v > 0. ? 1. : -1.;
    float r = length((p - vec2(.1 * sin(t * .2), s * (a + .55))) * vec2(.62, 1.));
    float w = .5 + .5 * cos(r * 9.5 - t * .7 + 1.6 * wob + seed);
    h = env * (.12 + 1.05 * w * w);
  } else if (kind == 1) { // folds
    vec2 q = rot(.45 + seed) * p;
    q.x += .5 * noise(q * 1.1 + t * .09);
    float n = noise(vec2(q.x * .8 + t * .05, q.y * 2.3 + 1.7 * noise(q * .9 - t * .07)));
    h = env * (.1 + 1.25 * smoothstep(.12, .85, n));
  } else if (kind == 2) { // swirl
    vec2 d = (p - vec2(.12, mix(.98, .42, smoothstep(.6, .95, look.y)) * a)) * rot(.25) * vec2(.82, 1.65);
    float g = atan(d.y, d.x), r = length(d) + .09 * sin(g * 2. + t * .35) + .22 * wob;
    float w = .5 + .5 * cos(r * 10. - t * .9 + g);
    h = max(smoothstep(1.7, .7, r) * smoothstep(.0, .35, r) * look.y, flood) * (.1 + 1.0 * w) + .5 * low * w;
  } else if (kind == 3) { // rays
    vec2 d = p - vec2(0., .12 * a);
    float r = length(d), g = atan(d.y, d.x) / 6.28318;
    for (float k = 0.; k < 3.; k++) {
      float n = 13. + k * 8., cell = floor(g * n + k * .37), e = hash(vec2(cell, k + seed));
      float off = fract(g * n + k * .37) - .5 + (e - .5) * .5;
      float z = fract(e * 7. - t * (.1 + .12 * e)), at = .35 + 2.6 * (1. - z);
      float line = smoothstep(.22, 0., abs(off) * (1.2 + r)) * smoothstep(at - .75, at - .1, r) * smoothstep(at + .12, at, r);
      h = max(h, line * smoothstep(.35, 1.1, r) * (.55 + .6 * e));
    }
    h = max(h, .16 * smoothstep(.7, 2., r)) + flood * (.4 + wob);
  } else if (kind == 4) { // liquid
    vec2 q = p * vec2(.85, .8) + seed;
    q += .75 * vec2(noise(q * 1.2 + t * .1), noise(q * 1.2 - t * .08 + 9.));
    float n = noise(q * 1.7);
    float w = .5 + .5 * cos(n * 15. + t * .3);
    h = env * (.12 + 1.05 * w);
  } else if (kind == 5) { // plumes
    float x = p.x * 1.3 + .7 * noise(p * vec2(.6, 1.1) + t * .1) + .35 * v;
    float w = .5 + .5 * cos(x * 8. + seed + t * .25);
    float lift = noise(vec2(x * 2. + seed, t * .15));
    h = env * (.1 + 1.15 * w * smoothstep(0., .7, env + .5 * lift - .1));
  } else { // glow
    float side = lag > 0. ? 1. : -1.; vec2 q = p - vec2(side * (.34 + .1 * sin(t * .4)), .03 * a + side * .2 + .08 * cos(t * .33));
    h = .4 * exp(-dot(q, q) * 1.5) + .34 * exp(-dot(p - vec2(-.9 * side, a * .95), p - vec2(-.9 * side, a * .95)) * .9) * look.y;
    h += .3 * exp(-dot(p - vec2(.8 * side, -a), p - vec2(.8 * side, -a)) * 1.) * look.z + flood * .5;
  }
  return h;
}
void main() {
  float a = size.y / size.x;
  vec2 p = (gl_FragCoord.xy / size * 2. - 1.) * vec2(1., a);
  vec2 d = p - touch.xy; // the light bends away from your finger
  p += d * touch.z * .55 * exp(-dot(d, d) * 5.);
  float surge = sin(mixAB * 3.14159);
  p.y -= mixAB * .5;
  float edge = mixAB * 2.6 - 1.3, line = p.y / a + .35 * (noise(p * 1.4 + time * .3) - .5);
  float flood = .8 * surge * exp(-pow((line - edge) * 1.9, 2.));
  float b = smoothstep(edge + .3, edge - .3, line);
  vec2 gap = vec2(.05, .03) * (1. + 2.2 * surge);
  vec3 c = vec3(0);
  if (b < 1.) c += split(field(lookA, p + gap, a, flood, 0.), field(lookA, p - gap, a, flood, .75), pairA) * (1. - b);
  if (b > 0.) { vec2 q = p + vec2(0, .5); c += split(field(lookB, q + gap, a, flood, 0.), field(lookB, q - gap, a, flood, .75), pairB) * b; }
  c += (hash(gl_FragCoord.xy + fract(time) * 91.) - .5) * .036;
  color = vec4(c, 1.);
}`;

/** Shapes are distance formulas, so they are smooth at any size: there are no polygons. */
const lib = /* glsl */ `
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * h * k / 6.; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float cap(vec3 p, vec3 a, vec3 b, float r) { vec3 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r; }
float cone(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 ba = b - a, pa = p - a; float l2 = dot(ba, ba), rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1. / l2;
  float y = dot(pa, ba), z = y - l2; vec3 q = pa * l2 - ba * y; float x2 = dot(q, q), y2 = y * y * l2, z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float ring(vec3 p, float R, float r) { return length(vec2(length(p.xy) - R, p.z)) - r; }
float disc(vec3 p, float R, float h, float r) { vec2 d = vec2(length(p.xy) - R, abs(p.z) - h) + r; return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - r; }
float link(vec3 p, float le, float R, float r) { vec3 q = vec3(p.x, max(abs(p.y) - le, 0.), p.z); return length(vec2(length(q.xy) - R, q.z)) - r; }
float dot2(vec3 v) { return dot(v, v); }
float tri(vec3 p, vec3 a, vec3 b, vec3 c) {
  vec3 ba = b - a, pa = p - a, cb = c - b, pb = p - b, ac = a - c, pc = p - c, n = cross(ba, ac);
  return sqrt(sign(dot(cross(ba, n), pa)) + sign(dot(cross(cb, n), pb)) + sign(dot(cross(ac, n), pc)) < 2.
    ? min(min(dot2(ba * clamp(dot(ba, pa) / dot2(ba), 0., 1.) - pa), dot2(cb * clamp(dot(cb, pb) / dot2(cb), 0., 1.) - pb)), dot2(ac * clamp(dot(ac, pc) / dot2(ac), 0., 1.) - pc))
    : dot(n, pa) * dot(n, pa) / dot2(n));
}`;

const SHAPES: Record<Charm, string> = {
  heart: `p.y -= .08; p /= .86; return (dot(p * p, vec3(1., 1., 1.75)) - 1. - pow(p.x * p.x + .012 + .09 * p.z * p.z, .3333) * p.y) * .27 / max(1., length(p));`,
  moon: `p.xy *= mat2(.94, .34, -.34, .94); float m = smax(length(p) - .92, -(length(p - vec3(.52, .2, 0)) - .74), .12);
    m = smax(m, abs(p.z) - .44, .3); vec3 q = p - vec3(.5, .2, 0); return min(m, length(q / vec3(1., 1., .8)) - .17);`,
  flame: `p.x += .13 * sin(p.y * 3.2 + 1.); p.z *= 1.15;
    float f = cone(p, vec3(0, -.42, 0), vec3(.05, .93, 0), .55, .03); f = smin(f, cone(p, vec3(-.32, -.35, 0), vec3(-.55, .42, 0), .32, .03), .18);
    f = smin(f, cone(p, vec3(.3, -.4, 0), vec3(.56, .18, 0), .32, .03), .18); return smax(f, -cone(p - vec3(0, 0, .5), vec3(0, -.52, 0), vec3(.03, .12, 0), .24, .02), .1) * .85;`,
  bubble: `float b = box(p - vec3(0, .1, 0), vec3(.98, .7, .34), .34); b = smin(b, cone(p, vec3(-.35, -.4, 0), vec3(-.68, -.95, 0), .24, .05), .2);
    vec3 q = p - vec3(0, .1, .36); q.x = abs(q.x) < .2 ? q.x : abs(q.x) - .42; return smax(b, -(length(q) - .13), .06);`,
  loupe: `p.xy *= mat2(.72, .69, -.69, .72); p.y -= .22; float r = ring(p, .56, .13); r = min(r, length(p * vec3(1., 1., 3.4)) / 1.9 - .285);
    return smin(r, cap(p, vec3(0, -.8, 0), vec3(0, -1.28, 0), .15), .1) * .9;`,
  plane: `p.xy *= mat2(.92, .38, -.38, .92); vec3 n = vec3(1.05, .1, 0), t = vec3(-.95, .28, 0);
    float w = min(tri(p, n, vec3(-.85, .5, .62), t * vec3(1, .3, 1)), tri(p, n, vec3(-.85, .5, -.62), t * vec3(1, .3, 1))); return smin(w, tri(p, n, t * vec3(1, .3, 1), vec3(-.55, -.42, 0)), .05) - .075;`,
  bookmark: `float b = box(p, vec3(.62, .95, .26), .2); vec3 q = p + vec3(0, 1.02, 0); float v = (abs(q.x) * .85 + q.y - .56) * .76; return smax(b, -v, .12) * .9;`,
  bolt: `float a = tri(p, vec3(.28, 1., 0), vec3(-.55, -.1, 0), vec3(.16, -.02, 0)), b = tri(p, vec3(-.28, -1., 0), vec3(.55, .1, 0), vec3(-.16, .02, 0)); return smin(a, b, .12) - .15;`,
  clock: `float b = disc(p, .72, .27, .16); b = smax(b, -disc(p - vec3(0, 0, .3), .54, .1, .05), .04);
    b = min(b, cap(p, vec3(0, 0, .2), vec3(0, .36, .2), .05)); b = min(b, cap(p, vec3(0, 0, .2), vec3(.24, -.12, .2), .05));
    vec3 q = vec3(abs(p.x), p.yz); b = min(b, smax(length(q - vec3(.5, .72, 0)) - .27, -dot(q - vec3(.44, .64, 0), normalize(vec3(.5, .72, 0))), .05)); b = smin(b, cap(q, vec3(.4, -.6, 0), vec3(.56, -.88, 0), .08), .08);
    return min(b, cap(p, vec3(0, .7, 0), vec3(0, .98, 0), .07));`,
  chain: `p.xy *= mat2(.72, .69, -.69, .72); return min(link(p - vec3(0, .48, 0), .2, .3, .125), link((p + vec3(0, .42, 0)).zyx, .2, .3, .125));`,
};

export const charmVert = `#version 300 es
in vec2 corner; uniform vec4 spot; out vec2 uv; void main() { uv = corner * 1.42; gl_Position = vec4(spot.xy + corner * spot.zw, 0., 1.); }`;

/** Liquid chrome lit by the story's two colours, with a white lamp above. */
export const charmFrag = (charm: Charm) => `${common}
in vec2 uv; uniform mat3 turn; uniform float time; uniform float fade; uniform vec3 pair[3]; out vec4 color; ${lib}
float map(vec3 p) { ${SHAPES[charm]} }
vec3 room(vec3 d) {
  float w = noise(d.xy * 2.1 + time * .12) * .7;
  vec3 A = pair[1], B = pair[2], c = B * .05;
  c += B * smoothstep(.0, .55, sin(d.y * 4.2 + d.x * 1.3 + w * 3. + .6)) * .85;
  c = mix(c, vec3(1.), smoothstep(.5, 1.05, dot(d, normalize(vec3(-.45, .75, .6))) + w * .2) * .9);
  c = mix(c, A, smoothstep(.4, .85, dot(d, normalize(vec3(.95, -.2, .25))) + w * .25));
  c = mix(c, A * vec3(.25, .3, .75) + vec3(0., 0., .12), smoothstep(.45, .9, dot(d, normalize(vec3(-.2, -.95, .25))) + w * .2));
  c = mix(c, mix(B, vec3(1.), .25), smoothstep(.55, .92, dot(d, normalize(vec3(-.95, .05, .15)))));
  c *= 1. - .7 * smoothstep(.3, 0., abs(d.y * .8 + d.x * .35 - .1 + w * .3));
  return c + smoothstep(.975, .995, dot(d, normalize(vec3(-.4, .62, .68)))) * 1.6;
}
void main() {
  vec3 o = vec3(uv, 3.), dir = vec3(0, 0, -1); // no perspective: reads like an icon
  o = turn * o; dir = turn * dir;
  float t = 1.2, d = 1., near = 1.;
  for (int i = 0; i < 64; i++) { d = map(o + dir * t); near = min(near, d); if (d < .002 || t > 4.8) break; t += d * .92; }
  float soft = fwidth(uv.x) * 1.6, cover = d < .004 ? 1. : 1. - smoothstep(0., soft, near);
  if (cover <= 0.) discard;
  vec3 p = o + dir * min(t, 4.8); vec2 e = vec2(.004, -.004);
  vec3 n = normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
  float ao = clamp(map(p + n * .16) / .16, 0., 1.);
  vec3 N = normalize(n * turn + .3 * p * turn), R = reflect(vec3(0, 0, -1), N); // lights stay put while the charm turns
  float rim = pow(1. - clamp(N.z, 0., 1.), 3.);
  vec3 c = room(R) * (.35 + .65 * ao) + pair[2] * .05 * ao;
  c = mix(c, N.x > 0. ? pair[1] : pair[2], rim * .7);
  c += (hash(gl_FragCoord.xy) - .5) * .05;
  c = c / (1. + max(0., max(c.r, max(c.g, c.b)) - 1.));
  color = vec4(pow(max(c, 0.), vec3(.8)), 1.) * cover * fade;
}`;

/** A made-up cover for a video, because exports hold no pictures. The same video always gets the same one. */
export const artFrag = `${common}
uniform vec2 size; uniform float seed; uniform vec3 pair[3]; out vec4 color;
void main() {
  vec2 p = (gl_FragCoord.xy / size * 2. - 1.) * vec2(1., size.y / size.x) + seed * 3.7;
  float kind = floor(fract(seed * 5.31) * 3.), h[2];
  for (int i = 0; i < 2; i++) {
    vec2 o = p + (i == 0 ? .1 : -.1), q = o + .9 * vec2(noise(o * .9 + 3.), noise(o * .9 + 8.));
    if (kind < 1.) h[i] = .5 + .5 * cos(length((q - seed * 3.7 - .8) * vec2(1., .7)) * 3.6);
    else if (kind < 2.) h[i] = .5 + .5 * cos(noise(q * .9) * 8.);
    else h[i] = .5 + .5 * cos(q.x * 3. + q.y * 1.4 + 2. * noise(q));
  }
  color = vec4(split(h[0], h[1], pair) + (hash(gl_FragCoord.xy) - .5) * .05, 1.);
}`;
