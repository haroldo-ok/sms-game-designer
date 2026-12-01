/**
 * The TMS9918's colour model, for the targets that have one.
 *
 * Art in a project is drawn against the project's own sixteen-colour
 * palette, which is what the Master System loads. The TMS9918 in the
 * SG-1000, ColecoVision and MSX has a fixed palette instead, and tighter
 * rules about how many colours can sit together, so the same art has to be
 * translated on the way out. This module is that translation, shared by the
 * generator (so the cartridge is right) and the editor (so the preview is).
 */

/** The fixed palette, in RGB. Entry 0 is transparent. */
export const TMS_PALETTE = [
  null, [0, 0, 0], [33, 200, 66], [94, 220, 120],
  [84, 85, 237], [125, 118, 252], [212, 82, 77], [66, 235, 245],
  [252, 85, 84], [255, 121, 120], [212, 193, 84], [230, 206, 128],
  [33, 176, 59], [201, 91, 186], [204, 204, 204], [255, 255, 255],
];

/** SMS colour registers are 00BBGGRR, two bits a channel. */
export function sixBitToRgb(v) {
  return [(v & 3) * 85, ((v >> 2) & 3) * 85, ((v >> 4) & 3) * 85];
}

/** The fixed colour closest to an RGB triple. Never 0: that is transparent. */
export function nearestTms([r, g, b]) {
  let best = 15;
  let bestD = Infinity;
  for (let i = 1; i < 16; i++) {
    const c = TMS_PALETTE[i];
    const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function dist(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

/**
 * One background tile as the TMS9918 can show it.
 *
 * In Graphics II each row of eight pixels gets two colours - a foreground
 * and a background - and a bit per pixel choosing between them. A tile
 * drawn with sixteen colours therefore keeps, on each row, the two fixed
 * colours it uses most; any other pixel on that row takes whichever of the
 * two is closer. Most tile art is two-tone a row already - brick and mortar,
 * grass and soil - and comes through unchanged apart from the palette.
 *
 * Returns eight rows of {bits, fg, bg}: `bits` is eight booleans, true for
 * foreground.
 */
export function tmsTileRows(tile, bgPalette) {
  const pal = bgPalette || [];
  const rows = [];
  for (let y = 0; y < 8; y++) {
    const row = (tile.pixels && tile.pixels[y]) || [];
    const colours = [];
    const counts = {};
    for (let x = 0; x < 8; x++) {
      const c = nearestTms(sixBitToRgb(pal[(row[x] | 0) & 15] | 0));
      colours.push(c);
      counts[c] = (counts[c] || 0) + 1;
    }
    // Most used first; ties go to the lower colour number, so the same row
    // always converts the same way.
    const ranked = Object.keys(counts).map(Number)
        .sort((a, b) => counts[b] - counts[a] || a - b);
    const bg = ranked[0];
    const fg = ranked.length > 1 ? ranked[1] : bg;
    const bits = colours.map((c) => {
      if (c === bg) return false;
      if (c === fg) return true;
      return dist(TMS_PALETTE[c], TMS_PALETTE[fg]) <
        dist(TMS_PALETTE[c], TMS_PALETTE[bg]);
    });
    rows.push({bits, fg, bg});
  }
  return rows;
}

/**
 * A tile as CSS colours, one per pixel, the way the TMS9918 will show it.
 * For the editor's canvases, so a room previews as the console draws it.
 */
export function tmsTileCss(tile, bgPalette) {
  return tmsTileRows(tile, bgPalette).map((row) => row.bits.map((on) =>
    `rgb(${TMS_PALETTE[on ? row.fg : row.bg].join(',')})`));
}
