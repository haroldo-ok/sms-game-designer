/**
 * Export a game as something you can put on a website: the ROM, the
 * emulator, and one page that runs it.
 *
 * The README promised this from the start and the Export menu never had
 * it. Everything needed is already in the editor's own folder - the same
 * trimmed EmulatorJS that Play uses - so the bundle is made by copying
 * those files, listed in the emulator's manifest, into a zip beside the ROM.
 * Nothing is fetched from anywhere else, and the result makes no request to
 * anywhere else either: unzip it onto any static host, or an itch.io HTML
 * game page, and it plays.
 *
 * The zip is assembled by a function that takes its file reader as an
 * argument, so the test suite can build one from disk and check that every
 * file the page will ask for is in it.
 */

import JSZip from 'jszip';

/** The files the emulator is made of, from its manifest. */
export function manifestFiles(manifest) {
  return String(manifest).split('\n')
      .map((line) => /^[0-9a-f]{64}\s+(\S+)$/.exec(line.trim()))
      .filter(Boolean)
      .map((m) => m[1]);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;',
  }[c]));
}

/** The page: a title, the screen, and the emulator's own configuration. */
export function playablePage({title, core, romFile}) {
  const name = escapeHtml(title || 'Game');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<style>
  html, body { height: 100%; margin: 0; background: #111; color: #ddd;
    font-family: system-ui, sans-serif; }
  body { display: flex; flex-direction: column; align-items: center;
    justify-content: center; }
  h1 { font-size: 16px; font-weight: 600; margin: 0 0 10px; }
  #screen { width: min(96vw, 133vh, 768px); aspect-ratio: 256 / 192;
    background: #000; }
  p { font-size: 12px; opacity: .6; margin: 10px 0 0; }
</style>
</head>
<body>
<h1>${name}</h1>
<div id="screen"><div id="game"></div></div>
<p>Made with SMS Game Designer. Arrow keys to move; the emulator's menu
shows the buttons.</p>
<script>
  // This has to be served over http(s): browsers will not load the
  // emulator core from a file:// page.
  EJS_player = '#game';
  EJS_core = ${JSON.stringify(core)};
  EJS_gameUrl = ${JSON.stringify(romFile)};
  EJS_gameName = ${JSON.stringify(romFile)};
  EJS_pathtodata = 'emulator/';
  EJS_threads = false;
  EJS_startOnLoaded = true;
</script>
<script src="emulator/loader.js"></script>
</body>
</html>
`;
}

/**
 * @param {object} opts
 * @param {Uint8Array} opts.rom
 * @param {object} opts.target   a target profile
 * @param {string} opts.title    the game's name, for the page
 * @param {(path: string) => Promise<ArrayBuffer|Uint8Array|string>} opts.read
 *        reads one file of the emulator folder, by its path inside it
 * @return {Promise<JSZip>}
 */
export async function buildPlayable({rom, target, title, read}) {
  if (!target.bundledEmulator) {
    throw new Error(`There is no ${target.label} emulator bundled with the ` +
      'editor, so a playable page cannot be made for it. Export the ROM ' +
      'instead.');
  }
  const manifest = await read('MANIFEST.txt');
  const text = typeof manifest === 'string' ?
    manifest : new TextDecoder().decode(manifest);
  const files = manifestFiles(text);
  if (!files.length) throw new Error('The emulator manifest lists no files.');

  const zip = new JSZip();
  const romFile = `game.${target.romExt}`;
  zip.file(romFile, rom);
  zip.file('index.html', playablePage({title, core: target.emulatorCore, romFile}));
  const dir = zip.folder('emulator');
  dir.file('MANIFEST.txt', text);
  // The licence is not in the manifest's hashed list on every build, and
  // the emulator is GPL: it travels with every copy.
  const all = files.includes('LICENSE-EmulatorJS') ?
    files : [...files, 'LICENSE-EmulatorJS'];
  for (const path of all) {
    dir.file(path, await read(path));
  }
  zip.file('README.txt',
      `${title || 'Game'}\n\nA playable web page, made with SMS Game ` +
    'Designer.\n\nPut this folder on any web host - or zip it and upload ' +
    'it as an HTML game on\nitch.io - and open index.html. It has to be ' +
    'served over http(s); opening\nindex.html straight from disk will not ' +
    `work.\n\n${romFile} is the cartridge itself, and runs in any ` +
    `${target.label}\nemulator or on real hardware.\n\nThe emulator is ` +
    'EmulatorJS (GPL-3.0); see emulator/LICENSE-EmulatorJS.\n');
  return zip;
}
