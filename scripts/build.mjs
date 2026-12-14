import { execFileSync } from 'node:child_process';
import { cp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../dist/', import.meta.url);
const output = new URL('../build/', import.meta.url);
const index = await readFile(new URL('index.html', source), 'utf8');

for (const [, reference] of index.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
  if (reference.startsWith('#') || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(reference)) continue;
  const asset = new URL(reference, source);
  await stat(asset);
}

for (const file of await readdir(source, { recursive: true })) {
  if (!file.endsWith('.js')) continue;
  execFileSync(process.execPath, ['--check', fileURLToPath(new URL(file, source))], { stdio: 'inherit' });
}

await rm(output, { recursive: true, force: true });
await cp(source, output, { recursive: true });
console.log('Gotowa strona znajduje się w katalogu build/.');
