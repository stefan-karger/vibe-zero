// Backt die Texturen des Gleiters mit Blender. Nur nötig, wenn sich die Form in src/render/ship-model.ts ändert:
// Die Abwicklung entsteht dort und im Browser gleich, die Bilder in src/render/ship passen nur zu genau dieser Form.
// Dev-Server muss laufen: BLENDER=<Pfad zu blender.exe> node tools/blender/bake-ship.mjs [Stufen, z. B. 0,1,2] [Feinheit 0..1]
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const blender = process.env.BLENDER ?? 'D:/dev/blender/blender-5.1.2-windows-x64/blender.exe';
const levels = (process.argv[2] ?? '0,1,2').split(',').map(Number);
const quality = process.argv[3] ?? '1';
// Zum Ausprobieren: ein anderes Modell backen, ohne die Bilder im Spiel anzufassen
const model = process.env.SHIP_MODEL ?? '/src/render/ship-model.ts';
const NAMES = ['player', 'near', 'middle'];
const here = import.meta.dirname; const target = resolve(process.env.SHIP_OUT ?? resolve(here, '../../src/render/ship')); mkdirSync(target, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'limelight-bake-'));

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto(`${base}/dev/ship.html?info=0`, { waitUntil: 'load' });
  for (const level of levels) {
    const source = await page.evaluate(async ([l, url]) => JSON.stringify((await import(url)).shipBakeSource(l)), [level, model]);
    writeFileSync(join(work, `${NAMES[level]}.json`), source);
  }
} finally { await browser.close(); }

for (const level of levels) {
  console.log(NAMES[level]);
  const run = spawnSync(blender, ['--background', '--python-exit-code', '1', '--python', join(here, 'bake_ship.py'), '--',
    join(work, `${NAMES[level]}.json`), join(target, NAMES[level]), level === 0 ? '1' : '0', quality], { encoding: 'utf8' });
  console.log(run.stdout.split('\n').filter((l) => /^ {2}|fertig|Error|Traceback/.test(l)).join('\n'));
  if (run.status !== 0) { console.log(run.stdout.slice(-2000), run.stderr.slice(-3000)); process.exitCode = 1; break; }
}
rmSync(work, { recursive: true, force: true });
