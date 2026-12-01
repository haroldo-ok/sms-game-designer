#!/usr/bin/env node
/**
 * Sound: authored effects and tunes, from the editor's model to the chip.
 *
 * The built-in sound was already checked by the playtests. This covers what
 * a person makes on the Sound tab: that the notation is validated before a
 * compiler sees it, that the piano roll's edits produce the notation they
 * should, and - by building a ROM and listening to what it sends the sound
 * chip - that an authored effect and an authored tune really are what plays.
 *
 *   node tools/test-sound.mjs
 */

import {readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, copyFileSync} from 'fs';
import {resolve, dirname, join} from 'path';
import {fileURLToPath} from 'url';
import {execFileSync} from 'child_process';

import {migrate, TARGETS} from '../src/ir/schema.js';
import {buildIR} from '../src/ir/build-ir.js';
import {lint} from '../src/ir/lint.js';
import {generateProgram} from '../src/generators/cvbasic/emit-program.js';
import {
  sfxList, sfxBytes, tuneList, parseNote, noteToken, checkTune, voiceCells,
  cellsToVoice, setNote, eraseAt, sustainTo, resizeCells, noteStart,
  resolveVoice, lowestHz, divider, BUILTIN_TUNES, NOTE_MAX, MAX_SFX_STEPS,
} from '../src/ir/sound.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = join(root, 'out', 'test-sound');
mkdirSync(join(tmp, 'engine'), {recursive: true});
readdirSync(join(root, 'engine')).forEach((f) =>
  copyFileSync(join(root, 'engine', f), join(tmp, 'engine', f)));
if (existsSync(join(root, 'bin/asm'))) {
  readdirSync(join(root, 'bin/asm')).forEach((f) =>
    copyFileSync(join(root, 'bin/asm', f), join(tmp, f)));
}
const cvbasic = join(root, 'bin/cvbasic');
const gasm80 = join(root, 'bin/gasm80');
const haveTools = existsSync(cvbasic) && existsSync(gasm80);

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

function sh(tool, args) {
  try {
    return execFileSync('/bin/sh',
        ['-c', `"${tool}" ${args.map((a) => `'${a}'`).join(' ')} 2>&1`],
        {cwd: tmp, encoding: 'utf8'});
  } catch (e) {
    return (e.stdout || '') + (e.stderr || '');
  }
}

/** Project -> ROM in out/test-sound. Returns null without the compilers. */
function compile(project, name) {
  const ir = buildIR(project);
  const errors = [...ir.diagnostics, ...lint(ir)].filter((d) => d.severity === 'error');
  assert(!errors.length, 'lint: ' + errors.map((e) => e.message).join(' / '));
  const {source} = generateProgram(ir);
  writeFileSync(join(tmp, `${name}.bas`), source);
  if (!haveTools) return null;
  const flag = ir.target.cvbasicFlag;
  const log = sh(cvbasic, [...(flag ? [flag] : []), `${name}.bas`, `${name}.asm`]);
  assert(!/(^|\s)error[: ]/i.test(log), `cvbasic: ${(/^.*error.*$/im.exec(log) || [])[0]}`);
  const glog = sh(gasm80, [`${name}.asm`, '-o', `${name}.rom`, '-s', `${name}.sym`,
    ...(ir.target.id === 'sms' ? ['-sms'] : [])]);
  assert(!/error/i.test(glog), `gasm80: ${glog.trim().split('\n')[0]}`);
  return {source, rom: join(tmp, `${name}.rom`), sym: join(tmp, `${name}.sym`)};
}

/** Run a ROM headlessly and return what the Python side printed, as JSON. */
function listen(script) {
  try {
    const out = execFileSync('python3', ['-c', script],
        {cwd: join(root, 'tools'), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe']});
    return JSON.parse(out.trim().split('\n').pop());
  } catch (e) {
    const text = (e.stdout || '') + (e.stderr || '');
    if (/ModuleNotFoundError|No module named/.test(text)) return null;
    throw new Error(text.trim().split('\n').slice(-3).join(' | '));
  }
}

const example = (name) => migrate(JSON.parse(
    readFileSync(join(root, 'examples', `${name}.json`), 'utf8')));

/* ---------------------------------------------------------------------- */

console.log('\nnotation');

test('notes parse to the index CVBasic gives them', () => {
  assert(parseNote('C2').index === 0, 'C2 is not the first note');
  assert(parseNote('A4').index === 33, `A4 is ${parseNote('A4').index}`);
  assert(parseNote('D4#').index === 27 && parseNote('F5#Y').instrument === 'Y',
      'sharps or instruments are misread');
  assert(parseNote('C7').index === NOTE_MAX, 'C7 is not the last note');
  assert(parseNote('S').kind === 'sustain' && parseNote('-').kind === 'rest',
      'S and - are not recognised');
});

test('anything CVBasic would reject is rejected first', () => {
  ['H4', 'C8', 'C1', 'D7', 'c4', 'C4b', 'C', '4', 'C4#Q', 'REPEAT', ''].forEach((t) => {
    assert(parseNote(t) === null, `"${t}" was accepted as a note`);
  });
});

test('every note survives a round trip through its token', () => {
  for (let i = 0; i <= NOTE_MAX; i++) {
    const back = parseNote(noteToken(i, 'X'));
    assert(back && back.index === i && back.instrument === 'X',
        `note ${i} became ${noteToken(i, 'X')} and came back as ` +
        `${back && back.index}`);
  }
});

test('the built-in tunes use only notes their console can play', () => {
  // The whole reason for this test: every bass line used to sit below the
  // SN76489's range, and CVBasic plays an unreachable note as silence.
  Object.entries(BUILTIN_TUNES).forEach(([key, tune]) => {
    ['sms', 'sg1000', 'coleco', 'msx'].forEach((target) => {
      const problems = checkTune({...tune, name: key}, TARGETS[target]);
      assert(!problems.length,
          `${key} on ${target}: ${problems.map((p) => p.message).join(' / ')}`);
    });
  });
});

test('a note too low for the chip is a warning, and only where it is too low', () => {
  const tune = {name: 't', tempo: 8, loop: true, lead: 'C4 S', bass: 'C3Z S'};
  const sn = checkTune(tune, TARGETS.sms);
  assert(sn.length === 1 && sn[0].severity === 'warning' && /C3Z/.test(sn[0].message),
      `SMS: ${JSON.stringify(sn)}`);
  assert(checkTune(tune, TARGETS.msx).length === 0,
      'the MSX can play that note and was warned anyway');
  assert(lowestHz(TARGETS.sms) > 100 && lowestHz(TARGETS.msx) === 0,
      'the chips\' ranges are wrong');
});

test('the bass instrument is counted an octave down', () => {
  const [plain] = resolveVoice('A3');
  const [bass] = resolveVoice('A3Z');
  assert(Math.abs(plain.hz / bass.hz - 2) < 1e-9, 'bass is not an octave below');
  // A3Z sounds as A2, the lowest note a ten-bit divider reaches.
  assert(divider(bass.hz) <= 1023 && bass.hz >= lowestHz(TARGETS.sms),
      'A3 on the bass instrument should be just playable');
});

console.log('\nthe piano roll');

test('a voice survives a round trip through cells', () => {
  const text = 'C4X S E4 - G4# S S -';
  const {instrument, cells} = voiceCells(text);
  assert(instrument === 'X', `instrument read as ${instrument}`);
  assert(cellsToVoice(cells, instrument) === text,
      `came back as "${cellsToVoice(cells, instrument)}"`);
});

test('the instrument is named once, on the first note', () => {
  const cells = setNote(setNote(resizeCells([], 4), 1, 24), 3, 26);
  assert(cellsToVoice(cells, 'Y') === '- C4Y - D4',
      `got "${cellsToVoice(cells, 'Y')}"`);
});

test('holding a note fills with sustains, and shortening it releases them', () => {
  let cells = setNote(resizeCells([], 6), 1, 24);
  cells = sustainTo(cells, 1, 4);
  assert(cellsToVoice(cells) === '- C4W S S S -', `held: ${cellsToVoice(cells)}`);
  cells = sustainTo(cells, 1, 2);
  assert(cellsToVoice(cells) === '- C4W S - - -', `shortened: ${cellsToVoice(cells)}`);
});

test('erasing a note takes its held tail with it, and nothing else', () => {
  const {cells} = voiceCells('C4 S S E4 S');
  assert(cellsToVoice(eraseAt(cells, 0)) === '- - - E4W S',
      `got "${cellsToVoice(eraseAt(cells, 0))}"`);
  // Erasing in the middle of a held note cuts it short there.
  assert(cellsToVoice(eraseAt(cells, 1)) === 'C4W - - E4 S',
      `got "${cellsToVoice(eraseAt(cells, 1))}"`);
});

test('the start of the note under a cell is found through its sustains', () => {
  const {cells} = voiceCells('- C4 S S - E4');
  assert(noteStart(cells, 3) === 1 && noteStart(cells, 1) === 1, 'held note');
  assert(noteStart(cells, 0) === -1 && noteStart(cells, 4) === -1, 'silence');
  assert(noteStart(cells, 5) === 5, 'second note');
});

console.log('\ncode generation');

const authored = () => {
  const p = example('shmup');
  p.sounds = [
    {id: 'sfx_1', name: 'zap', wave: 'tone',
      steps: [{hz: 2000, vol: 13}, {hz: 1000, vol: 13}, {hz: 500, vol: 13},
        {hz: 250, vol: 13}, {hz: 250, vol: 9}, {hz: 250, vol: 5}]},
    {id: 'sfx_2', name: 'rumble', wave: 'noise', rate: 2,
      steps: [{vol: 15}, {vol: 12}, {vol: 8}, {vol: 4}]},
  ];
  p.music = [{id: 'tune_1', name: 'my march', tempo: 6, loop: true,
    lead: 'E5W S G5 S E5 S C5 S', bass: 'C4Z S S S G4 S S S'}];
  p.title.music = 'tune_1';
  // The ship's Shoot behaviour plays the authored effect.
  p.actors.forEach((a) => (a.behaviours || []).forEach((b) => {
    if (b.sound === 'shoot') b.sound = 'sfx_1';
  }));
  return p;
};

test('authored effects follow the built-ins in the table', () => {
  const list = sfxList(authored());
  assert(list.length === 7, `${list.length} effects`);
  assert(list.slice(0, 5).every((s) => s.builtin) && list[5].key === 'sfx_1',
      'the built-ins are not first, so their indices would move');
});

test('effect bytes are divider low, divider high, volume, then the end marker', () => {
  const bytes = sfxBytes({wave: 'tone', steps: [{hz: 1000, vol: 9}]});
  const d = divider(1000);
  assert(bytes.join() === [d & 255, d >> 8, 9, 0, 0, 255].join(), bytes.join());
  const noise = sfxBytes({wave: 'noise', rate: 2, steps: [{vol: 15}]});
  assert(noise.join() === [6, 0, 128 | 15, 0, 0, 255].join(), noise.join());
});

test('the offset table is 16-bit, so a project can have many effects', () => {
  const p = authored();
  for (let i = 3; i <= 14; i++) {
    p.sounds.push({id: `sfx_${i}`, name: `long ${i}`, wave: 'tone',
      steps: Array.from({length: MAX_SFX_STEPS}, () => ({hz: 440, vol: 8}))});
  }
  const ir = buildIR(p);
  const {source} = generateProgram(ir);
  const row = /^#sfx_ofs:\tDATA (.*)$/m.exec(source);
  assert(row, 'the offset table is not a word table');
  const offsets = row[1].split(',').map(Number);
  assert(offsets.length === 19 && Math.max(...offsets) > 255,
      `offsets: ${row[1]}`);
  assert(!/^sfx_ofs:/m.test(source), 'the old byte table is still emitted');
  compile(p, 'many-sfx');
});

test('a tune is emitted only if something plays it', () => {
  const p = authored();
  p.music.push({id: 'tune_2', name: 'unused', tempo: 8, loop: false,
    lead: 'C4 S', bass: '- -'});
  const {source} = generateProgram(buildIR(p));
  assert(/^music_tune_1:/m.test(source), 'the title tune is missing');
  assert(!/^music_tune_2:/m.test(source), 'an unused tune is in the ROM');
});

test('a tune with a bad note blocks the build if played, and only warns if not', () => {
  const p = authored();
  p.music[0].lead = 'E5 S H9 S';
  const played = lint(buildIR(p)).filter((d) => d.code === 'bad-tune');
  assert(played.length === 1 && played[0].severity === 'error' &&
    /H9/.test(played[0].message) && /step 3/.test(played[0].message),
  `played: ${JSON.stringify(played)}`);
  p.title.music = 'title';
  const idle = lint(buildIR(p)).filter((d) => d.code === 'bad-tune');
  assert(idle.length === 1 && idle[0].severity === 'warning',
      `not played: ${JSON.stringify(idle)}`);
});

test('a sound that no longer exists is reported and cannot index off the table', () => {
  const p = authored();
  p.sounds = [];
  const ir = buildIR(p);
  assert(lint(ir).some((d) => d.code === 'unknown-sound'),
      'nothing reported the Shoot behaviour\'s missing sound');
  const {source} = generateProgram(ir);
  assert(!/sfx_id = -1/.test(source), 'sfx_id = -1 reached the source');
});

test('the title screen cannot break out of its string', () => {
  const p = authored();
  p.title.text = 'the "best" game\\ ever é';
  p.title.subtitle = '"';
  const {source} = generateProgram(buildIR(p));
  assert(/PRINT AT \d+,"THE BEST GAME EVER"/.test(source),
      'the title was not reduced to printable text: ' +
      (/PRINT AT \d+,".*GAME.*$/m.exec(source) || [''])[0]);
  compile(p, 'quoted-title');
});

test('each console gets the effect player for its own sound chip', () => {
  [['sms', 'sn'], ['sg1000', 'sn'], ['coleco', 'sn'], ['msx', 'ay']].forEach(([target, chip]) => {
    const p = example('shmup-sg1000');
    p.target = target;
    const {source} = generateProgram(buildIR(p));
    assert(new RegExp(`INCLUDE "engine/sfx_${chip}\\.bas"`).test(source),
        `${target} does not include sfx_${chip}.bas`);
  });
});

console.log('\non the machine');

let built = null;
test('a project with authored sound builds a ROM', () => {
  built = compile(authored(), 'authored');
});

if (built) {
  const d0 = divider(2000);
  const heard = listen(`
import json, sys
from sms import machine_for, voices_heard
m = machine_for(open(${JSON.stringify(built.rom)}, 'rb').read())
m.run_frames(60)
title = sorted(voices_heard(m))
# The lead's first note, as the divider the player sent to channel 0.
lead = None
for i in range(len(m.sound) - 1):
    v = m.sound[i]
    if v & 0xF0 == 0x80 and not m.sound[i + 1] & 0x80:
        lead = (v & 15) | ((m.sound[i + 1] & 63) << 4)
        if lead:
            break
m.pad = 0xEF; m.run_frames(3); m.pad = 0xFF; m.run_frames(10)
mark = len(m.sound)
m.pad = 0xEF; m.run_frames(12); m.pad = 0xFF
log = m.sound[mark:]
dividers = []
for i in range(len(log) - 1):
    if log[i] & 0xF0 == 0xC0 and not log[i + 1] & 0x80:
        dividers.append((log[i] & 15) | ((log[i + 1] & 63) << 4))
print(json.dumps({'title': title, 'lead': lead, 'dividers': dividers,
                  'fired': sorted(voices_heard(m, log))}))
`);
  if (heard === null) {
    console.log('  skipped (pip install z80)');
  } else {
    test('the authored tune is what the title screen plays', () => {
      assert(heard.title.includes('lead') && heard.title.includes('bass'),
          `voices heard on the title: ${heard.title.join(', ') || 'none'}`);
      // E5 on the piano. CVBasic's own table gives it a divider of 170;
      // allow the instrument's vibrato a little either way.
      assert(heard.lead !== null && Math.abs(heard.lead - 170) <= 4,
          `the lead's first note has divider ${heard.lead}, E5 is 170`);
    });
    test('the authored effect is what firing plays', () => {
      assert(heard.fired.includes('effect'),
          `voices heard while firing: ${heard.fired.join(', ') || 'none'}`);
      assert(heard.dividers.includes(d0),
          `the effect channel never played the first step (divider ${d0}); ` +
          `it played ${[...new Set(heard.dividers)].join(', ') || 'nothing'}`);
      const second = divider(1000);
      assert(heard.dividers.includes(second),
          `the effect did not advance to its second step (divider ${second})`);
    });
  }
}

let msx = null;
test('the same project builds for the MSX', () => {
  const p = example('shmup-sg1000');
  p.target = 'msx';
  p.sounds = authored().sounds;
  p.actors.forEach((a) => (a.behaviours || []).forEach((b) => {
    if (b.sound === 'shoot') b.sound = 'sfx_2';
  }));
  msx = compile(p, 'authored-msx');
});

if (msx) {
  const heard = listen(`
import json
from sms import machine_for, voices_heard
m = machine_for(open(${JSON.stringify(msx.rom)}, 'rb').read())
m.run_frames(6); m.pad = 0xEF; m.run_frames(3); m.pad = 0xFF; m.run_frames(10)
mark = len(m.sound)
m.pad = 0xEF; m.run_frames(12); m.pad = 0xFF; m.run_frames(30)
log = m.sound[mark:]
mixers = [v for r, v in log if r == 7]
print(json.dumps({'fired': sorted(voices_heard(m, log)), 'mixers': mixers,
                  'final': m.ay[7], 'volume': m.ay[10]}))
`);
  if (heard === null) {
    console.log('  skipped (pip install z80)');
  } else {
    test('a noise effect reaches the AY-3-8910 as noise on channel C', () => {
      assert(heard.fired.includes('noise'),
          `voices heard while firing: ${heard.fired.join(', ') || 'none'}`);
    });
    test('the AY mixer is only ever given a value that is safe for an MSX', () => {
      // Bits 7-6 of register 7 set the direction of the PSG's I/O ports.
      // Anything but %10 there can damage a real machine.
      assert(heard.mixers.length > 0, 'the mixer was never written');
      const bad = heard.mixers.filter((v) => (v & 0xC0) !== 0x80);
      assert(!bad.length,
          `mixer values ${bad.map((v) => '$' + v.toString(16)).join(', ')}`);
    });
    test('the effect ends in silence with the mixer put back', () => {
      assert((heard.volume & 15) === 0, `channel C was left at volume ${heard.volume}`);
      assert(heard.final === 0xB8, `the mixer was left at $${heard.final.toString(16)}`);
    });
  }
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
