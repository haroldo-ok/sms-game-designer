/**
 * Operations on a grid of palette indices - a sprite frame or a tile.
 *
 * Each returns a new grid and leaves its argument alone, so the editor can
 * apply the result through Vue's own array methods (and so each one is a
 * single step to undo). Pure, and tested without a canvas.
 */

const copy = (px) => px.map((row) => [...row]);

/** Mirror left to right. */
export function flipH(px) {
  return px.map((row) => [...row].reverse());
}

/** Mirror top to bottom. */
export function flipV(px) {
  return copy(px).reverse();
}

/**
 * Move every pixel by (dx, dy), wrapping round the edges - nudging a sprite
 * a pixel over should never lose the column that fell off.
 */
export function shift(px, dx, dy) {
  const h = px.length;
  const w = h ? px[0].length : 0;
  if (!h || !w) return copy(px);
  return px.map((row, y) => row.map((_, x) =>
    px[(((y - dy) % h) + h) % h][(((x - dx) % w) + w) % w]));
}

/**
 * Flood fill from (x, y) with `colour`: every pixel connected to the start
 * through pixels of the start's colour, edge to edge, not diagonally.
 */
export function floodFill(px, x, y, colour) {
  const out = copy(px);
  const h = out.length;
  const w = h ? out[0].length : 0;
  if (x < 0 || y < 0 || y >= h || x >= w) return out;
  const from = out[y][x];
  if (from === colour) return out;
  const stack = [[x, y]];
  while (stack.length) {
    const [cx, cy] = stack.pop();
    if (cx < 0 || cy < 0 || cy >= h || cx >= w || out[cy][cx] !== from) continue;
    out[cy][cx] = colour;
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  return out;
}

/** A grid of the same size, all one colour. */
export function cleared(px, colour = 0) {
  return px.map((row) => row.map(() => colour));
}

/**
 * Fit a copied grid into a frame of another size: top-left aligned, cropped
 * or padded with colour 0. Pasting a 16x16 frame into an 8x16 actor should
 * give its left half, not an error.
 */
export function fitTo(src, w, h) {
  return Array.from({length: h}, (_, y) =>
    Array.from({length: w}, (_, x) => ((src[y] && src[y][x]) | 0)));
}

/** The colour index used by the most pixels, ignoring 0. 0 if there is none. */
export function dominantIndex(px) {
  const counts = new Array(16).fill(0);
  px.forEach((row) => row.forEach((v) => {
    if (v) counts[v & 15]++;
  }));
  let best = 0;
  for (let i = 1; i < 16; i++) {
    if (counts[i] > counts[best] || (!best && counts[i])) best = i;
  }
  return best;
}
