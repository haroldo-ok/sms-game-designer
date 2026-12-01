/**
 * Sound: the built-in effects and tunes, the shape of authored ones, and
 * everything both the generator and the editor need to know about them.
 *
 * This used to live inside the asset emitter, back when sound was built in
 * and nothing else needed to read it. An editor changes that: the lint has
 * to validate a tune before the compiler sees it, the blocks have to list
 * what exists, and the browser has to be able to play a preview - all from
 * the same description, so that what you hear in the editor is what the
 * cartridge plays.
 *
 * Pure data and arithmetic: no DOM, no Vue, no Node.
 *
 * Effects
 * -------
 * An effect is a short envelope, one step per frame:
 *
 *     {id, name, wave: 'tone' | 'noise', rate, steps: [{hz, vol}]}
 *
 * A tone step is a pitch in Hz and a volume 0..15. A noise effect ignores
 * `hz` and uses `rate` (0 high, 1 medium, 2 low) for the whole effect,
 * because the PSG's noise channel only has three fixed rates.
 *
 * Tunes
 * -----
 * A tune is two voices of tokens in CVBasic's own MUSIC notation:
 *
 *     {id, name, tempo, loop, lead: 'C4W S E4 - ...', bass: 'C4Z S ...'}
 *
 * `C4` is a note, `S` sustains the previous one, `-` is silence, and an
 * instrument letter (W piano, X clarinet, Y flute, Z bass) carries over
 * within a voice until changed. Storing the notation itself, rather than
 * some richer model, keeps the exported source readable and means a tune
 * typed by hand and a tune drawn in the editor are the same thing.
 */

/** Longest effect the editor will make. 48 frames is most of a second. */
export const MAX_SFX_STEPS = 48;
/** Longest tune, in rows. Each row is four bytes of ROM. */
export const MAX_TUNE_ROWS = 256;

const PSG_CLOCK = 3579545 / 32;

/** The PSG divider for a pitch. Shared by the SN76489 and the AY-3-8910. */
export function divider(hz) {
  return Math.max(1, Math.min(1023, Math.round(PSG_CLOCK / hz)));
}

/** A glide from one pitch to another, fading out. */
function sweep(from, to, vol, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const hz = from + ((to - from) * i) / (n - 1);
    out.push({hz: Math.round(hz), vol: Math.max(0, Math.round(vol * (1 - i / n)))});
  }
  return out;
}

/**
 * The five effects every project has.
 *
 * Built in because a beginner needs a shot, a pickup and an explosion long
 * before they need an envelope editor. They are also the starting points
 * the editor offers: nobody designs a sound from silence.
 */
export const BUILTIN_SFX = {
  shoot: {label: 'shoot', wave: 'tone', steps: sweep(1400, 400, 6, 12)},
  pickup: {label: 'pickup', wave: 'tone', steps: [
    {hz: 880, vol: 10}, {hz: 1320, vol: 11}, {hz: 1760, vol: 12},
    {hz: 1760, vol: 6}]},
  explode: {label: 'explosion', wave: 'noise', rate: 0,
    steps: [14, 13, 12, 10, 9, 7, 6, 4, 3, 2, 1].map((vol) => ({hz: 0, vol}))},
  jump: {label: 'jump', wave: 'tone', steps: sweep(300, 900, 5, 8)},
  hurt: {label: 'hurt', wave: 'tone', steps: sweep(500, 90, 7, 16)},
};

export const SFX_ORDER = ['shoot', 'pickup', 'explode', 'jump', 'hurt'];

/**
 * Every effect a project can play, in table order: the built-ins first, so
 * their indices never move, then the project's own.
 */
export function sfxList(project) {
  const out = SFX_ORDER.map((key) => ({
    key, name: BUILTIN_SFX[key].label, builtin: true, ...BUILTIN_SFX[key],
  }));
  ((project && project.sounds) || []).forEach((s) => {
    if (!s || !s.id) return;
    out.push({
      key: s.id, name: s.name || s.id, builtin: false,
      wave: s.wave === 'noise' ? 'noise' : 'tone',
      rate: s.rate | 0,
      steps: Array.isArray(s.steps) ? s.steps.slice(0, MAX_SFX_STEPS) : [],
    });
  });
  return out;
}

/**
 * One effect as the bytes the kernel plays: three a step - divider low,
 * divider high, volume - with bit 7 of the volume byte selecting the noise
 * channel, and a volume byte of 255 ending the effect.
 */
export function sfxBytes(sfx) {
  const bytes = [];
  const noise = sfx.wave === 'noise';
  (sfx.steps || []).forEach((step) => {
    const vol = clamp(step.vol | 0, 0, 15);
    if (noise) {
      // Control 4..6 is white noise at one of the three fixed rates.
      bytes.push(4 + clamp(sfx.rate | 0, 0, 2), 0, 128 | vol);
    } else {
      const d = divider(clamp(+step.hz || 440, 110, 8000));
      bytes.push(d & 255, d >> 8, vol);
    }
  });
  bytes.push(0, 0, 255);
  return bytes;
}

/** A fresh effect for the editor, copied from a built-in. */
export function newSound(id, from = 'shoot') {
  const src = BUILTIN_SFX[from] || BUILTIN_SFX.shoot;
  return {
    id, name: 'my sound', wave: src.wave, rate: src.rate | 0,
    steps: src.steps.map((s) => ({...s})),
  };
}

/* ---- tunes ------------------------------------------------------------ */

/**
 * The three tunes every project has: a title loop, something under the
 * action, and a sting when you lose.
 *
 * The bass lines sit where they do for a reason. The SN76489's divider is
 * ten bits, so it cannot play below about 110 Hz, and CVBasic's player
 * silences a note whose divider does not fit rather than playing a wrong
 * one. The bass instrument drops a note an octave, so a written `C3Z` asks
 * for a C2 the chip does not have - and for a long time that is what these
 * lines asked for, on every note, so every tune played its melody over
 * silence. `A3Z` is the lowest bass note that sounds; nothing here goes
 * below it, and the lint warns when an authored tune does.
 */
export const BUILTIN_TUNES = {
  title: {
    label: 'title theme',
    tempo: 9,
    loop: true,
    lead: 'C4W S E4 S G4 S C5 S G4 S E4 S F4 S A4 S ' +
      'G4 S E4 S C4 S - - - -',
    bass: 'C4Z S S S G4 S S S C4 S S S F4 S S S ' +
      'C4 S S S G4 S S S C4 S S S - -',
  },
  action: {
    label: 'action theme',
    tempo: 6,
    loop: true,
    lead: 'A4X S C5 S E5 S C5 S A4 S C5 S D5 S C5 S ' +
      'G4 S B4 S D5 S B4 S G4 S B4 S C5 S B4 S',
    bass: 'A3Z S S S A3 S S S F4 S S S F4 S S S ' +
      'G4 S S S G4 S S S E4 S S S E4 S S S',
  },
  gameover: {
    label: 'game over sting',
    tempo: 12,
    loop: false,
    lead: 'G4W S S F4 S S D4# S S C4 S S S S',
    bass: 'C4Z S S A3# S S G4# S S C4 S S S S',
  },
};

export const TUNE_ORDER = Object.keys(BUILTIN_TUNES);

/** Every tune a project can play: built-ins, then the project's own. */
export function tuneList(project) {
  const out = TUNE_ORDER.map((key) => ({
    key, name: BUILTIN_TUNES[key].label, builtin: true, ...BUILTIN_TUNES[key],
  }));
  ((project && project.music) || []).forEach((t) => {
    if (!t || !t.id) return;
    out.push({
      key: t.id, name: t.name || t.id, builtin: false,
      tempo: clamp(t.tempo | 0 || 8, 1, 60),
      loop: t.loop !== false,
      lead: String(t.lead || ''), bass: String(t.bass || ''),
    });
  });
  return out;
}

export function newTune(id) {
  return {
    id, name: 'my tune', tempo: 8, loop: true,
    lead: 'C4W S E4 S G4 S E4 S', bass: 'C4Z S S S G4 S S S',
  };
}

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#',
  'A', 'A#', 'B'];
export const INSTRUMENTS = [
  {id: 'W', label: 'piano'}, {id: 'X', label: 'clarinet'},
  {id: 'Y', label: 'flute'}, {id: 'Z', label: 'bass'},
];

/** Lowest and highest notes CVBasic's player knows: C2 to C7. */
export const NOTE_MIN = 0; // C2
export const NOTE_MAX = 60; // C7

const TOKEN = /^([A-G])([2-7])(#?)([WXYZ]?)$/;
const SEMITONE = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};

/**
 * Read one MUSIC token.
 *
 * Returns {kind: 'rest'}, {kind: 'sustain'}, or {kind: 'note', index,
 * instrument}, where index counts semitones up from C2 and instrument is
 * the letter if the token named one. Returns null for anything CVBasic
 * would reject - checking here is what lets the lint name the tune and the
 * position instead of the compiler naming a line number.
 */
export function parseNote(token) {
  if (token === '-') return {kind: 'rest'};
  if (token === 'S') return {kind: 'sustain'};
  const m = TOKEN.exec(token);
  if (!m) return null;
  const index = (m[2] - 2) * 12 + SEMITONE[m[1]] + (m[3] ? 1 : 0);
  // C7 is the last note the player's table holds.
  if (index > NOTE_MAX) return null;
  return {kind: 'note', index, instrument: m[4] || null};
}

/** The token for a note index, with an optional instrument letter. */
export function noteToken(index, instrument = '') {
  const i = clamp(index, NOTE_MIN, NOTE_MAX);
  const name = NOTE_NAMES[i % 12];
  return `${name[0]}${2 + Math.floor(i / 12)}${name[1] || ''}${instrument || ''}`;
}

/** Pitch of a note index in Hz, as the chip will actually play it. */
export function noteHz(index) {
  return 65.406 * Math.pow(2, index / 12);
}

/** A voice as a list of tokens. */
export function voiceTokens(text) {
  const t = String(text || '').trim();
  return t ? t.split(/\s+/) : [];
}

/**
 * Walk a voice, resolving the instrument that carries over from note to
 * note. Yields one entry per row: {token, parsed, instrument, hz} with hz
 * null for a rest and repeated for a sustain.
 */
export function resolveVoice(text) {
  let instrument = 'W';
  let hz = null;
  return voiceTokens(text).map((token) => {
    const parsed = parseNote(token);
    if (parsed && parsed.kind === 'note') {
      if (parsed.instrument) instrument = parsed.instrument;
      // The bass instrument plays an octave below the written note.
      hz = noteHz(parsed.index) / (instrument === 'Z' ? 2 : 1);
    } else if (parsed && parsed.kind === 'rest') {
      hz = null;
    }
    return {token, parsed, instrument, hz};
  });
}

/**
 * Lowest pitch a target's sound chip can produce. The SN76489 has a ten-bit
 * divider; the MSX's AY-3-8910 has twelve and reaches everything.
 */
export function lowestHz(target) {
  return target && target.sound === 'ay' ? 0 : PSG_CLOCK / 1023;
}

/**
 * Check a tune. Returns [{severity, message}] - errors for anything the
 * compiler would reject, warnings for notes the chip cannot sound.
 */
export function checkTune(tune, target) {
  const out = [];
  const floor = lowestHz(target);
  let rows = 0;
  ['lead', 'bass'].forEach((voice) => {
    const resolved = resolveVoice(tune[voice]);
    rows = Math.max(rows, resolved.length);
    const bad = resolved.findIndex((r) => !r.parsed);
    if (bad >= 0) {
      out.push({severity: 'error', message:
        `The tune "${tune.name}" has "${resolved[bad].token}" at step ` +
        `${bad + 1} of its ${voice} voice, which is not a note. Notes look ` +
        'like C4 or F5#; S holds the last note and - is silence.'});
      return;
    }
    const silent = resolved.filter((r) =>
      r.parsed.kind === 'note' && r.hz < floor);
    if (silent.length) {
      out.push({severity: 'warning', message:
        `${silent.length} note${silent.length === 1 ? '' : 's'} in the ` +
        `${voice} voice of "${tune.name}" ` +
        `(${[...new Set(silent.map((r) => r.token))].slice(0, 4).join(', ')}) ` +
        `${silent.length === 1 ? 'is' : 'are'} too low for this console's ` +
        'sound chip and will be silent. Its lowest note is A2 - written A3 ' +
        'for the bass instrument, which plays an octave down.'});
    }
  });
  if (!rows) {
    out.push({severity: 'error', message:
      `The tune "${tune.name}" has no notes.`});
  }
  if (rows > MAX_TUNE_ROWS) {
    out.push({severity: 'error', message:
      `The tune "${tune.name}" is ${rows} steps long; the limit is ` +
      `${MAX_TUNE_ROWS}.`});
  }
  return out;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/* ---- editing a voice --------------------------------------------------- */

/**
 * A voice as the piano roll sees it: one instrument and a row of cells.
 *
 * The notation lets the instrument change mid-voice; the piano roll gives a
 * voice one instrument, taken from its first note. A hand-written tune that
 * changes instrument half way keeps doing so until it is edited here.
 */
export function voiceCells(text, fallback = 'W') {
  let instrument = null;
  const cells = voiceTokens(text).map((token) => {
    const p = parseNote(token);
    if (!p) return {kind: 'rest'};
    if (p.kind === 'note') {
      if (!instrument && p.instrument) instrument = p.instrument;
      return {kind: 'note', index: p.index};
    }
    return {kind: p.kind};
  });
  return {instrument: instrument || fallback, cells};
}

/** Cells back to notation, naming the instrument once, on the first note. */
export function cellsToVoice(cells, instrument = 'W') {
  let named = false;
  return cells.map((c) => {
    if (c.kind === 'sustain') return 'S';
    if (c.kind !== 'note') return '-';
    const token = noteToken(c.index, named ? '' : instrument);
    named = true;
    return token;
  }).join(' ');
}

/** Put a note at a column. Returns a new cell list. */
export function setNote(cells, col, index) {
  const out = cells.map((c) => ({...c}));
  while (out.length <= col) out.push({kind: 'rest'});
  out[col] = {kind: 'note', index: clamp(index, NOTE_MIN, NOTE_MAX)};
  return out;
}

/**
 * Erase whatever sounds at a column: the note or sustain there, and the
 * sustains after it, which would otherwise be holding a note that is gone.
 */
export function eraseAt(cells, col) {
  const out = cells.map((c) => ({...c}));
  if (col >= out.length) return out;
  out[col] = {kind: 'rest'};
  for (let i = col + 1; i < out.length && out[i].kind === 'sustain'; i++) {
    out[i] = {kind: 'rest'};
  }
  return out;
}

/** Hold the note that starts at `from` up to and including column `to`. */
export function sustainTo(cells, from, to) {
  const out = cells.map((c) => ({...c}));
  if (!out[from] || out[from].kind !== 'note') return out;
  // Shrinking: anything this note was holding past `to` falls silent.
  for (let i = from + 1; i < out.length && out[i].kind === 'sustain'; i++) {
    if (i > to) out[i] = {kind: 'rest'};
  }
  for (let i = from + 1; i <= to && i < out.length; i++) {
    out[i] = {kind: 'sustain'};
  }
  return out;
}

/** Make a voice exactly `n` cells long, padding with silence. */
export function resizeCells(cells, n) {
  const out = cells.slice(0, n).map((c) => ({...c}));
  while (out.length < n) out.push({kind: 'rest'});
  return out;
}

/** The column where the note sounding at `col` began, or -1 for silence. */
export function noteStart(cells, col) {
  let i = Math.min(col, cells.length - 1);
  while (i > 0 && cells[i].kind === 'sustain') i--;
  return cells[i] && cells[i].kind === 'note' ? i : -1;
}
