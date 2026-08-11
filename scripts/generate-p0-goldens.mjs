/**
 * Sync tests/fixtures/expected/*.md from the hand-authored registry specs.
 *
 * This does NOT capture runtime extract/format output. It only materializes
 * p0-registry.ts expectedMarkdown into reviewable .md files.
 *
 * Usage: node scripts/generate-p0-goldens.mjs
 */

import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { unlinkSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const genTestPath = join(root, 'tests', 'unit', '_sync-p0-goldens.test.ts');

const genTestSource = `/**
 * Temporary: write expected/*.md from P0_FIXTURES.expectedMarkdown (registry).
 */
import { describe, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { P0_FIXTURES } from '../fixtures/p0-registry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXPECTED_DIR = join(__dirname, '..', 'fixtures', 'expected');

describe('sync P0 goldens from registry', () => {
  it('writes expected/*.md from intentional expectedMarkdown', () => {
    mkdirSync(EXPECTED_DIR, { recursive: true });
    for (const fixture of P0_FIXTURES) {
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
  ['vitest', 'run', 'tests/unit/_sync-p0-goldens.test.ts'],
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

// Verify files exist
const expectedDir = join(root, 'tests', 'fixtures', 'expected');
const sample = join(expectedDir, 'pipe-in-cells.md');
console.log('Synced goldens from registry. Sample pipe-in-cells.md:');
console.log(readFileSync(sample, 'utf8'));
