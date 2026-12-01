# Changelog

## 0.1.1

### Fixed

- **The block editor on an actor's Events tab vanished** a moment after
  opening, leaving nothing to click (reported on itch.io; Firefox and Edge
  on Windows, reproduced in Chrome). Blockly's injection div is
  `height: 100%` of a host sized by flex, which a percentage cannot
  resolve; it had a height only while Vuetify's tab animation set one on
  the container. The div now fills its host absolutely, and the workspace
  re-measures whenever the host changes size. The room script was not
  affected because it is not inside a second set of tabs.
- **The Sound tab's canvases went blank** after making an effect longer or
  shorter, or changing a tune's step count, until the next stroke redrew
  them. Setting a canvas's size erases it, and the redraw ran before Vue
  applied the new size. They now redraw after each update.
- **The same happened to the pixel editor** when an actor's size changed.

### Tests

- `tools/test-layout.py` drives the built editor in Chrome and measures it.
  The rest of the suite runs in jsdom, which lays nothing out, so none of
  these three could have been caught there; this test fails on all three
  with the old code. It is skipped when Playwright or Chrome is missing.

## 0.1.0

### Sound you make yourself

- A **Sound** tab. Effects are drawn as bars of pitch and loudness, one a
  frame; tunes are written on a two-voice piano roll. Both can be heard in
  the browser before building.
- Authored effects and tunes appear in the `play sound` and `play music`
  blocks, and a room's music and the title and game over tunes are now
  settings (Rooms tab, Game tab) rather than things only a project file
  could say.
- The effect table's offsets are 16-bit, so a project is not limited to the
  two or so extra effects a byte offset had room for.
- The lint checks an authored tune note by note, and warns about notes the
  target's sound chip cannot reach.

### ColecoVision and MSX

- Both are now built and played by the test suite, shooter and platformer,
  on headless machines added to `tools/sms.py`.
- Painted rooms work on the SG-1000, ColecoVision and MSX. They were
  refused there before. Tiles are converted to the TMS9918's two colours a
  row, and the editor previews rooms, tiles and sprites as that console
  will draw them.
- Terrain collision on those machines reads the room's table from ROM
  (`engine/terrain_rom.bas`) instead of a 768-byte RAM copy that did not
  fit.
- Sound effects work on the MSX (`engine/sfx_ay.bas`). They were silent.

### Editing

- Undo and redo for the whole project: Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y, and
  two toolbar buttons. Blockly's own undo is switched off in favour of it,
  so one keypress undoes one thing.
- The pixel editor has a fill tool, flip in both directions, nudge with
  wrap-around, copy and paste between frames and tiles, and a 64-colour
  picker for changing a palette entry.
- A title screen section on the Game tab: name, second line, title music,
  game over music.
- Export → Playable web page: a zip with the ROM, the bundled emulator and
  an `index.html`.

### Fixed

- Every built-in tune played its melody over a silent bass line on the
  Master System, SG-1000 and ColecoVision: the bass notes were below the
  SN76489's range, which CVBasic's player mutes.
- The game over sting was never played by any project.
- Cavern Run's title screen had no name and no music; its `title` block was
  inside the first room, where nothing reads it.
- Every checkbox in the editor was invisible, along with the close buttons
  and the player's star: Vuetify drew them with an icon font the page never
  loaded. Icons are now SVG paths in the bundle.
- The block editor fetched its trashcan, arrows and sounds from Blockly's
  demo site on every load. They are now served from the editor's own folder,
  so it really does make no outside request and works offline.
- "Frames held" was drawn on top of the animation's name.
- A right click in the pixel editor painted a pixel before picking a colour.
- Clear in the pixel editor did not register as a change, so a cleared
  frame was not autosaved until something else was edited.
- TMS9918 sprites previewed in palette entry 1 instead of the colour the
  console would use.
- The source export's README gave Master System build commands whatever
  the project's console was.
- After changing console, Export ROM offered the previous console's ROM
  under the new file extension.
- A quote or backslash in the title text was a compile error.
- A Shoot behaviour naming a sound that did not exist emitted
  `sfx_id = -1`.
- `npm run build:docs` deleted the Markdown files in `docs/`.

### Tests

- The playtest runner reported only the last twelve lines of a failing
  playtest and skipped every game after it; it now reports each check.
- The store tests ran their async tests without awaiting them, so those
  were reported as passing before they had run.
- The component render tests could not load a component that imported
  anything.
- New suites: `tools/test-sound.mjs`, `tools/test-pixels.mjs`.
