/** Prépare release/ : l'extension et le site en .zip, et leurs empreintes. Deux exécutions donnent les mêmes fichiers. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const root = fileURLToPath(new URL('..', import.meta.url)), { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const files = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)])).sort();

function zip(dir) {
  const parts = [], index = []; let at = 0;
  for (const f of files(dir)) {
    const name = Buffer.from(relative(dir, f).replaceAll('\\', '/')), data = readFileSync(f), packed = deflateRawSync(data, { level: 9 });
    // Champs communs : version 2.0, noms en UTF-8, compression, date fixe (1er janvier 1980).
    const head = Buffer.alloc(26); [20, 0x0800, 8, 0, 33].forEach((v, i) => head.writeUInt16LE(v, i * 2));
    head.writeUInt32LE(crc32(data), 10); head.writeUInt32LE(packed.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), head, name, packed]), tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, tail, name])); parts.push(local); at += local.length;
  }
  const dirs = Buffer.concat(index), end = Buffer.alloc(18); end.writeUInt16LE(index.length, 4); end.writeUInt16LE(index.length, 6); end.writeUInt32LE(dirs.length, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, dirs, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

const env = { ...process.env }; delete env.KEYGUARD_E2E_HOSTS; // jamais d'accès de test dans un paquet
for (const s of ['build', 'build:extension']) execFileSync('npm', ['run', '-s', s], { cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'] });
if (JSON.parse(readFileSync(join(root, 'dist-extension/manifest.json'), 'utf8')).host_permissions) throw new Error('accès de test dans l’extension');
mkdirSync(join(root, 'release'), { recursive: true });
const sums = [['extension', 'dist-extension'], ['site', 'dist']].map(([n, d]) => {
  const name = `keyguard-${n}-${version}.zip`, data = zip(join(root, d)); writeFileSync(join(root, 'release', name), data);
  console.log(`release/${name}  ${(data.length / 1e6).toFixed(2)} Mo`);
  return `${createHash('sha256').update(data).digest('hex')}  ${name}\n`;
});
writeFileSync(join(root, 'release/SHA256SUMS'), sums.join(''));
