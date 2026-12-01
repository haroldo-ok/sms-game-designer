#!/usr/bin/env node
/**
 * The pixel editor's tools, and the TMS9918 colour conversion.
 *
 * Both are plain functions over grids of palette indices, so they are tested
 * as that - no canvas, no browser.
 *
 *   node tools/test-pixels.mjs
 */

import {
  flipH, flipV, shift, floodFill, cleared, fitTo, dominantIndex,
} from '../src/ir/pixels.js';
import {tmsTileRows, nearestTms, sixBitToRgb, tmsTileCss} from '../src/ir/tms.js';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok    ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL  ${name}`);
    console.log(`        ${e.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const grid = (rows) => rows.map((r) => r.split('').map(Number));
const show = (px) => px.map((r) => r.join('')).join('/');

console.log('\npixel tools');

const art = grid(['1200', '0300', '0040', '0005']);

test('flips mirror the grid and leave the original alone', () => {
  assert(show(flipH(art)) === '0021/0030/0400/5000', show(flipH(art)));
  assert(show(flipV(art)) === '0005/0040/0300/1200', show(flipV(art)));
  assert(show(art) === '1200/0300/0040/0005', 'the source grid was modified');
  assert(show(flipH(flipH(art))) === show(art), 'two flips are not the identity');
});

test('nudging wraps round the edges and loses nothing', () => {
  assert(show(shift(art, 1, 0)) === '0120/0030/0004/5000', show(shift(art, 1, 0)));
  assert(show(shift(art, 0, -1)) === '0300/0040/0005/1200', show(shift(art, 0, -1)));
  let px = art;
  for (let i = 0; i < 4; i++) px = shift(px, 1, 1);
  assert(show(px) === show(art), 'four nudges round a 4x4 grid is not the identity');
});

test('fill stops at other colours and does not leak diagonally', () => {
  const walled = grid(['0010', '0010', '1110', '0000']);
  assert(show(floodFill(walled, 0, 0, 7)) === '7710/7710/1110/0000',
      show(floodFill(walled, 0, 0, 7)));
  // A diagonal gap is not a gap.
  const diagonal = grid(['010', '100', '000']);
  assert(show(floodFill(diagonal, 0, 0, 7)) === '710/100/000',
      show(floodFill(diagonal, 0, 0, 7)));
});

test('filling with the colour already there, or off the grid, changes nothing', () => {
  assert(show(floodFill(art, 3, 0, 0)) === show(art), 'same colour');
  assert(show(floodFill(art, 9, 9, 7)) === show(art), 'outside');
  assert(show(floodFill(art, -1, 0, 7)) === show(art), 'negative');
});

test('clear keeps the size', () => {
  assert(show(cleared(art)) === '0000/0000/0000/0000', show(cleared(art)));
});

test('a pasted frame is cropped or padded to fit', () => {
  assert(show(fitTo(art, 2, 2)) === '12/03', show(fitTo(art, 2, 2)));
  assert(show(fitTo(art, 5, 5)) === '12000/03000/00400/00050/00000',
      show(fitTo(art, 5, 5)));
});

test('the dominant colour ignores transparency', () => {
  assert(dominantIndex(grid(['0000', '0220', '0230', '0000'])) === 2, 'most used');
  assert(dominantIndex(grid(['00', '00'])) === 0, 'an empty frame has none');
});

console.log('\nTMS9918 colour');

// A background palette: black, white, red, green, blue.
const pal = [0x00, 0x3F, 0x03, 0x0C, 0x30];

test('SMS colours map to the nearest fixed colour, never to transparent', () => {
  assert(nearestTms(sixBitToRgb(0x00)) === 1, 'black is not black');
  assert(nearestTms(sixBitToRgb(0x3F)) === 15, 'white is not white');
  for (let v = 0; v < 64; v++) {
    assert(nearestTms(sixBitToRgb(v)) !== 0, `colour ${v} became transparent`);
  }
});

test('a two-colour row keeps both colours exactly', () => {
  const tile = {pixels: Array.from({length: 8}, () => [1, 1, 0, 0, 0, 0, 0, 1])};
  const rows = tmsTileRows(tile, pal);
  assert(rows.length === 8, `${rows.length} rows`);
  rows.forEach((r) => {
    assert(r.bg === 1 && r.fg === 15, `bg ${r.bg} fg ${r.fg}`);
    assert(r.bits.map((b) => (b ? 1 : 0)).join('') === '11000001',
        r.bits.map((b) => (b ? 1 : 0)).join(''));
  });
});

test('a row with more colours keeps its two most used', () => {
  // Four black, three white, one red: red has to become one of the others.
  const tile = {pixels: Array.from({length: 8}, () => [0, 0, 0, 0, 1, 1, 1, 2])};
  const [row] = tmsTileRows(tile, pal);
  assert(row.bg === 1 && row.fg === 15, `kept bg ${row.bg} and fg ${row.fg}`);
  const css = tmsTileCss(tile, pal)[0];
  assert(new Set(css).size === 2, `a row is drawn in ${new Set(css).size} colours`);
});

test('a single-colour row has no stray foreground', () => {
  const tile = {pixels: Array.from({length: 8}, () => new Array(8).fill(3))};
  tmsTileRows(tile, pal).forEach((r) => {
    assert(r.fg === r.bg && r.bits.every((b) => !b), 'a flat row grew a pattern');
  });
});

test('each row chooses its own colours', () => {
  const pixels = Array.from({length: 8}, (_, y) =>
    (y < 4 ? [2, 2, 2, 2, 0, 0, 0, 0] : [4, 4, 4, 4, 4, 0, 0, 0]));
  const rows = tmsTileRows({pixels}, pal);
  assert(rows[0].fg !== rows[7].fg || rows[0].bg !== rows[7].bg,
      'the top and bottom halves were given the same pair');
});

test('a missing or short tile converts instead of throwing', () => {
  assert(tmsTileRows({}, pal).length === 8, 'no pixels');
  assert(tmsTileRows({pixels: [[1, 2]]}, undefined).length === 8, 'no palette');
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
