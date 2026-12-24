/** Small programs for the graphics chip: how one is built, the names its numbers are given by, and how those of a buffer are laid out. */
export type Program = { program: WebGLProgram; un: Record<string, WebGLUniformLocation> };

/**
 * A program, its attributes in the places given by their order. The chip compiles it in its
 * own time: it is only asked about when `ready` is first called, because the asking is what
 * holds the page up.
 */
export class Recipe {
  private built: WebGLProgram;
  private known: Program | null = null;

  constructor(private readonly gl: WebGLRenderingContext, vertex: string, fragment: string, attributes: readonly string[]) {
    const program = gl.createProgram()!;
    attributes.forEach((name, i) => gl.bindAttribLocation(program, i, name));
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    this.built = program;
  }

  /** Throws where this chip cannot run it. */
  get ready(): Program {
    if (this.known) return this.known;
    const { gl, built } = this;
    if (!gl.getProgramParameter(built, gl.LINK_STATUS)) {
      const why = gl.getAttachedShaders(built)?.map((s) => gl.getShaderInfoLog(s)).join(" ");
      throw new Error(gl.getProgramInfoLog(built) || why || "garden shader");
    }
    const un: Program["un"] = {};
    for (let i = gl.getProgramParameter(built, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name } = gl.getActiveUniform(built, i)!;
      un[name.replace(/\[0\]$/, "")] = gl.getUniformLocation(built, name)!;
    }
    return (this.known = { program: built, un });
  }
}

type Benches = { createVertexArrayOES(): WebGLVertexArrayObject; bindVertexArrayOES(a: WebGLVertexArrayObject | null): void; deleteVertexArrayOES(a: WebGLVertexArrayObject): void };
const known = new WeakMap<WebGLRenderingContext, Benches | null>();
function benches(gl: WebGLRenderingContext): Benches | null {
  let b = known.get(gl);
  if (b === undefined) known.set(gl, (b = gl.getExtension("OES_vertex_array_object") as Benches | null));
  return b;
}

/**
 * How the numbers of a buffer are laid out for a program. Said once, the chip remembers it: a garden of sixteen rows of grass
 * and as many of flowers would otherwise repeat a dozen words for each of them in every picture. An older chip is told each time.
 */
export class Layout {
  private kept: WebGLVertexArrayObject | null = null;

  constructor(private readonly gl: WebGLRenderingContext, private readonly say: () => void) {}

  use() {
    const b = benches(this.gl);
    if (!b) {
      this.say();
      return;
    }
    if (this.kept) {
      b.bindVertexArrayOES(this.kept);
      return;
    }
    this.kept = b.createVertexArrayOES();
    b.bindVertexArrayOES(this.kept);
    this.say();
  }

  drop() {
    if (this.kept) benches(this.gl)?.deleteVertexArrayOES(this.kept);
    this.kept = null;
  }

  /** No remembered layout is in use: what is said now is said for the moment. */
  static none(gl: WebGLRenderingContext) {
    benches(gl)?.bindVertexArrayOES(null);
  }
}
