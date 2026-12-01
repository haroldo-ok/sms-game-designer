#!/usr/bin/env node
/**
 * Build the published copy of the editor into docs/.
 *
 * docs/ holds two kinds of thing: the built site, which is replaced on every
 * build, and three hand-written documents (README.md, PORTING.md,
 * MEASUREMENTS.md), which are not. vue-cli empties its destination before
 * building, so the old `build:docs` script - a bare `vue-cli-service build
 * --dest docs` - deleted the documents every time it ran, and they came back
 * only if someone noticed and restored them from git.
 *
 * This keeps them: read every Markdown file in docs/, build, write them
 * back, then run the site check as before.
 *
 *   node tools/build-docs.mjs
 */

import {readdirSync, readFileSync, writeFileSync, existsSync} from 'fs';
import {join, resolve, dirname} from 'path';
import {fileURLToPath} from 'url';
import {execFileSync} from 'child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs');

const kept = existsSync(docs) ?
  readdirSync(docs).filter((f) => f.endsWith('.md'))
      .map((f) => [f, readFileSync(join(docs, f))]) : [];

const run = (cmd, args) =>
  execFileSync(cmd, args, {cwd: root, stdio: 'inherit'});

try {
  run('npx', ['vue-cli-service', 'build', '--dest', 'docs']);
} finally {
  // Written back whether or not the build succeeded: a failed build must
  // not be the thing that loses the documentation.
  kept.forEach(([f, body]) => writeFileSync(join(docs, f), body));
  console.log(`kept ${kept.map(([f]) => 'docs/' + f).join(', ') || 'nothing'}`);
}

try {
  run('git', ['add', '-A', 'docs']);
} catch (e) {
  console.log('not a git checkout: docs/ was built but not staged');
}
run('node', ['tools/check-site.mjs', 'docs']);
