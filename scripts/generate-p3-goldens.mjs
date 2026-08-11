/**
 * Sync tests/fixtures/expected/*.md from the hand-authored P3 registry specs.
 *
 * This does NOT capture runtime extract/format output. It only materializes
 * p3-registry.ts expectedMarkdown into reviewable .md files.
 *
 * Usage: node scripts/generate-p3-goldens.mjs
 */

import { writeFileSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const genTestPath = join(root, 'tests', 'unit', '_sync-p3-goldens.test.ts');

const genTestSource = `/**
 * Temporary: write expected/*.md from P3_FIXTURES.expectedMarkdown (registry).
 */
import { describe, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { P3_FIXTURES } from '../fixtures/p3-registry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXPECTED_DIR = join(__dirname, '..', 'fixtures', 'expected');

describe('sync P3 goldens from registry', () => {
  it('writes expected/*.md from intentional expectedMarkdown', () => {
    mkdirSync(EXPECTED_DIR, { recursive: true });
    for (const fixture of P3_FIXTURES) {
      if (!fixture.expectedMarkdown) continue;
      if (fixture.kind === 'out-of-scope') continue;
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
  ['vitest', 'run', 'tests/unit/_sync-p3-goldens.test.ts'],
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
const sample = join(expectedDir, 'rtl-text.md');
console.log('Synced P3 goldens from registry. Sample rtl-text.md:');
console.log(readFileSync(sample, 'utf8'));
