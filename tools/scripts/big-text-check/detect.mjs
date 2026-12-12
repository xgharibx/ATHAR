/**
 * Runs inside a page: what a big font size or a narrow screen breaks there.
 * Returns lists of short descriptions:
 *   offscreen   text running past the screen's edge
 *   clipped     text cut off by a box that hides its overflow
 *   overlap     text drawn over other text
 *   brokenWord  one word split across lines
 *   squeezed    a column so narrow it holds about a word a line
 * and docOverflow, how far the page scrolls sideways (px).
 * Kept free of imports: it is sent to the page as source (Function#toString).
 */
export function detect() {
  const W = innerWidth;
  const H = innerHeight;
  const vis = (el) => (el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true);
  const path = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      const c = typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
      parts.unshift(e.tagName.toLowerCase() + c);
    }
    return parts.join(">");
  };
  const items = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let n;
  while ((n = walker.nextNode())) {
    const t = n.textContent.replace(/\s+/g, " ").trim();
    if (!t) continue;
    const el = n.parentElement;
    if (!el || !vis(el) || el.closest("script,style,noscript,[inert],.sr-only,.q2-sr")) continue;
    range.selectNodeContents(n);
    const rs = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    if (!rs.length) continue;
    let clip = { left: -1e9, right: 1e9, top: -1e9, bottom: 1e9 };
    let scroller = false;
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.overflowX === "auto" || cs.overflowX === "scroll") scroller = true;
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") {
        const b = e.getBoundingClientRect();
        if (cs.overflowX !== "visible") { clip.left = Math.max(clip.left, b.left); clip.right = Math.min(clip.right, b.right); }
        if (cs.overflowY !== "visible") { clip.top = Math.max(clip.top, b.top); clip.bottom = Math.min(clip.bottom, b.bottom); }
      }
    }
    const seen = rs
      .map((x) => ({ left: Math.max(x.left, clip.left), right: Math.min(x.right, clip.right), top: Math.max(x.top, clip.top), bottom: Math.min(x.bottom, clip.bottom) }))
      .filter((x) => x.right - x.left > 1 && x.bottom - x.top > 1)
      .map((x) => { const pad = (x.bottom - x.top) * 0.22; return { left: x.left, right: x.right, top: x.top + pad, bottom: x.bottom - pad }; });
    const deco = !!el.closest('[aria-hidden="true"]');
    items.push({ el, t: t.slice(0, 40), rs, seen, clip, scroller, deco });
  }
  const out = { offscreen: [], clipped: [], overlap: [], brokenWord: [], squeezed: [] };
  for (const it of items) {
    if (it.deco) continue;
    const left = Math.min(...it.rs.map((r) => r.left));
    const right = Math.max(...it.rs.map((r) => r.right));
    const top = Math.min(...it.rs.map((r) => r.top));
    const bottom = Math.max(...it.rs.map((r) => r.bottom));
    if (bottom < 0 || top > H * 3) continue;
    if (!it.scroller && (right > W + 2 || left < -2)) out.offscreen.push(`${it.t} @ ${path(it.el)}`);
    if (!it.scroller && it.seen.length && (right > it.clip.right + 2 || left < it.clip.left - 2)) out.clipped.push(`${it.t} @ ${path(it.el)}`);
    const words = it.t.split(" ").filter(Boolean);
    const rows = new Set(it.rs.map((r) => Math.round(r.top / 4))).size;
    if (words.length === 1 && it.t.length > 2 && rows > 1) out.brokenWord.push(`${it.t} @ ${path(it.el)}`);
    if (words.length >= 3 && rows >= Math.max(3, words.length * 0.8)) out.squeezed.push(`${it.t} @ ${path(it.el)}`);
  }
  const near = items.filter((it) => it.seen.length && it.seen[0].top < H * 2 && !it.deco);
  const inter = (a, b) => {
    const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return x > 0 && y > 0 ? x * y : 0;
  };
  const area = (x) => x.seen.reduce((s, l) => s + (l.right - l.left) * (l.bottom - l.top), 0);
  for (let i = 0; i < near.length; i++) {
    for (let j = i + 1; j < near.length; j++) {
      const a = near[i];
      const b = near[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      let hit = 0;
      for (const la of a.seen) for (const lb of b.seen) hit += inter(la, lb);
      if (hit > 0.3 * Math.min(area(a), area(b))) out.overlap.push(`${a.t} ⨯ ${b.t}`);
    }
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])].slice(0, 25);
  return { ...out, docOverflow: Math.round(document.scrollingElement.scrollWidth - W) };
}
