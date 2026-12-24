/**
 * Confetti on the graphics chip. A burst is worked out once, as it is thrown: where each piece
 * starts, how fast and which way. From then on the chip knows where every piece is at any
 * moment, and the page only tells it the time.
 *
 * canvas-confetti, which this stands in for, draws every piece anew as an outline of its own
 * for each picture, on the same thread that scrolls the page; and it moves them by a step for
 * each picture, not by the clock, so on a phone that was held up they fell in slow motion.
 * The options and the way the pieces fly are its own.
 */
const VERTEX = `precision highp float;
attribute vec4 a, b;
attribute vec4 c;
attribute vec2 d;
uniform vec2 size;
uniform vec4 burst;
uniform vec4 fall;
varying vec4 colour;
varying vec3 round1;
void main() {
  // Sixty steps to a second, whatever the screen does.
  float n = fall.x, decay = burst.x;
  float way = b.x * (1.0 - pow(decay, n)) / (1.0 - decay);
  vec2 p = a.xy + vec2(cos(a.z), sin(a.z)) * way + vec2(burst.z, burst.y * 3.0) * n;
  float wobble = b.y + b.z * n, tilt = b.w + 0.1 * n, k = 10.0 * burst.w;
  vec2 turn = k * vec2(cos(wobble), sin(wobble)), lean = 2.5 * vec2(cos(tilt), sin(tilt));
  vec2 q;
  if (a.w > 0.5) {
    // A round piece: an ellipse that turns over as it falls.
    float r = 0.31416 * wobble, s = sin(r), o = cos(r);
    vec2 e = d * (abs(turn) * 0.6 + 0.35);
    q = vec2(e.x * o - e.y * s, e.x * s + e.y * o);
    round1 = vec3(d, 1.0);
  } else {
    // A paper one: four corners, each on a swing of its own.
    if (d.x < 0.0 && d.y < 0.0) q = vec2(0.0);
    else if (d.x > 0.0 && d.y < 0.0) q = vec2(turn.x, lean.y);
    else if (d.x > 0.0) q = turn + lean;
    else q = vec2(lean.x, turn.y);
    round1 = vec3(0.0);
  }
  p += q;
  colour = vec4(c.rgb, 1.0) * clamp(1.0 - n / fall.y, 0.0, 1.0);
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;
const FRAGMENT = `precision mediump float;
varying vec4 colour;
varying vec3 round1;
void main() {
  if (round1.z > 0.5 && dot(round1.xy, round1.xy) > 1.0) discard;
  gl_FragColor = colour;
}`;
const COLOURS = ["#26ccff", "#a25afd", "#ff5e7e", "#88ff5a", "#fcff42", "#ffa62d", "#ff36ff"];
/** Steps in a second: the speeds below are counted in them. */
const STEPS = 60;
const WORDS = 14;

type Options = {
  particleCount?: number; angle?: number; spread?: number; startVelocity?: number; decay?: number; gravity?: number; drift?: number;
  ticks?: number; scalar?: number; origin?: { x?: number; y?: number }; colors?: string[]; shapes?: string[];
};
type Burst = { buffer: WebGLBuffer; count: number; at: number; numbers: [number, number, number, number]; ticks: number; done: () => void };
export type Confetti = ((options: Options) => Promise<void>) & { reset: () => void };

const rgb = (c: string) => {
  const h = c.replace(/[^0-9a-f]/gi, "");
  const full = h.length < 6 ? [...h].map((v) => v + v).join("") : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
};

/** Null where the phone has no graphics chip for it. */
export function chipConfetti(canvas: HTMLCanvasElement, now: () => number = () => performance.now()): Confetti | null {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram()!;
  ["a", "b", "c", "d"].forEach((name, i) => gl.bindAttribLocation(program, i, name));
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  let known: Record<"size" | "burst" | "fall", WebGLUniformLocation | null> | null = null;
  let bursts: Burst[] = [];
  let raf = 0;
  let w = 0;
  let h = 0;
  canvas.style.display = "none";

  const measure = () => {
    const wide = document.documentElement.clientWidth || window.innerWidth;
    const high = window.innerHeight;
    if (wide === w && high === h) return;
    [w, h] = [wide, high];
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };
  const end = (which: Burst[]) => {
    for (const b of which) {
      gl.deleteBuffer(b.buffer);
      b.done();
    }
  };
  const rest = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    canvas.style.display = "none";
  };
  const draw = () => {
    raf = 0;
    const t = now();
    const over = bursts.filter((b) => ((t - b.at) / 1000) * STEPS >= b.ticks);
    bursts = bursts.filter((b) => !over.includes(b));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (bursts.length) {
      known ??= { size: gl.getUniformLocation(program, "size"), burst: gl.getUniformLocation(program, "burst"), fall: gl.getUniformLocation(program, "fall") };
      gl.useProgram(program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(known.size, w, h);
      for (const b of bursts) {
        gl.uniform4f(known.burst, ...b.numbers);
        gl.uniform4f(known.fall, Math.max(0, ((t - b.at) / 1000) * STEPS), b.ticks, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.buffer);
        for (const [i, many, from] of [[0, 4, 0], [1, 4, 4], [2, 4, 8], [3, 2, 12]] as const) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, many, gl.FLOAT, false, WORDS * 4, from * 4);
        }
        gl.drawArrays(gl.TRIANGLES, 0, b.count * 6);
      }
      raf = requestAnimationFrame(draw);
    } else rest();
    end(over);
  };
  const reset = () => {
    const were = bursts;
    bursts = [];
    rest();
    end(were);
  };
  canvas.addEventListener("webglcontextlost", reset);

  const fire = (o: Options) => new Promise<void>((done) => {
    if (gl.isContextLost()) return done();
    measure();
    const count = Math.max(0, Math.floor(o.particleCount ?? 50));
    const speed = o.startVelocity ?? 45;
    const spread = ((o.spread ?? 45) * Math.PI) / 180;
    const angle = ((o.angle ?? 90) * Math.PI) / 180;
    const colours = (o.colors ?? COLOURS).map(rgb);
    const shapes = o.shapes ?? ["square", "circle"];
    const x = w * (o.origin?.x ?? 0.5);
    const y = h * (o.origin?.y ?? 0.5);
    const v = new Float32Array(count * 6 * WORDS);
    for (let i = 0; i < count; i++) {
      const shape = shapes[Math.floor(Math.random() * shapes.length)] === "circle" ? 1 : 0;
      const [r, g, b] = colours[i % colours.length]!;
      const piece = [
        x, y, -angle + 0.5 * spread - Math.random() * spread, shape,
        speed * 0.5 + Math.random() * speed, Math.random() * 10, Math.min(0.11, Math.random() * 0.1 + 0.05), (Math.random() * 0.5 + 0.25) * Math.PI,
        r!, g!, b!, 1,
      ];
      [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach((corner, k) => v.set([...piece, ...corner], (i * 6 + k) * WORDS));
    }
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    bursts.push({ buffer, count, at: now(), numbers: [Math.min(0.999, o.decay ?? 0.9), o.gravity ?? 1, o.drift ?? 0, o.scalar ?? 1], ticks: o.ticks ?? 200, done });
    canvas.style.display = "";
    raf ||= requestAnimationFrame(draw);
  });
  return Object.assign(fire, { reset });
}
