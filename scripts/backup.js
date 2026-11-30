/**
 * Database backup: `npm run db:backup [label]` writes backups/<label>-<timestamp>.dump with pg_dump
 * (custom format, restore with pg_restore) and keeps the newest BACKUP_KEEP files (default 20).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}
const url = process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL (in .env) first.'); process.exit(1); }

const dir = path.resolve(root, process.env.BACKUP_DIR || 'backups');
fs.mkdirSync(dir, { recursive: true });
const label = (process.argv[2] || 'backup').replace(/[^a-z0-9-]/gi, '-');
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const file = path.join(dir, `${label}-${stamp}.dump`);
try {
  execFileSync('pg_dump', ['--format=custom', '--no-owner', `--file=${file}`, url], { stdio: ['ignore', 'inherit', 'inherit'] });
} catch {
  console.error('pg_dump failed. Is the PostgreSQL client installed and DATABASE_URL correct?');
  process.exit(1);
}
const keep = Math.max(1, Number(process.env.BACKUP_KEEP) || 20);
const dumps = fs.readdirSync(dir).filter(name => name.endsWith('.dump')).map(name => ({ name, time: fs.statSync(path.join(dir, name)).mtimeMs })).sort((a, b) => b.time - a.time);
for (const old of dumps.slice(keep)) fs.unlinkSync(path.join(dir, old.name));
console.log(`Saved ${path.relative(root, file)} (${(fs.statSync(file).size / 1024).toFixed(0)} KB). Restore with: pg_restore --clean --if-exists -d "$DATABASE_URL" ${path.relative(root, file)}`);
