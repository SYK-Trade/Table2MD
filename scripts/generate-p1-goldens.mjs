/**
 * Sync tests/fixtures/expected/*.md from the hand-authored P1 registry specs.
 *
 * This does NOT capture runtime extract/format output. It only materializes
 * p1-registry.ts expectedMarkdown into reviewable .md files.
 *
 * Usage: node scripts/generate-p1-goldens.mjs
 */

import { writeFileSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const genTestPath = join(root, 'tests', 'unit', '_sync-p1-goldens.test.ts');

const genTestSource = `/**
 * Temporary: write expected/*.md from P1_FIXTURES.expectedMarkdown (registry).
 */
import { describe, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { P1_FIXTURES } from '../fixtures/p1-registry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXPECTED_DIR = join(__dirname, '..', 'fixtures', 'expected');

describe('sync P1 goldens from registry', () => {
  it('writes expected/*.md from intentional expectedMarkdown', () => {
    mkdirSync(EXPECTED_DIR, { recursive: true });
    for (const fixture of P1_FIXTURES) {
      if (!fixture.expectedMarkdown) continue;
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
  ['vitest', 'run', 'tests/unit/_sync-p1-goldens.test.ts'],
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
const sample = join(expectedDir, 'caption.md');
console.log('Synced P1 goldens from registry. Sample caption.md:');
console.log(readFileSync(sample, 'utf8'));
