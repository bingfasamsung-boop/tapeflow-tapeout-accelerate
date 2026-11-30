import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
const manifest = await readFile(new URL('../deployments/public.sha256', import.meta.url), 'utf8');
const files = await readdir(publicDirectory, { recursive: true, withFileTypes: true });
const entries = new Map(files.filter(file => file.isFile()).map(file => {
  const absolute = path.join(file.parentPath, file.name);
  return [path.relative(publicDirectory, absolute).split(path.sep).join('/'), absolute];
}));

for (const line of manifest.trim().split(/\r?\n/)) {
  const match = /^([a-f0-9]{64})\s+\.\/(.+)$/.exec(line);
  if (!match) throw new Error('Malformed release manifest line');
  const [, expected, filename] = match;
  const absolute = entries.get(filename);
  if (!absolute) throw new Error('Missing release asset ' + filename);
  const actual = createHash('sha256').update(await readFile(absolute)).digest('hex');
  if (actual !== expected) throw new Error('Release hash mismatch for ' + filename);
  entries.delete(filename);
}
if (entries.size) throw new Error('Unexpected release assets ' + [...entries.keys()].join(', '));
console.log('Verified all ' + files.filter(file => file.isFile()).length + ' public release assets');
