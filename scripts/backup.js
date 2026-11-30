// PostgreSQL zaxira nusxasi: npm run backup  →  backups/edumind-YYYY-MM-DD_HH-mm.dump (oxirgi 14 tasi saqlanadi)
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '../.env') });
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '../backups');
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
const file = path.join(dir, `${process.env.DB_NAME}-${stamp}.dump`);
const env = { ...process.env, PGPASSWORD: process.env.DB_PASSWORD };

execFileSync('pg_dump', ['-h', process.env.DB_HOST, '-p', process.env.DB_PORT || '5432', '-U', process.env.DB_USER, '-F', 'c', '-f', file, process.env.DB_NAME], { env, stdio: 'inherit' });
console.log(`✅ Zaxira: ${file}`);

const keep = Number(process.env.BACKUP_KEEP || 14);
fs.readdirSync(dir).filter((f) => f.endsWith('.dump')).sort().reverse().slice(keep)
  .forEach((f) => fs.unlinkSync(path.join(dir, f)));
