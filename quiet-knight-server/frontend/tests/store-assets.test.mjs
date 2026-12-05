import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const script = fileURLToPath(new URL('../scripts/prepare-store-assets.mjs', import.meta.url));
function fixture(run) {
  const root = mkdtempSync(join(tmpdir(), 'qk-store-assets-'));
  try {
    mkdirSync(join(root, 'animal-kingdom/pieces'), { recursive: true });
    writeFileSync(join(root, 'index.html'), '<html>Quiet Knight</html>');
    writeFileSync(join(root, 'animal-kingdom/pieces/legacy.png'), 'synthetic legacy asset');
    writeFileSync(join(root, 'icon.png'), 'synthetic current icon');
    return run(root);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test('store preparation removes unused legacy assets and preserves current assets', () => fixture(root => {
  const result = spawnSync(process.execPath, [script, root], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(join(root, 'animal-kingdom')), false);
  assert.equal(readFileSync(join(root, 'icon.png'), 'utf8'), 'synthetic current icon');
  assert.equal(JSON.parse(readFileSync(join(root, 'store-packaging.json'))).excludedLegacyAssets.length, 1);
}));

test('referenced legacy art stops packaging before any asset is removed', () => fixture(root => {
  writeFileSync(join(root, 'app.js'), 'const piece = "./animal-kingdom/pieces/legacy.png";');
  const result = spawnSync(process.execPath, [script, root], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /still references legacy artwork/);
  assert.equal(existsSync(join(root, 'animal-kingdom/pieces/legacy.png')), true);
  assert.equal(existsSync(join(root, 'store-packaging.json')), false);
}));
