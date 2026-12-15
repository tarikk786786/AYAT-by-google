import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const buildDir = process.argv[2] ?? 'dist';
const manifest = JSON.parse(readFileSync(join(buildDir, '.vite', 'manifest.json'), 'utf8'));
const visited = new Set();
const scripts = new Set();

function collectStaticScripts(key) {
  if (visited.has(key)) return;
  visited.add(key);
  const chunk = manifest[key];
  if (!chunk) throw new Error(`Missing Vite manifest entry: ${key}`);
  if (chunk.file.endsWith('.js')) scripts.add(chunk.file);
  for (const dependency of chunk.imports ?? []) collectStaticScripts(dependency);
}

collectStaticScripts('index.html');
if (!scripts.size) throw new Error('No startup JavaScript found in the Vite manifest.');

let bytes = 0;
let gzipBytes = 0;
for (const file of scripts) {
  const contents = readFileSync(join(buildDir, file));
  bytes += contents.length;
  gzipBytes += gzipSync(contents).length;
}

const kib = 1024;
console.log(`Startup JavaScript: ${(bytes / kib).toFixed(1)} KiB raw, ${(gzipBytes / kib).toFixed(1)} KiB gzip across ${scripts.size} file(s).`);
if (bytes > 800 * kib || gzipBytes > 250 * kib) {
  console.error('Startup JavaScript exceeds the budget of 800 KiB raw or 250 KiB gzip.');
  process.exitCode = 1;
}
