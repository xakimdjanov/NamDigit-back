// Zaxiradan tiklash: npm run restore -- backups/<fayl>.dump
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '../.env') });
const { execFileSync } = require('child_process');
const fs = require('fs');

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error('Foydalanish: npm run restore -- backups/<fayl>.dump');
  process.exit(1);
}
const env = { ...process.env, PGPASSWORD: process.env.DB_PASSWORD };
execFileSync('pg_restore', ['-h', process.env.DB_HOST, '-p', process.env.DB_PORT || '5432', '-U', process.env.DB_USER, '-d', process.env.DB_NAME, '--clean', '--if-exists', '--no-owner', file], { env, stdio: 'inherit' });
console.log('✅ Baza tiklandi');
