/** Reads the pieces of an answer while the model is still writing them: each one is handed on as soon as it is whole. */
export class PieceReader {
  private text = "";
  private at = 0;
  private depth = 0;
  private quoted = false;
  private escaped = false;
  private list = -1;
  private from = -1;
  private readonly key: string;
  constructor(key = "pieces") { this.key = key; }

  push(more: string): unknown[] {
    this.text += more;
    const out: unknown[] = [];
    for (; this.at < this.text.length; this.at++) {
      const c = this.text[this.at]!;
      if (this.quoted) { if (this.escaped) this.escaped = false; else if (c === "\\") this.escaped = true; else if (c === '"') this.quoted = false; continue; }
      if (c === '"') this.quoted = true;
      else if (c === "[" || c === "{") {
        this.depth++;
        if (c === "[" && this.list < 0 && this.depth === 2 && new RegExp(`"${this.key}"\\s*:\\s*$`).test(this.text.slice(0, this.at))) this.list = this.depth;
        else if (c === "{" && this.list > 0 && this.depth === this.list + 1) this.from = this.at;
      } else if (c === "]" || c === "}") {
        if (c === "}" && this.from >= 0 && this.depth === this.list + 1) {
          try { out.push(JSON.parse(this.text.slice(this.from, this.at + 1))); } catch { /* the whole reply is read again at its end */ }
          this.from = -1;
        }
        if (c === "]" && this.depth === this.list) this.list = 0;
        this.depth--;
      }
    }
    return out;
  }
}
