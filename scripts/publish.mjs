// Stellt das gebaute Spiel online. Der Quellcode bleibt privat, das öffentliche Repo enthält nur den Inhalt von dist/.
// node scripts/publish.mjs            baut, zeigt, was sich ändert, und lädt nichts hoch
// node scripts/publish.mjs --push     veröffentlicht
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REPO = 'stefan-karger/keelburn-play';
const URL = 'https://stefan-karger.github.io/keelburn-play/';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const run = (cmd, args, cwd = '.') => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

if (run('git', ['status', '--porcelain'])) throw new Error('Erst alles committen, sonst passt die Version nicht zum Stand.');
run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']);
run(process.execPath, ['node_modules/vite/bin/vite.js', 'build']);
if (!existsSync('dist/index.html')) throw new Error('dist/index.html fehlt.');

const dir = mkdtempSync(join(tmpdir(), 'keelburn-play-'));
try {
  run('git', ['clone', '--quiet', `https://github.com/${REPO}.git`, dir]);
  for (const name of readdirSync(dir)) if (name !== '.git') rmSync(join(dir, name), { recursive: true });
  cpSync('dist', dir, { recursive: true });
  writeFileSync(join(dir, '.nojekyll'), '');
  writeFileSync(join(dir, 'README.md'), `# Keelburn

Anti-Grav-Racer im Browser. Hier liegt nur das fertig gebaute Spiel, Version ${version}.

**Spielen: ${URL}**

Gas mit W, lenken mit A und D, Boost mit der Leertaste, zurück zum Start mit R. Am besten in einem Desktop-Browser mit Tastatur oder Gamepad.
`);
  run('git', ['add', '-A'], dir);
  const changed = run('git', ['status', '--short'], dir);
  console.log(changed || 'Nichts geändert.');
  if (changed && process.argv.includes('--push')) {
    // Eigene Absenderadresse, damit keine private E-Mail im öffentlichen Verlauf steht
    const who = JSON.parse(run('gh', ['api', 'user']));
    run('git', ['-c', `user.name=${who.login}`, '-c', `user.email=${who.id}+${who.login}@users.noreply.github.com`, 'commit', '--quiet', '-m', `Keelburn ${version}`], dir);
    run('git', ['push', '--quiet', 'origin', 'HEAD:main'], dir);
    console.log(`Veröffentlicht: ${URL} (nach ein bis zwei Minuten sichtbar)`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
