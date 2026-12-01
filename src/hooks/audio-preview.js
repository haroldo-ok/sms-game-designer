/**
 * Hear an effect or a tune without building the game.
 *
 * This is an approximation by design: square waves from the browser's own
 * oscillators, stepped at the rate the cartridge steps them. It is not the
 * emulator and does not try to be - the instruments' vibrato and the PSG's
 * exact noise are missing - but pitch, rhythm, length and loudness are
 * right, and those are what someone drawing a sound is listening for. Play
 * is still the truth.
 *
 * Everything is scheduled ahead on the audio clock rather than driven by
 * timers, so a preview keeps time even while the editor is busy.
 */

import {resolveVoice, lowestHz} from '../ir/sound.js';

let ctx = null;
let live = [];

function audio() {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined' &&
    (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

/** Whether this browser can preview at all. */
export function canPreview() {
  return typeof window !== 'undefined' &&
    !!(window.AudioContext || window.webkitAudioContext);
}

export function stopPreview() {
  live.forEach((node) => {
    try {
      node.stop();
    } catch (e) {
      // Already stopped.
    }
  });
  live = [];
}

/** PSG volume 0..15 to a gain. Two decibels a step, as the chip does. */
function gainFor(vol) {
  if (vol <= 0) return 0;
  return 0.22 * Math.pow(10, (-2 * (15 - vol)) / 20);
}

function noiseBuffer(ac) {
  const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Play one effect: a step every sixtieth of a second. */
export function previewSfx(sfx) {
  const ac = audio();
  if (!ac) return 0;
  if (ac.state === 'suspended') ac.resume();
  stopPreview();
  const steps = sfx.steps || [];
  if (!steps.length) return 0;
  const dt = 1 / 60;
  const t0 = ac.currentTime + 0.03;
  const gain = ac.createGain();
  gain.connect(ac.destination);
  let src;
  if (sfx.wave === 'noise') {
    src = ac.createBufferSource();
    src.buffer = noiseBuffer(ac);
    src.loop = true;
    // The three noise rates are an octave apart; a low-pass stands in.
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = [9000, 4500, 2200][sfx.rate | 0] || 9000;
    src.connect(filter);
    filter.connect(gain);
  } else {
    src = ac.createOscillator();
    src.type = 'square';
    src.connect(gain);
  }
  steps.forEach((step, i) => {
    const at = t0 + i * dt;
    gain.gain.setValueAtTime(gainFor(step.vol | 0), at);
    if (sfx.wave !== 'noise') {
      src.frequency.setValueAtTime(Math.max(20, +step.hz || 440), at);
    }
  });
  const end = t0 + steps.length * dt;
  gain.gain.setValueAtTime(0, end);
  src.start(t0);
  src.stop(end + 0.02);
  live.push(src);
  return steps.length * dt;
}

/**
 * Play a tune once through. Notes the target's chip cannot reach are left
 * silent, as they would be on the console - hearing a bass line in the
 * editor that vanishes in the game is exactly the surprise this avoids.
 */
export function previewTune(tune, target) {
  const ac = audio();
  if (!ac) return 0;
  if (ac.state === 'suspended') ac.resume();
  stopPreview();
  const row = Math.max(1, tune.tempo | 0) / 50;
  const t0 = ac.currentTime + 0.05;
  const floor = lowestHz(target);
  let rows = 0;
  ['lead', 'bass'].forEach((voice) => {
    const resolved = resolveVoice(tune[voice]);
    rows = Math.max(rows, resolved.length);
    if (!resolved.length) return;
    const osc = ac.createOscillator();
    osc.type = 'square';
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0, t0);
    osc.connect(gain);
    gain.connect(ac.destination);
    resolved.forEach((r, i) => {
      const at = t0 + i * row;
      const kind = r.parsed ? r.parsed.kind : 'rest';
      if (kind === 'note' && r.hz >= floor) {
        osc.frequency.setValueAtTime(r.hz, at);
        // A short dip between notes, so repeated notes are heard apart.
        gain.gain.setValueAtTime(0, at);
        gain.gain.setValueAtTime(voice === 'bass' ? 0.1 : 0.12, at + 0.008);
      } else if (kind !== 'sustain') {
        gain.gain.setValueAtTime(0, at);
      }
    });
    const end = t0 + resolved.length * row;
    gain.gain.setValueAtTime(0, end);
    osc.start(t0);
    osc.stop(end + 0.02);
    live.push(osc);
  });
  return rows * row;
}
