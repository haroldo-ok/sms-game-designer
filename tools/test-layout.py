#!/usr/bin/env python3
"""
Layout tests: the built editor in a real browser.

Everything else in the suite runs the editor in jsdom, which does not lay
anything out - every element is 0 x 0 and every canvas is blank - so it
cannot see a bug that is only a matter of size. Two of those reached users:

  - The block editor on an actor's Events tab showed for a split second and
    then vanished. Blockly's injection div is height: 100%, which resolved
    only while Vuetify's tab animation gave the container an explicit
    height; afterwards it was 0 px tall with overflow hidden.
  - The Sound tab's canvases went blank when an effect was made longer or a
    tune's step count changed: setting a canvas's size erases it, and the
    redraw ran before Vue applied the new size.

This drives the built dist/ in Chrome with Playwright and measures. It is
skipped, not failed, when Playwright or a Chrome is not installed.

  npm run build && python3 tools/test-layout.py
"""

import functools
import http.server
import os
import shutil
import sys
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')

passed = 0
failed = 0


def check(name, cond, detail=''):
    global passed, failed
    if cond:
        passed += 1
        print(f'  ok    {name}')
    else:
        failed += 1
        print(f'  FAIL  {name}')
        if detail:
            print(f'        {detail}')


def find_chrome():
    for path in (os.environ.get('CHROME'), '/usr/bin/google-chrome',
                 '/usr/bin/chromium', '/usr/bin/chromium-browser',
                 shutil.which('google-chrome') or '', shutil.which('chromium') or ''):
        if path and os.path.exists(path):
            return path
    return None


# How much of a canvas is drawn on: pixels that are not the editor's
# background. A wiped canvas is all transparent.
INK = """(sel) => {
  const c = document.querySelector(sel);
  if (!c) return -1;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] && (d[i] + d[i + 1] + d[i + 2]) > 200) n++;
  return n;
}"""


def run(chrome, port):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 1600, 'height': 900})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(f'http://localhost:{port}/')
        page.wait_for_selector('text=Open')
        page.click('text=Open')
        page.locator('.example-item', has_text='SG').first.click()
        page.wait_for_timeout(1200)
        tab = lambda name: page.click(f'.main-pane > .v-tabs .v-tab:has-text("{name}")')

        print('\nblock editor')
        tab('Actors')
        page.locator('.item', has_text='Bug').first.click()
        page.get_by_role('tab', name='Events').click()
        page.locator('.v-chip', has_text='on destroy').click()
        # Long enough for every tab animation to have finished: the bug
        # was that the workspace was right during the animation and wrong
        # after it.
        page.wait_for_timeout(1200)
        size = page.evaluate("""() => {
          const host = document.querySelector('.blockly-host');
          const inj = document.querySelector('.injectionDiv');
          const svg = document.querySelector('svg.blocklySvg');
          const r = (e) => e ? Math.round(e.getBoundingClientRect().height) : -1;
          return {host: r(host), inj: r(inj), svg: r(svg)};
        }""")
        check('an actor\'s event script is visible once the tab has settled',
              size['inj'] >= 200 and size['inj'] == size['host'],
              f'host {size["host"]} px tall, Blockly\'s box {size["inj"]} px')
        check('Blockly is sized to its box, not to what it saw mid-animation',
              abs(size['svg'] - size['inj']) <= 1,
              f'svg {size["svg"]} px in a {size["inj"]} px box')
        visible = page.evaluate("""() => {
          const inj = document.querySelector('.injectionDiv').getBoundingClientRect();
          return [...document.querySelectorAll('.blocklyBlockCanvas > g')].some((g) => {
            const r = g.getBoundingClientRect();
            return r.height > 0 && r.top >= inj.top && r.top < inj.bottom;
          });
        }""")
        check('its blocks are on screen', visible,
              'no block lies inside the workspace\'s visible area')

        print('\nsound editor')
        tab('Sound')
        page.wait_for_timeout(500)
        page.click('.add-sound')
        page.wait_for_timeout(300)
        before = page.evaluate(INK, 'canvas.pitch')
        page.click('.longer')
        page.wait_for_timeout(300)
        after = page.evaluate(INK, 'canvas.pitch')
        check('the effect is still drawn after making it longer',
              after > before * 0.9 and after > 0,
              f'{before} drawn pixels before, {after} after')
        check('so is its loudness', page.evaluate(INK, 'canvas.vol') > 0,
              'the loudness bars were wiped')
        page.click('.add-tune')
        page.wait_for_timeout(300)
        before = page.evaluate(INK, 'canvas.roll')
        page.fill('.steps input', '16')
        page.keyboard.press('Tab')
        page.wait_for_timeout(300)
        after = page.evaluate(INK, 'canvas.roll')
        check('the piano roll is still drawn after changing the step count',
              after >= before > 0, f'{before} drawn pixels before, {after} after')

        print('\npixel editor')
        tab('Actors')
        page.locator('.item', has_text='Ship').first.click()
        page.get_by_role('tab', name='Animations').click()
        page.wait_for_timeout(500)
        before = page.evaluate("""() => {
          const c = [...document.querySelectorAll('canvas')].find((c) =>
            c.offsetParent && c.width >= 64 && c.width === c.height);
          if (!c) return -1;
          c.dataset.probe = '1';
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
          return n;
        }""")
        page.locator('.v-select', has_text='16x16').first.click()
        page.locator('.v-menu__content .v-list-item', has_text='8x16').click()
        page.wait_for_timeout(400)
        after = page.evaluate("""() => {
          const c = document.querySelector('canvas[data-probe]') ||
            [...document.querySelectorAll('canvas')].find((c) =>
              c.offsetParent && c.width >= 64 && c.height === c.width * 2);
          if (!c) return -1;
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
          return n;
        }""")
        check('the sprite is still drawn after changing the actor\'s size',
              before > 0 and after > 0, f'{before} drawn pixels before, {after} after')

        check('no error escaped the page', not errors, '; '.join(errors[:3]))
        browser.close()


def main():
    try:
        import playwright  # noqa: F401
    except ImportError:
        print('  skipped (pip install playwright)')
        return 0
    chrome = find_chrome()
    if not chrome:
        print('  skipped (no Chrome found; set CHROME=/path/to/chrome)')
        return 0
    if not os.path.exists(os.path.join(DIST, 'index.html')):
        print('  skipped (run npm run build first)')
        return 0

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    handler = functools.partial(Quiet, directory=DIST)
    server = http.server.ThreadingHTTPServer(('localhost', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        run(chrome, server.server_address[1])
    finally:
        server.shutdown()
    print(f'\n{passed} passed, {failed} failed\n')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
