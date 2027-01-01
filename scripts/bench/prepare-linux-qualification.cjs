const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const source = path.resolve(__dirname, '../..');
const dest = path.resolve(process.argv[2] || '');
const relativeDest = path.relative(source, dest);
if (!process.argv[2] || (!path.isAbsolute(relativeDest) && relativeDest !== '..' && !relativeDest.startsWith('..' + path.sep)) || fs.existsSync(dest)) {
  throw Error('Supply a fresh destination outside the repository');
}
const excluded = name => name.startsWith('.env') ||
  ['bonney', 'node_modules', '.git', '.assetpack', '.vite', '.cache', '.codex', '.agents', '.aws', 'coverage', 'playwright-report', 'e2e'].includes(name) ||
  /^dist(?:$|-)/.test(name) || /^test-results/.test(name) || name.endsWith('.tsbuildinfo');
let files = 0, bytes = 0;
const skippedSymlinks = [];
const sourceHashes = {};
function copy(relative) {
  const from = path.join(source, relative), to = path.join(dest, relative);
  const stat = fs.lstatSync(from);
  if (stat.isSymbolicLink()) { skippedSymlinks.push(relative); return; }
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) if (!excluded(name)) copy(path.join(relative, name));
  } else if (stat.isFile()) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    // Hash the copied source as well as fixtures/tooling, excluding all environment files before reads.
    sourceHashes[relative.split(path.sep).join('/')] = crypto.createHash('sha256').update(fs.readFileSync(to)).digest('hex');
    files++; bytes += stat.size;
  }
}
for (const relative of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json', 'tsconfig.json',
  'README.md', 'AGENTS.md', 'INSTRUCTIONS.md', 'apps/client', 'apps/server', 'packages/shared', 'packages/engine',
  'packages/gamepad-input', 'scripts/bench', 'scripts/assets', 'raw-assets/fighters{m}', 'docs/assets/REPLACING-FIGHTER-ART.md']) copy(relative);
fs.copyFileSync(path.join(source, 'scripts/bench/Dockerfile.linux-qualification'), path.join(dest, 'Dockerfile'));
fs.writeFileSync(path.join(dest, '.dockerignore'), '**/.env*\n**/node_modules\n**/.git\n');
const report = { date: new Date().toISOString(), kind: 'Filtered current worktree including untracked files; not a clean checkout', files, bytes,
  skippedSymlinks, sourceHashes, excluded: ['environment filenames before reading', 'bonney', 'node_modules', 'dist and dist-*', 'test-results*', 'private tool directories', 'e2e', 'unneeded documentation'] };
fs.writeFileSync(path.join(dest, 'qualification-source.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ dest, files, bytes, skippedSymlinks }));
