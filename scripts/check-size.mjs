import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = resolve('dist');
const budget = 92160;

async function collect(directory, files) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await collect(path, files);
    } else if (entry.isFile() && /\.(?:js|css)$/i.test(entry.name)) {
      files.push(path);
    }
  }
}

async function main() {
  const files = [];
  await collect(root, files);
  files.sort();

  if (!files.some(path => /\.js$/i.test(path))) {
    throw new Error('No built JavaScript found in dist/');
  }

  let total = 0;
  console.log('Gzip level 9, individual assets');
  for (const path of files) {
    const bytes = gzipSync(await readFile(path), { level: 9 }).byteLength;
    const name = relative(root, path).split(sep).join('/');
    console.log(`${String(bytes).padStart(8)} B  ${name}`);
    total += bytes;
  }

  console.log(`Total ${total} B (${(total / 1024).toFixed(2)} KiB) / ${budget} B`);
  if (total > budget) {
    console.error(`Size budget exceeded by ${total - budget} B`);
    process.exitCode = 1;
  } else {
    console.log(`${budget - total} B remaining`);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
