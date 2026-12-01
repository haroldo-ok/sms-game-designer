<template>
  <div class="sound">
    <div class="list">
      <h5>Sound effects</h5>
      <div
        v-for="s in sounds"
        :key="`s-${s.key}`"
        class="item"
        :class="{sel: kind === 'sfx' && selected === s.key}"
        @click="select('sfx', s.key)"
      >
        <span class="nm">{{ s.name }}</span>
        <span v-if="s.builtin" class="meta">built in</span>
      </div>
      <v-btn small text block class="add-sound" @click="addSoundFrom()">+ sound effect</v-btn>

      <h5 class="mt-4">Tunes</h5>
      <div
        v-for="t in tunes"
        :key="`t-${t.key}`"
        class="item"
        :class="{sel: kind === 'tune' && selected === t.key}"
        @click="select('tune', t.key)"
      >
        <span class="nm">{{ t.name }}</span>
        <span v-if="t.builtin" class="meta">built in</span>
      </div>
      <v-btn small text block class="add-tune" @click="addNewTune()">+ tune</v-btn>
    </div>

    <div class="editor">
      <!-- ---------------------------------------------------- an effect -->
      <template v-if="kind === 'sfx' && currentSfx">
        <div class="head">
          <v-text-field
            v-if="!currentSfx.builtin"
            v-model="editSfx.name"
            dense
            hide-details
            label="Name"
            class="name"
          />
          <h4 v-else>{{ currentSfx.name }}</h4>
          <v-btn small depressed color="primary" :disabled="!canPreview" @click="playSfx">
            Listen
          </v-btn>
          <v-btn
            v-if="currentSfx.builtin"
            small
            text
            class="copy-sound"
            @click="addSoundFrom(currentSfx.key)"
          >Make my own from this</v-btn>
          <v-btn
            v-else
            small
            text
            color="error"
            class="delete-sound"
            @click="deleteSound"
          >delete</v-btn>
        </div>

        <p v-if="currentSfx.builtin" class="note">
          Built-in sounds cannot be changed, so a game that uses one keeps
          sounding the same. Copy it to make your own version.
        </p>

        <template v-else>
          <div class="row">
            <v-btn-toggle v-model="editSfx.wave" dense mandatory>
              <v-btn small value="tone">Tone</v-btn>
              <v-btn small value="noise">Noise</v-btn>
            </v-btn-toggle>
            <v-btn-toggle
              v-if="editSfx.wave === 'noise'"
              v-model="editSfx.rate"
              dense
              mandatory
            >
              <v-btn small :value="0">Hiss</v-btn>
              <v-btn small :value="1">Rumble</v-btn>
              <v-btn small :value="2">Growl</v-btn>
            </v-btn-toggle>
            <span class="len">
              {{ editSfx.steps.length }} frames
              ({{ (editSfx.steps.length / 60).toFixed(2) }} s)
            </span>
            <v-btn x-small text class="shorter" @click="resizeSfx(-1)">shorter</v-btn>
            <v-btn x-small text class="longer" @click="resizeSfx(1)">longer</v-btn>
          </div>

          <template v-if="editSfx.wave === 'tone'">
            <div class="label">Pitch <span>drag to draw - up is higher</span></div>
            <canvas
              ref="pitch"
              class="bars pitch"
              :width="barWidth"
              height="130"
              @mousedown="startBars('hz', $event)"
              @mousemove="dragBars($event)"
            />
          </template>
          <div class="label">Loudness <span>drag to draw</span></div>
          <canvas
            ref="vol"
            class="bars vol"
            :width="barWidth"
            height="70"
            @mousedown="startBars('vol', $event)"
            @mousemove="dragBars($event)"
          />
          <p class="note">
            One bar is one frame - a sixtieth of a second. Effects play on
            the sound channels the music does not use, so they never cut a
            tune off; a new effect does cut off the one before it, which is
            what makes rapid fire sound like rapid fire.
          </p>
        </template>
      </template>

      <!-- ------------------------------------------------------- a tune -->
      <template v-else-if="kind === 'tune' && currentTune">
        <div class="head">
          <v-text-field
            v-if="!currentTune.builtin"
            v-model="editTune.name"
            dense
            hide-details
            label="Name"
            class="name"
          />
          <h4 v-else>{{ currentTune.name }}</h4>
          <v-btn small depressed color="primary" :disabled="!canPreview" @click="playTune">
            {{ playing ? 'Stop' : 'Listen' }}
          </v-btn>
          <v-btn
            v-if="currentTune.builtin"
            small
            text
            class="copy-tune"
            @click="addNewTune(currentTune.key)"
          >Make my own from this</v-btn>
          <v-btn
            v-else
            small
            text
            color="error"
            class="delete-tune"
            @click="deleteTune"
          >delete</v-btn>
        </div>

        <div v-if="!currentTune.builtin" class="row">
          <v-btn-toggle v-model="voice" dense mandatory>
            <v-btn small value="lead">Melody</v-btn>
            <v-btn small value="bass">Bass line</v-btn>
          </v-btn-toggle>
          <v-select
            :value="instrument"
            :items="instrumentItems"
            dense
            hide-details
            label="Instrument"
            class="narrow"
            @change="setInstrument"
          />
          <v-text-field
            :value="rows"
            type="number"
            min="1"
            :max="maxRows"
            dense
            hide-details
            label="Steps"
            class="tiny steps"
            @change="setRows"
          />
          <v-select
            v-model.number="editTune.tempo"
            :items="tempoItems"
            dense
            hide-details
            label="Speed"
            class="narrow"
          />
          <v-checkbox v-model="editTune.loop" dense hide-details label="Repeats" />
        </div>

        <div ref="rollWrap" class="roll-wrap">
          <canvas
            ref="roll"
            class="roll"
            :class="{readonly: currentTune.builtin}"
            :width="rollWidth"
            :height="rollHeight"
            @mousedown="startRoll($event)"
            @mousemove="dragRoll($event)"
            @contextmenu.prevent
          />
        </div>
        <p class="note">
          <template v-if="currentTune.builtin">
            Built-in tunes cannot be changed. Copy one to make your own.
          </template>
          <template v-else>
            Click to place a note, drag right to hold it, right-click to
            remove it. A tune has two voices - a melody and a bass line -
            because the other two sound channels belong to sound effects.
            <template v-if="floorRow < noteCount">
              Notes in the shaded band are too low for the
              {{ target.label }}'s sound chip and would be silent.
            </template>
          </template>
        </p>
        <div v-for="(p, i) in tuneProblems" :key="i" class="problem" :class="p.severity">
          {{ p.message }}
        </div>
      </template>
    </div>
  </div>
</template>

<script>
/**
 * The Sound tab: draw sound effects, write tunes.
 *
 * Both editors work directly on the shapes the cartridge plays. An effect
 * is a row of bars because it is a row of steps, one a frame; a tune is a
 * piano roll over CVBasic's own note notation. Nothing here is converted on
 * the way out, so there is no "export" step for a sound to be lost in.
 */
import {computed} from '@vue/composition-api';

import {
  project, addSound, removeSound, addTune, removeTune,
} from '../hooks/project.js';
import {TARGETS} from '../ir/schema.js';
import {
  sfxList, tuneList, MAX_SFX_STEPS, MAX_TUNE_ROWS, INSTRUMENTS, NOTE_NAMES,
  NOTE_MAX, voiceCells, cellsToVoice, setNote, eraseAt, sustainTo,
  resizeCells, noteStart, noteHz, lowestHz, checkTune,
} from '../ir/sound.js';
import {
  previewSfx, previewTune, stopPreview, canPreview,
} from '../hooks/audio-preview.js';

const BAR = 14; // width of one effect step, in pixels
const CELL_W = 18; // one tune step
const CELL_H = 11; // one semitone
const KEYS_W = 34; // the note-name gutter
const HZ_LO = 110;
const HZ_HI = 3520; // five octaves, drawn on a log scale

export default {
  name: 'SoundView',
  setup() {
    return {
      project,
      target: computed(() => TARGETS[project.value.target] || TARGETS.sms),
      sounds: computed(() => sfxList(project.value)),
      tunes: computed(() => tuneList(project.value)),
    };
  },
  data() {
    return {
      kind: 'sfx', selected: 'shoot', voice: 'lead',
      drawing: null, rollDrag: null, playing: false, playTimer: null,
      canPreview: canPreview(),
      maxRows: MAX_TUNE_ROWS,
      noteCount: NOTE_MAX + 1,
      instrumentItems: INSTRUMENTS.map((i) => ({text: i.label, value: i.id})),
      tempoItems: [
        {text: 'very fast', value: 4}, {text: 'fast', value: 6},
        {text: 'medium', value: 8}, {text: 'slow', value: 12},
        {text: 'very slow', value: 16},
      ],
    };
  },
  computed: {
    currentSfx() {
      return this.kind === 'sfx' ?
        this.sounds.find((s) => s.key === this.selected) || null : null;
    },
    currentTune() {
      return this.kind === 'tune' ?
        this.tunes.find((t) => t.key === this.selected) || null : null;
    },
    /** The stored, editable objects - not the normalised list entries. */
    editSfx() {
      return (project.value.sounds || []).find((s) => s.id === this.selected);
    },
    editTune() {
      return (project.value.music || []).find((t) => t.id === this.selected);
    },
    barWidth() {
      return Math.max(1, (this.editSfx ? this.editSfx.steps.length : 1)) * BAR;
    },
    lead() {
      return voiceCells(this.currentTune ? this.currentTune.lead : '', 'W');
    },
    bass() {
      return voiceCells(this.currentTune ? this.currentTune.bass : '', 'Z');
    },
    rows() {
      return Math.max(1, this.lead.cells.length, this.bass.cells.length);
    },
    instrument() {
      return this[this.voice].instrument;
    },
    rollWidth() {
      return KEYS_W + this.rows * CELL_W;
    },
    rollHeight() {
      return this.noteCount * CELL_H;
    },
    /**
     * How many rows from the bottom are unplayable in the voice being
     * edited. The bass instrument plays an octave down, so its band is an
     * octave taller.
     */
    floorRow() {
      const floor = lowestHz(this.target);
      const shift = this.instrument === 'Z' ? 2 : 1;
      let n = 0;
      while (n <= NOTE_MAX && noteHz(n) / shift < floor) n++;
      return n;
    },
    tuneProblems() {
      const t = this.currentTune;
      return t && !t.builtin ? checkTune(t, this.target) : [];
    },
  },
  watch: {
    currentSfx: {handler: 'drawBars', deep: true},
    currentTune: {handler: 'drawRoll', deep: true},
    voice: 'drawRoll',
    target: 'drawRoll',
    selected() {
      this.stop();
      this.$nextTick(() => {
        this.drawBars();
        this.drawRoll();
        this.scrollToNotes();
      });
    },
  },
  mounted() {
    window.addEventListener('mouseup', this.endDrag);
    this.drawBars();
  },
  /**
   * Setting a canvas's width or height erases it. The watchers above draw
   * as soon as the data changes, which is before Vue has applied the new
   * size - so anything that resized a canvas (a longer effect, more steps
   * in a tune) drew the picture and then had it wiped, and it stayed
   * blank until the next stroke drew it again. `updated` runs after the DOM
   * has been patched, so a redraw here is the one that sticks.
   */
  updated() {
    this.drawBars();
    this.drawRoll();
  },
  beforeDestroy() {
    window.removeEventListener('mouseup', this.endDrag);
    this.stop();
  },
  methods: {
    select(kind, key) {
      this.kind = kind;
      this.selected = key;
    },
    addSoundFrom(from) {
      const base = from || (this.currentSfx && this.currentSfx.builtin ?
        this.currentSfx.key : 'shoot');
      const sound = addSound(base);
      // Copying one of the project's own effects copies what it is now.
      const src = (project.value.sounds || []).find((s) => s.id === from);
      if (src) {
        sound.wave = src.wave;
        sound.rate = src.rate;
        sound.steps = src.steps.map((s) => ({...s}));
      }
      this.select('sfx', sound.id);
      this.$emit('changed');
    },
    deleteSound() {
      removeSound(this.selected);
      this.select('sfx', 'shoot');
      this.$emit('changed');
    },
    addNewTune(from) {
      const tune = addTune();
      const src = this.tunes.find((t) => t.key === from);
      if (src) {
        tune.tempo = src.tempo;
        tune.loop = src.loop;
        tune.lead = src.lead;
        tune.bass = src.bass;
        tune.name = `my ${src.name}`;
      }
      this.select('tune', tune.id);
      this.$emit('changed');
    },
    deleteTune() {
      removeTune(this.selected);
      this.select('tune', 'title');
      this.$emit('changed');
    },

    /* ---- effects ---------------------------------------------------- */

    resizeSfx(delta) {
      const steps = this.editSfx.steps;
      if (delta > 0 && steps.length < MAX_SFX_STEPS) {
        const last = steps[steps.length - 1] || {hz: 440, vol: 8};
        steps.push({...last});
      } else if (delta < 0 && steps.length > 1) {
        steps.pop();
      }
      this.$emit('changed');
    },
    hzToY(hz, h) {
      const t = Math.log(Math.max(HZ_LO, Math.min(HZ_HI, hz)) / HZ_LO) /
        Math.log(HZ_HI / HZ_LO);
      return h - t * h;
    },
    yToHz(y, h) {
      const t = Math.max(0, Math.min(1, 1 - y / h));
      return Math.round(HZ_LO * Math.pow(HZ_HI / HZ_LO, t));
    },
    drawBars() {
      const sfx = this.editSfx;
      if (!sfx) return;
      const paint = (canvas, value) => {
        const g = canvas && canvas.getContext && canvas.getContext('2d');
        if (!g) return;
        const h = canvas.height;
        g.fillStyle = '#1d1f23';
        g.fillRect(0, 0, canvas.width, h);
        sfx.steps.forEach((step, i) => {
          const top = value(step, h);
          g.fillStyle = '#57b894';
          g.fillRect(i * BAR + 1, top, BAR - 2, h - top);
        });
      };
      paint(this.$refs.pitch, (s, h) => this.hzToY(s.hz, h));
      paint(this.$refs.vol, (s, h) => h - (Math.max(0, Math.min(15, s.vol)) / 15) * h);
    },
    startBars(field, ev) {
      this.drawing = {field, canvas: ev.currentTarget};
      this.dragBars(ev);
    },
    dragBars(ev) {
      const d = this.drawing;
      if (!d || ev.currentTarget !== d.canvas) return;
      const r = d.canvas.getBoundingClientRect();
      const steps = this.editSfx.steps;
      const i = Math.floor((ev.clientX - r.left) / BAR);
      if (i < 0 || i >= steps.length) return;
      const y = ev.clientY - r.top;
      const h = r.height || d.canvas.height;
      if (d.field === 'hz') {
        this.$set(steps[i], 'hz', this.yToHz(y, h));
      } else {
        this.$set(steps[i], 'vol',
            Math.max(0, Math.min(15, Math.round((1 - y / h) * 15))));
      }
      this.drawBars();
      this.$emit('changed');
    },
    endDrag() {
      this.drawing = null;
      this.rollDrag = null;
    },
    playSfx() {
      previewSfx(this.currentSfx);
    },

    /* ---- tunes ------------------------------------------------------ */

    /** Write one voice's cells back into the stored tune. */
    writeVoice(voice, cells, instrument) {
      const t = this.editTune;
      if (!t) return;
      t[voice] = cellsToVoice(cells, instrument || this[voice].instrument);
      this.$emit('changed');
    },
    setInstrument(id) {
      this.writeVoice(this.voice, this[this.voice].cells, id);
    },
    setRows(value) {
      const n = Math.max(1, Math.min(MAX_TUNE_ROWS, parseInt(value, 10) || 1));
      ['lead', 'bass'].forEach((v) =>
        this.writeVoice(v, resizeCells(this[v].cells, n)));
    },
    rollCell(ev) {
      const r = this.$refs.roll.getBoundingClientRect();
      const col = Math.floor((ev.clientX - r.left - KEYS_W) / CELL_W);
      const index = NOTE_MAX - Math.floor((ev.clientY - r.top) / CELL_H);
      return {col, index};
    },
    startRoll(ev) {
      if (!this.editTune) return;
      const {col, index} = this.rollCell(ev);
      if (col < 0 || col >= this.rows || index < 0 || index > NOTE_MAX) return;
      const cells = resizeCells(this[this.voice].cells, this.rows);
      const start = noteStart(cells, col);
      const sameNote = start >= 0 && cells[start].index === index;
      if (ev.button === 2 || (sameNote && start === col)) {
        // Right-click anywhere on a note, or a click on its first cell,
        // removes it.
        if (start >= 0 && (sameNote || ev.button === 2)) {
          this.writeVoice(this.voice, eraseAt(cells, start));
        }
        return;
      }
      this.writeVoice(this.voice, setNote(eraseAt(cells, col), col, index));
      this.rollDrag = {from: col};
    },
    dragRoll(ev) {
      if (!this.rollDrag || !this.editTune) return;
      const {col} = this.rollCell(ev);
      const to = Math.max(this.rollDrag.from, Math.min(this.rows - 1, col));
      const cells = resizeCells(this[this.voice].cells, this.rows);
      this.writeVoice(this.voice, sustainTo(cells, this.rollDrag.from, to));
    },
    drawRoll() {
      const canvas = this.$refs.roll;
      const g = canvas && canvas.getContext && canvas.getContext('2d');
      if (!g || !this.currentTune) return;
      const w = canvas.width;
      const h = canvas.height;
      g.fillStyle = '#1d1f23';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i <= NOTE_MAX; i++) {
        const y = (NOTE_MAX - i) * CELL_H;
        const name = NOTE_NAMES[i % 12];
        if (name.length > 1) {
          g.fillStyle = '#17191c';
          g.fillRect(KEYS_W, y, w, CELL_H);
        }
        if (i < this.floorRow && !this.currentTune.builtin) {
          g.fillStyle = 'rgba(212,97,79,.13)';
          g.fillRect(KEYS_W, y, w, CELL_H);
        }
        if (name === 'C') {
          g.fillStyle = 'rgba(255,255,255,.5)';
          g.font = '9px sans-serif';
          g.fillText(`C${2 + i / 12}`, 4, y + CELL_H - 2);
          g.fillStyle = 'rgba(255,255,255,.12)';
          g.fillRect(KEYS_W, y + CELL_H - 1, w, 1);
        }
      }
      for (let c = 0; c <= this.rows; c++) {
        g.fillStyle = c % 4 === 0 ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.05)';
        g.fillRect(KEYS_W + c * CELL_W, 0, 1, h);
      }
      const paintVoice = (cells, colour) => {
        let index = null;
        cells.forEach((cell, c) => {
          if (cell.kind === 'note') index = cell.index;
          else if (cell.kind !== 'sustain') index = null;
          if (index == null) return;
          const x = KEYS_W + c * CELL_W;
          const y = (NOTE_MAX - index) * CELL_H;
          g.fillStyle = colour;
          // A held note runs into its neighbour; a new one starts with a gap.
          g.fillRect(x + (cell.kind === 'note' ? 2 : 0), y + 1,
              CELL_W - (cell.kind === 'note' ? 2 : 0), CELL_H - 2);
        });
      };
      const other = this.voice === 'lead' ? 'bass' : 'lead';
      paintVoice(this[other].cells, 'rgba(120,150,200,.35)');
      paintVoice(this[this.voice].cells, '#57b894');
    },
    /** Bring the notes into view: the roll is five octaves tall. */
    scrollToNotes() {
      const wrap = this.$refs.rollWrap;
      if (!wrap || !this.currentTune) return;
      const notes = [...this.lead.cells, ...this.bass.cells]
          .filter((c) => c.kind === 'note').map((c) => c.index);
      const top = notes.length ? Math.max(...notes) : 36;
      wrap.scrollTop = Math.max(0, (NOTE_MAX - top - 4) * CELL_H);
    },
    playTune() {
      if (this.playing) {
        this.stop();
        return;
      }
      const seconds = previewTune(this.currentTune, this.target);
      if (!seconds) return;
      this.playing = true;
      this.playTimer = setTimeout(() => {
        this.playing = false;
      }, seconds * 1000 + 100);
    },
    stop() {
      clearTimeout(this.playTimer);
      this.playing = false;
      stopPreview();
    },
  },
};
</script>

<style scoped>
.sound { display: flex; gap: 14px; }
.list { width: 190px; flex-shrink: 0; }
.list h5 { opacity: .6; margin-bottom: 4px; }
.item {
  padding: 6px 8px; border-radius: 4px; cursor: pointer;
  display: flex; align-items: center; gap: 6px;
}
.item:hover { background: rgba(255,255,255,.05); }
.item.sel { background: rgba(87,184,148,.16); }
.nm { flex: 1; font-size: 13px; }
.meta { font-size: 11px; opacity: .5; }
.editor { flex: 1; min-width: 0; }
.head { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }
.name { max-width: 220px; }
.row { display: flex; gap: 14px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }
.narrow { max-width: 130px; }
.tiny { max-width: 70px; }
.len { font-size: 12px; opacity: .65; }
.label { font-size: 12px; margin: 8px 0 4px; }
.label span { opacity: .5; margin-left: 6px; }
.bars { display: block; border-radius: 4px; cursor: crosshair; }
.roll-wrap {
  max-height: 400px; overflow: auto; border-radius: 4px;
  border: 1px solid rgba(255,255,255,.08);
}
.roll { display: block; cursor: crosshair; }
.roll.readonly { cursor: default; }
.note { font-size: 12px; opacity: .6; max-width: 660px; line-height: 1.5; margin-top: 10px; }
.problem {
  font-size: 12px; line-height: 1.45; padding: 6px 8px; max-width: 660px;
  margin-top: 6px; border-radius: 4px; border-left: 3px solid;
}
.problem.warning { border-color: #d8a94a; background: rgba(216,169,74,.09); }
.problem.error { border-color: #d4614f; background: rgba(212,97,79,.1); }
</style>
