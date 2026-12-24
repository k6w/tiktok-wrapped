import { artFrag, charmFrag, charmVert, FIELDS, fieldFrag, fullVert, type Field } from './shaders';
import { CHARMS, type Charm } from './stats';

export type ThemeName = 'classic' | 'mint' | 'sun' | 'dusk' | 'rose';
/** Ground, then two lights that add up to white. */
export const THEMES: Record<ThemeName, readonly [ground: string, a: string, b: string]> = {
  classic: ['#050506', '#1fe6e4', '#ff2450'],
  mint: ['#040605', '#1fe08a', '#f01fd0'],
  sun: ['#060504', '#1f8cff', '#ff6a1a'],
  dusk: ['#050507', '#5a4bff', '#ffb01a'],
  rose: ['#060405', '#10c4b0', '#ff3f86'],
};

export interface Placed { charm: Charm; x: number; y: number; size: number; tilt?: number }
export interface Look { theme: ThemeName; field: Field; top: number; bottom: number; seed: number; charms: Placed[] }

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const pairs = Object.fromEntries(Object.entries(THEMES).map(([k, t]) => [k, new Float32Array(t.flatMap(rgb))])) as Record<ThemeName, Float32Array>;
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

class Program {
  readonly id: WebGLProgram;
  private at = new Map<string, WebGLUniformLocation | null>();
  constructor(private gl: WebGL2RenderingContext, private vert: string, private frag: string) {
    this.id = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code);
      gl.compileShader(s);
      gl.attachShader(this.id, s);
    }
    gl.bindAttribLocation(this.id, 0, 'corner');
    gl.linkProgram(this.id);
  }
  check() {
    const { gl, id } = this;
    if (gl.getProgramParameter(id, gl.LINK_STATUS) || gl.isContextLost()) return;
    throw new Error(`Shader: ${gl.getProgramInfoLog(id)} ${gl.getAttachedShaders(id)!.map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
  }
  u(name: string) {
    if (!this.at.has(name)) this.at.set(name, this.gl.getUniformLocation(this.id, name));
    return this.at.get(name)!;
  }
}

/** Draws the light and the charms behind the words, and keeps track of where you are in the feed. */
export class Stage {
  at = 0;
  target = 0;
  held = false;
  /** Extra turn on the charms, from sideways drags. */
  spin = 0;
  onFrame: (at: number) => void = () => {};

  private gl: WebGL2RenderingContext;
  private field!: Program;
  private art!: Program;
  private charms = new Map<Charm, Program>();
  private speed = 0;
  private spinSpeed = 0;
  private time = 20;
  private last = 0;
  private touch = { x: 0, y: 0, z: 0, to: 0 };
  private sharp = Math.min(devicePixelRatio, 2);
  private frames = 0;
  private slow = 0;
  private loop = 0;

  constructor(private canvas: HTMLCanvasElement, private looks: Look[], private calm: boolean) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.build();
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); // frames go on: they also move the words
    canvas.addEventListener('webglcontextrestored', () => this.build());
  }

  private build() {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3, -1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.field = new Program(gl, fullVert, fieldFrag);
    this.art = new Program(gl, fullVert, artFrag);
    this.charms.clear();
    for (const charm of CHARMS) this.charms.set(charm, new Program(gl, charmVert, charmFrag(charm)));
  }

  /** Waits for the graphics driver without freezing the page, then draws everything once so nothing stutters later. */
  async ready() {
    const { gl } = this, all = [this.field, this.art, ...this.charms.values()], parallel = gl.getExtension('KHR_parallel_shader_compile');
    if (parallel) for (const p of all) while (!gl.isContextLost() && !gl.getProgramParameter(p.id, parallel.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 16));
    all.forEach((p) => p.check());
    this.resize();
    this.warm();
  }

  /** Draws each charm once, so none of them stutters the first time. */
  private warm() { this.looks.forEach((l, i) => l.charms.length && this.draw(i, this.canvas.width, this.canvas.height)); }

  /** Swaps in another story. */
  show(looks: Look[]) { this.looks = looks; this.jump(0); }

  start() {
    this.last = performance.now();
    const tick = (now: number) => { this.loop = requestAnimationFrame(tick); this.frame(now); };
    this.loop = requestAnimationFrame(tick);
  }

  resize() {
    const w = Math.round(this.canvas.clientWidth * this.sharp), h = Math.round(this.canvas.clientHeight * this.sharp);
    if (w && h && (this.canvas.width !== w || this.canvas.height !== h)) { this.canvas.width = w; this.canvas.height = h; }
  }

  /** x and y from -1 to 1. */
  press(x: number, y: number, down: boolean) {
    this.touch.x = x;
    this.touch.y = y * (this.canvas.height / this.canvas.width);
    this.touch.to = down ? 1 : 0;
  }
  twist(by: number) { this.spinSpeed += by; }
  jump(to: number) { this.at = this.target = to; this.speed = 0; }

  private frame(now: number) {
    const raw = (now - this.last) / 1000, dt = Math.min(0.05, raw);
    this.last = now;
    if (raw < 0.25) { // lower the resolution when the device can't keep up
      this.frames++;
      if (raw > 0.024) this.slow++;
      if (this.frames >= 60) {
        if (this.slow > 36 && this.sharp > 1) { this.sharp = Math.max(1, this.sharp - 0.25); this.resize(); }
        this.frames = this.slow = 0;
      }
    }
    if (this.held) this.speed = 0;
    else if (this.calm) this.at = this.target;
    else for (let i = 0; i < 4; i++) {
      this.speed += ((this.target - this.at) * 60 - this.speed * 15.5) * (dt / 4);
      this.at += this.speed * (dt / 4);
      if (Math.abs(this.target - this.at) < 1e-4 && Math.abs(this.speed) < 1e-3) { this.at = this.target; this.speed = 0; }
    }
    this.at = Math.min(this.looks.length - 0.75, Math.max(-0.25, this.at));
    this.spinSpeed *= Math.exp(-dt * 2.2);
    this.spin += this.spinSpeed * dt;
    this.spin -= this.spin * (1 - Math.exp(-dt * 0.8));
    this.touch.z += (this.touch.to - this.touch.z) * (1 - Math.exp(-dt * 7));
    if (!this.calm) this.time += dt;
    this.draw(this.at, this.canvas.width, this.canvas.height);
    this.onFrame(this.at);
  }

  private draw(at: number, w: number, h: number) {
    const { gl, looks, time } = this, i = Math.max(0, Math.min(looks.length - 1, Math.floor(at))), f = i === looks.length - 1 ? 0 : Math.max(0, at - i);
    const a = looks[i]!, b = looks[Math.min(looks.length - 1, i + 1)]!, F = this.field;
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(F.id);
    gl.uniform2f(F.u('size'), w, h);
    gl.uniform1f(F.u('time'), time);
    gl.uniform1f(F.u('mixAB'), smooth(f));
    gl.uniform3f(F.u('touch'), this.touch.x, this.touch.y, this.touch.z);
    for (const [n, l] of [['A', a], ['B', b]] as const) {
      gl.uniform3fv(F.u(`pair${n}[0]`), pairs[l.theme]);
      gl.uniform4f(F.u(`look${n}`), FIELDS.indexOf(l.field), l.top, l.bottom, l.seed);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    for (const k of [i, i + 1]) {
      const off = k - at, show = smooth(1.15 - Math.abs(off) * 1.7);
      if (show <= 0 || !looks[k]) continue;
      looks[k]!.charms.forEach((c, n) => {
        const P = this.charms.get(c.charm)!, one = looks[k]!.charms.length === 1, grow = 0.55 + 0.45 * show;
        const sx = c.size * grow, sy = (sx * w) / h, bob = this.calm ? 0 : Math.sin(time * 1.1 + n * 2) * 0.012;
        const yaw = (one ? Math.sin(time * 0.6) * 0.5 : Math.sin(time * 0.5 + n * 1.9) * 0.4) + off * 3.2 + this.spin * (n % 2 ? -1 : 1);
        const tip = 0.16 + Math.sin(time * 0.43 + n) * 0.12, roll = (c.tilt ?? 0) + Math.sin(time * 0.37 + n * 2.3) * 0.06;
        const [cy, sny, cx, snx, cz, snz] = [Math.cos(yaw), Math.sin(yaw), Math.cos(tip), Math.sin(tip), Math.cos(roll), Math.sin(roll)];
        gl.useProgram(P.id);
        gl.uniform4f(P.u('spot'), c.x, c.y + bob - off * 1.5, sx, sy);
        gl.uniform1f(P.u('time'), time);
        gl.uniform1f(P.u('fade'), show);
        gl.uniform3fv(P.u('pair[0]'), pairs[looks[k]!.theme]);
        // roll, then tip, then yaw (columns)
        gl.uniformMatrix3fv(P.u('turn'), false, [
          cy * cz + sny * snx * snz, cx * snz, -sny * cz + cy * snx * snz,
          -cy * snz + sny * snx * cz, cx * cz, sny * snz + cy * snx * cz,
          sny * cx, -snx, cy * cx,
        ]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 3, 4);
      });
    }
  }

  /** Paints a cover into a normal canvas. */
  paint(target: HTMLCanvasElement, seed: number, theme: ThemeName) {
    const { gl, art } = this, { width: w, height: h } = target;
    this.canvas.width = Math.max(this.canvas.width, w);
    this.canvas.height = Math.max(this.canvas.height, h);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(art.id);
    gl.uniform2f(art.u('size'), w, h);
    gl.uniform1f(art.u('seed'), seed);
    gl.uniform3fv(art.u('pair[0]'), pairs[theme]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    target.getContext('2d')!.drawImage(this.canvas, 0, this.canvas.height - h, w, h, 0, 0, w, h);
    this.resize();
  }

  /** One story's background as a picture. */
  picture(index: number, w: number, h: number): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = this.canvas.width = w;
    out.height = this.canvas.height = h;
    this.draw(index, w, h);
    out.getContext('2d')!.drawImage(this.canvas, 0, 0);
    this.resize();
    this.draw(this.at, this.canvas.width, this.canvas.height);
    return out;
  }

  stop() { cancelAnimationFrame(this.loop); }
}
