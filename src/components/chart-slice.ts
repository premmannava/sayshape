/**
 * One slice of a pie or donut, with rounded corners and a gap of even width
 * beside it, drawn as one path so a fade never shows a seam. The gap is really
 * empty: whatever the chart sits on shows through. Angles are measured clockwise from the top.
 */
export interface SliceShape { cx: number; cy: number; r: number; inner: number; start: number; end: number }

/** Clear space between neighbours, in pixels. */
export const SLICE_GAP = 3;
/** How round a slice's corners get: smaller where the slice is too thin for it. */
const CORNER = 5;
/** The most of a thin slice its gaps may take, so a sliver still shows. */
const GAP_SHARE = 0.35;

export function slicePath(g: CanvasRenderingContext2D, s: SliceShape): void {
  const { cx, cy, r, inner } = s, a0 = s.start - Math.PI / 2, a1 = s.end - Math.PI / 2, angle = a1 - a0;
  g.beginPath();
  if (angle >= Math.PI * 2 - 1e-3) {
    // The whole: nothing beside it to be apart from.
    g.arc(cx, cy, r, a0, a1);
    if (inner) g.arc(cx, cy, inner, a1, a0, true);
    g.closePath();
    return;
  }
  // How far the slice's middle is from its edges, as a share of the radius (all of it from a half on).
  const half = angle >= Math.PI ? 1 : Math.sin(angle / 2);
  const near = inner || r;
  const gap = Math.min(SLICE_GAP / 2, near * half * GAP_SHARE);
  const along = (from: number, off: number) => Math.sqrt(Math.max(0, from * from - off * off));
  const corner = (cxAt: number, radius: number, from: number, to: number) => {
    g.arc(cx + Math.cos(cxAt) * radius, cy + Math.sin(cxAt) * radius, c, from, to);
  };
  let c: number;
  if (inner) {
    const most = half >= 1 ? Infinity : (inner * half - gap) / (1 - half);
    c = Math.max(0, Math.min(CORNER, (r - inner) / 2, most));
    const out = Math.asin(Math.min(1, (gap + c) / (r - c))), within = Math.asin(Math.min(1, (gap + c) / (inner + c)));
    g.arc(cx, cy, r, a0 + out, a1 - out);
    corner(a1 - out, r - c, a1 - out, a1 + Math.PI / 2);
    corner(a1 - within, inner + c, a1 + Math.PI / 2, a1 - within + Math.PI);
    g.arc(cx, cy, inner, a1 - within, a0 + within, true);
    corner(a0 + within, inner + c, a0 + within + Math.PI, a0 + Math.PI * 1.5);
    corner(a0 + out, r - c, a0 - Math.PI / 2, a0 + out);
  } else {
    c = Math.max(0, Math.min(CORNER, (r * half - gap) / (1 + half)));
    const out = Math.asin(Math.min(1, (gap + c) / (r - c)));
    // Where its two edges meet: a little out from the centre, never far, even for a sliver.
    const tip = Math.min(gap / Math.max(1e-6, Math.sin(angle / 2)), r * 0.08), mid = (a0 + a1) / 2;
    g.moveTo(cx + Math.cos(mid) * tip, cy + Math.sin(mid) * tip);
    const d = along(r - c, gap + c);
    g.lineTo(cx + Math.cos(a0) * d - Math.sin(a0) * gap, cy + Math.sin(a0) * d + Math.cos(a0) * gap);
    corner(a0 + out, r - c, a0 - Math.PI / 2, a0 + out);
    g.arc(cx, cy, r, a0 + out, a1 - out);
    corner(a1 - out, r - c, a1 - out, a1 + Math.PI / 2);
  }
  g.closePath();
}
