// Store packaging only. Historical source and installed users' data are untouched.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const output = resolve(process.argv[2] || 'dist');
if (!existsSync(join(output, 'index.html'))) throw new Error('Build the frontend before preparing store assets.');
const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]);
const legacy = join(output, 'animal-kingdom');
// A reference in any shipped program/style/document means exclusion is unsafe.
for (const file of files(output)) {
  if (/\.(?:js|css|html|json|webmanifest)$/.test(file) && !file.startsWith(legacy + '/')) {
    if (/animal-kingdom\/pieces\//.test(readFileSync(file, 'utf8'))) {
      throw new Error(`Store build still references legacy artwork: ${relative(output, file)}`);
    }
  }
}
const excluded = existsSync(legacy) ? files(legacy).map(file => ({
  path: relative(output, file),
  sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
})) : [];
if (existsSync(legacy)) rmSync(legacy, { recursive: true });
const evidence = {
  sourceCommit: process.env.GITHUB_SHA || 'local-unverified',
  version: process.env.QK_APP_VERSION || 'development',
  excludedLegacyAssets: excluded,
  reason: 'Unused legacy Animal Kingdom artwork has unverified redistribution provenance.',
  sourceAssetsPreserved: true,
};
writeFileSync(join(output, 'store-packaging.json'), JSON.stringify(evidence, null, 2) + '\n');
console.log(`Store output checked; excluded ${excluded.length} unused legacy asset files.`);
