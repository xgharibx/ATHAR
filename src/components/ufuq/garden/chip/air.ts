/**
 * The wind as the graphics chip is told of it. The meadow works out, for each row of the
 * grass, how far the air has pushed it at every few points across, and how hard it blows there
 * (meadow.ts). The chip reads these numbers for every blade and every flower of the row, and
 * bends each by itself.
 */

/** Two places across to each of these, a push and a gust for each place. A chip has room for at least 128. */
export const AIR = 64;

/** `airAt(x)`: the push (−0.2 … 1.2) and the gust (0 … 1) at this place across the page. */
export const AIR_SHADER = `
uniform vec4 air[${AIR}];
uniform vec3 across;
vec2 airOf(float i) {
  vec4 v = air[int(floor(i * 0.5))];
  return mod(i, 2.0) < 0.5 ? v.xy : v.zw;
}
vec2 airAt(float x) {
  float at = clamp((x + across.x) * across.y, 0.0, across.z), i = floor(at);
  return mix(airOf(i), airOf(i + 1.0), at - i);
}`;

export type AirRow = { pos: Float32Array; gust: Float32Array };

/** Rows wider than there is room for are told at every second place, or every third. */
export class Air {
  private readonly told = new Float32Array(AIR * 4);
  private wide = 0;

  /** `column`: how far apart the row's places are; `edge`: how far off the page the first one lies. */
  constructor(private readonly gl: WebGLRenderingContext, private readonly column: number, private readonly edge: number) {}

  tell(un: Record<string, WebGLUniformLocation>, row: AirRow) {
    const { gl, told } = this;
    const many = row.pos.length;
    const step = Math.ceil(many / (AIR * 2));
    const places = Math.floor((many - 1) / step) + 1;
    for (let i = 0; i < places; i++) {
      told[i * 2] = row.pos[i * step]!;
      told[i * 2 + 1] = row.gust[i * step]!;
    }
    gl.uniform4fv(un.air!, told);
    if (this.wide === many) return;
    this.wide = many;
    gl.uniform3f(un.across!, this.edge, 1 / (this.column * step), places - 1.01);
  }
}
