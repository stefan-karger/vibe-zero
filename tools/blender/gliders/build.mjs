// Baut die Gleiter aus Blender fertig zusammen und legt sie nach src/vehicles/<name>: Netze, Zeichnung, Schatten, Maße.
// [BLENDER=<Pfad>] node tools/blender/gliders/build.mjs [parallax,undertow,longshot] [--paint] [--bake] [--quality 0..1]
// Ohne --bake bleiben die gebackenen Bilder, wie sie sind; sie gelten nur für genau diese Form. --paint nimmt die Formen vom letzten Mal und lackiert nur neu.
await import('../../../scripts/ts-resolve.mjs');
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
const { assemble, pack } = await import('./assemble.ts'); const { LIVERIES } = await import('./liveries.ts');

const args = process.argv.slice(2); const flag = (name) => args.includes(name); const quality = flag('--quality') ? args[args.indexOf('--quality') + 1] : '1';
const forms = (args[0] && !args[0].startsWith('--') ? args[0] : Object.keys(LIVERIES).join()).split(',');
const here = import.meta.dirname; const root = resolve(here, '../../..'); const blender = process.env.BLENDER ?? 'blender';
const work = resolve(root, 'node_modules/.cache/gliders'); mkdirSync(work, { recursive: true });
const run = (script, ...rest) => new Promise((done, fail) => {
  const p = spawn(blender, ['--background', '--python-exit-code', '1', '--python', script, '--', ...rest]); let text = '';
  p.stdout.on('data', (d) => { text += d; }); p.stderr.on('data', (d) => { text += d; });
  p.on('close', (code) => { console.log(text.split('\n').filter((l) => /FERTIG|fertig| KB/.test(l)).join('\n')); if (code) fail(Error(text.slice(-3000))); else done(); });
});
const LEVELS = [0, 1, 2, 3]; const NAMES = ['player', 'near', 'middle'];

if (!flag('--paint')) await Promise.all(forms.map(async (f) => { for (const l of LEVELS) await run(resolve(here, 'export.py'), f, String(l), resolve(work, `${f}-${l}.json`)); }));

const browser = await chromium.launch({ channel: 'chrome' }); const page = await browser.newPage();
/** SVG als Bild: fürs Backen und fürs Spiel. */
const raster = async (svg, scale = 1) => Buffer.from((await page.evaluate(async ([s, k]) => {
  const img = new Image(); img.src = `data:image/svg+xml,${encodeURIComponent(s)}`; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL();
}, [svg, scale])).split(',')[1], 'base64');

for (const f of forms) {
  const target = resolve(root, 'src/vehicles', f); mkdirSync(target, { recursive: true });
  const raws = LEVELS.map((l) => JSON.parse(readFileSync(resolve(work, `${f}-${l}.json`), 'utf8')));
  const made = raws.map((r) => assemble(r, raws[0], LIVERIES[f])); const [first] = raws;
  const files = { 'player.bin': gzipSync(pack([made[0].geometry]), { level: 9 }), 'fleet.bin': gzipSync(pack(made.slice(1).map((m) => m.geometry)), { level: 9 }), 'marks.png': await raster(made[0].svg), 'seams.png': await raster(made[1].svg, 0.5) };
  for (const [name, data] of Object.entries(files)) writeFileSync(resolve(target, name), data);
  writeFileSync(resolve(target, 'shape.json'), `${JSON.stringify({ jets: first.jets, seat: first.seat, reach: first.reach, joints: first.joints.map((j) => ({ hinge: j.hinge.map((x) => +x.toFixed(4)), axis: j.axis.map((x) => +x.toFixed(4)), angle: j.angle })) }, null, 2)}\n`);
  console.log(f, made.map((m) => m.geometry.index.count / 3).join(' / '), 'Dreiecke,', Object.entries(files).map(([n, d]) => `${n} ${(d.length / 1024).toFixed(0)} KB`).join(', '));
  if (!flag('--bake')) continue;
  const png = `data:image/png;base64,${(await raster(made[0].svg)).toString('base64')}`;
  for (const l of [0, 1, 2]) {
    const g = assemble(raws[l], raws[0], LIVERIES[f], true).geometry; const attributes = Object.fromEntries(['position', 'normal', 'aBake', 'aMap', 'aId', 'aColor'].map((k) => [k, Array.from(g.attributes[k].array)]));
    // Carbon hat keine Fugen: Fürs Backen zeigt es auf die leere Ecke der Zeichnung
    const weave = g.attributes.aSurf; for (let i = 0; i < weave.count; i++) if (weave.getZ(i) > 0.5) { attributes.aMap[i * 2] = Math.round((1 - 2 / 1024) * 65535); attributes.aMap[i * 2 + 1] = Math.round((1 - 2 / 2048) * 65535); }
    const soot = first.jets.filter((j) => j.x >= 0).map((j) => ({ x: j.x, y: j.y, sx: j.stretch?.[0] ?? 1, sy: j.stretch?.[1] ?? 1, near: j.r * 1.15, far: j.r * 1.15 + 0.28, from: j.exit - 0.75, to: j.exit }));
    writeFileSync(resolve(work, `${f}-bake-${l}.json`), JSON.stringify({ size: [2048, 1024, 512][l], drawing: png, index: Array.from(g.index.array), attributes, soot }));
    await run(resolve(here, '../bake_ship.py'), resolve(work, `${f}-bake-${l}.json`), resolve(target, NAMES[l]), l === 0 ? '1' : '0', quality);
  }
}
await browser.close();
