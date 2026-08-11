/**
 * Sync tests/fixtures/expected/*.md from the hand-authored P2 registry specs.
 *
 * This does NOT capture runtime extract/format output. It only materializes
 * p2-registry.ts expectedMarkdown into reviewable .md files.
 *
 * Usage: node scripts/generate-p2-goldens.mjs
 */

import { writeFileSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const genTestPath = join(root, 'tests', 'unit', '_sync-p2-goldens.test.ts');

const genTestSource = `/**
 * Temporary: write expected/*.md from P2_FIXTURES.expectedMarkdown (registry).
 */
import { describe, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { P2_FIXTURES } from '../fixtures/p2-registry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXPECTED_DIR = join(__dirname, '..', 'fixtures', 'expected');

describe('sync P2 goldens from registry', () => {
  it('writes expected/*.md from intentional expectedMarkdown', () => {
    mkdirSync(EXPECTED_DIR, { recursive: true });
    for (const fixture of P2_FIXTURES) {
      if (!fixture.expectedMarkdown) continue;
      // Skip behavioral fixtures without export goldens if desired —
      // export kind always has MD; spa also has MD for in-test assert only.
      if (fixture.kind === 'spa-inject' || fixture.kind === 'iframe-gap') {
        continue;
      }
      writeFileSync(
        join(EXPECTED_DIR, fixture.id + '.md'),
        fixture.expectedMarkdown.replace(/\\r\\n/g, '\\n'),
        'utf8'
      );
    }
  });
});
`;

writeFileSync(genTestPath, genTestSource, 'utf8');

const result = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vitest', 'run', 'tests/unit/_sync-p2-goldens.test.ts'],
  { cwd: root, stdio: 'inherit', shell: true }
);

try {
  unlinkSync(genTestPath);
} catch {
  /* ignore */
}

if ((result.status ?? 1) !== 0) {
  process.exit(result.status ?? 1);
}

const expectedDir = join(root, 'tests', 'fixtures', 'expected');
const sample = join(expectedDir, 'display-none.md');
console.log('Synced P2 goldens from registry. Sample display-none.md:');
console.log(readFileSync(sample, 'utf8'));
