# Table2MD Testing Documentation

This directory contains the automated test suite for the Table2MD browser extension.

## Test Structure

```
tests/
├── unit/                      # Unit tests for pure functions and UI helpers
│   ├── setup.ts              # Global test setup (jsdom + chrome mocks)
│   ├── helpers/
│   │   └── chrome-mock.ts    # Chrome API mock factory
│   ├── popup.utils.test.ts   # Tests for popup utilities
│   ├── popup-core.test.ts
│   ├── popup-ui.test.ts
│   ├── popup-pattern-builder.test.ts
│   ├── property-based-patterns.test.ts
│   ├── content.extractor.test.ts
│   ├── table-fixtures-p0.test.ts  # P0 golden MD export pipeline
│   ├── table-fixtures-p1.test.ts  # P1 semantic / selection quality
│   ├── table-fixtures-p2.test.ts  # P2 completeness / scale
│   └── table-fixtures-p3.test.ts  # P3 locales / out-of-scope
│
├── integration/              # Integration tests (Chrome API mocks)
│   ├── setup.ts              # Integration setup (storage.sync + local)
│   ├── storage.test.ts       # Chrome storage operations
│   ├── messaging.test.ts     # Message passing
│   ├── scripting.test.ts     # Script injection
│   └── preferences.test.ts   # Preference management
│
├── performance/              # Large-dataset checks
│   └── large-datasets.test.ts
│
├── TABLE_FIXTURES.md         # Fixture taxonomy (P0–P3) and golden strategy
│
└── fixtures/                 # Test fixtures
    ├── sample-tables.html    # Sample HTML page
    ├── test-data.ts          # Shared TS fixtures / snippets
    ├── p0-registry.ts        # P0 intentional specs
    ├── p1-registry.ts        # P1 intentional specs
    ├── p2-registry.ts        # P2 intentional specs
    ├── p3-registry.ts        # P3 intentional specs
    ├── gallery/              # Curated HTML tables (stable ids)
    │   ├── 01-basic.html
    │   ├── 02-headers.html
    │   ├── 03-spans.html
    │   ├── 04-messy-text.html
    │   ├── 05-semantics.html
    │   ├── 06-layout-noise.html
    │   ├── 07-scale.html
    │   ├── 08-completeness.html
    │   └── 09-locales.html
    └── expected/             # Golden Markdown per table id
        └── <table-id>.md
```

## Running Tests

### All Tests
```bash
npm run test:all
```

### Unit Tests Only
```bash
npm test
```

### Unit Tests with Coverage
```bash
npm run test:coverage
```

### Integration Tests Only
```bash
npm run test:integration
```

> **Note:** Do not use `bun test` — it uses Bun’s native runner. Use `npm test` or `npx vitest run`.

## What is (and is not) covered

| Layer | Status |
|-------|--------|
| Unit (utils, extractor, popup helpers) | Yes — Vitest + jsdom |
| Integration (storage, messaging, scripting, prefs) | Yes — mocked Chrome APIs |
| Performance (large tables) | Yes — `tests/performance/` |
| Browser e2e (Playwright) | Not in this repo |
| CI (GitHub Actions) | Not configured |

Production storage uses `chrome.storage.sync`. Test setup mocks both `storage.local` and `storage.sync`.
Domain vs URL-pattern ids are resolved separately then unioned (`mergePreferenceSources`);
mixed fingerprint + legacy index arrays, and SavedTableRef heading/index fallback
across matching pages, are covered in `popup.utils.test.ts`.

## Test Coverage Goals

| Module | Target |
|--------|--------|
| Overall | 80%+ |
| popup/utils | 95% |
| content/table-extractor | 90% |
| storage/messaging | 85% |

## Writing New Tests

### Unit Tests

Unit tests should be placed in `tests/unit/` and follow these conventions:

1. Use `describe` blocks to group related tests
2. Use descriptive test names with `it('should do X')`
3. Test edge cases and error conditions
4. Mock external dependencies (Chrome API)

Example:
```typescript
import { describe, it, expect } from 'vitest';
import { extractDomain } from '@/popup/utils';

describe('extractDomain', () => {
  it('should extract domain from URL', () => {
    expect(extractDomain('https://example.com')).toBe('example.com');
  });

  it('should return empty string for invalid URL', () => {
    expect(extractDomain('not-a-url')).toBe('');
  });
});
```

### Integration Tests

Integration tests exercise multiple components with injected Chrome mocks:

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { StorageAPI } from '@/popup/chrome-api';
import { mockChromeAPI } from './setup';

describe('StorageAPI', () => {
  let storage: StorageAPI;

  beforeEach(() => {
    storage = new StorageAPI(mockChromeAPI);
  });

  it('should store and retrieve values', async () => {
    await storage.set({ key: 'value' });
    const result = await storage.get('key');
    expect(result.key).toBe('value');
  });
});
```

## Fixtures

### P0 golden gallery (grid / GFM alignment)

Curated corpus for **correctness** of extraction + Markdown export. Specs are
hand-authored in the registry (`expectedGrid`, `expectedMarkdown`,
`mustContain` / `mustNotContain`) — not snapshots of whatever the current code
emits. Product logic is asserted against that contract.

| Layer | Path |
| ----- | ---- |
| Taxonomy / checklist | `tests/TABLE_FIXTURES.md` |
| **Intentional specs** | `tests/fixtures/p0-registry.ts` |
| HTML gallery | `tests/fixtures/gallery/*.html` |
| Golden Markdown (review copies of registry MD) | `tests/fixtures/expected/*.md` |
| Automated tests | `tests/unit/table-fixtures-p0.test.ts` |

Each fixture asserts:

1. `extractTableData` equals hand-written `expectedGrid`
2. Full `formatToMarkdown` equals hand-written `expectedMarkdown`
3. Failure-mode probes (`mustContain` / `mustNotContain`)
4. Stable MD column count
5. Plus extra regression probes for multi-row headers, `<br>`, pipes, spans, padding

Run only the P0 suite:

```bash
npx vitest run tests/unit/table-fixtures-p0.test.ts
```

Sync `expected/*.md` from the registry after you intentionally change a spec:

```bash
node scripts/generate-p0-goldens.mjs
```

Do **not** overwrite registry expectations from a live extract run to silence failures.

### P1 golden gallery (semantic / selection quality)

Curated corpus for **heading resolution**, **header detection**, **nested tables**,
and **layout noise filtering**. Specs are hand-authored in `p1-registry.ts`.

| Layer | Path |
| ----- | ---- |
| Taxonomy / checklist | `tests/TABLE_FIXTURES.md` |
| **Intentional specs** | `tests/fixtures/p1-registry.ts` |
| HTML gallery | `tests/fixtures/gallery/05-semantics.html`, `06-layout-noise.html` |
| Golden Markdown (export fixtures) | `tests/fixtures/expected/*.md` |
| Automated tests | `tests/unit/table-fixtures-p1.test.ts` |

Each export fixture asserts the same layers as P0, plus `detectFirstRowIsHeader`.
Empty leading `<tr>` / empty-only `<thead>` are covered in `content.extractor.test.ts`
(they must not promote the first data row to a GFM header).
Exclude fixtures (`role-presentation`, `tiny-1x1`) assert absence from
`extractTablesFromDocument`. Nested fixtures also assert document-level multi-table extract.

Run only the P1 suite:

```bash
npx vitest run tests/unit/table-fixtures-p1.test.ts
```

Sync `expected/*.md` from the P1 registry after intentional spec changes:

```bash
node scripts/generate-p1-goldens.mjs
```

### P2 golden gallery (completeness and scale)

Curated corpus for **wide/tall tables**, **hidden panels**, **SPA re-extract**,
and **same-origin iframes**. Specs are hand-authored in `p2-registry.ts`.

| Layer | Path |
| ----- | ---- |
| Taxonomy / checklist | `tests/TABLE_FIXTURES.md` |
| **Intentional specs** | `tests/fixtures/p2-registry.ts` |
| HTML gallery | `tests/fixtures/gallery/07-scale.html`, `08-completeness.html` |
| Golden Markdown (export fixtures) | `tests/fixtures/expected/*.md` |
| Automated tests | `tests/unit/table-fixtures-p2.test.ts` |

Export fixtures (`wide-many-columns`, `tall-many-rows`, `display-none`) assert
the same layers as P0. Behavioral fixtures:

- `late-spa-inject` — absent before DOM append; present after re-extract (Refresh UI)
- `same-origin-iframe` — found via same-origin `contentDocument` walk

Run only the P2 suite:

```bash
npx vitest run tests/unit/table-fixtures-p2.test.ts
```

Sync `expected/*.md` from the P2 registry after intentional spec changes:

```bash
node scripts/generate-p2-goldens.mjs
```

### P3 golden gallery (edge locales / out-of-scope)

Curated corpus for **RTL**, **CJK**, **combining marks**, and **div/ARIA grid
non-extraction**. Specs are hand-authored in `p3-registry.ts` and lock
**Unicode-preserving export** for real `<table>` elements (ARIA grids stay out of scope).

| Layer | Path |
| ----- | ---- |
| Taxonomy / checklist | `tests/TABLE_FIXTURES.md` |
| **Intentional specs** | `tests/fixtures/p3-registry.ts` |
| HTML gallery | `tests/fixtures/gallery/09-locales.html` |
| Golden Markdown (export fixtures) | `tests/fixtures/expected/*.md` |
| Automated tests | `tests/unit/table-fixtures-p3.test.ts` |

Export fixtures (`rtl-text`, `cjk-text`, `combining-marks`) assert the same
layers as P0. Behavioral fixture:

- `aria-grid-div` — div `role="grid"` is not found by `extractTablesFromDocument`

Run only the P3 suite:

```bash
npx vitest run tests/unit/table-fixtures-p3.test.ts
```

Sync `expected/*.md` from the P3 registry after intentional spec changes:

```bash
node scripts/generate-p3-goldens.mjs
```

### Sample Tables HTML

The `tests/fixtures/sample-tables.html` file contains various table structures for manual / ad-hoc checks:

- Simple tables
- Tables with headings
- Nested tables
- Tables with special characters
- Wide tables
- Empty cells
- Colspan/rowspan

### Test Data

The `tests/fixtures/test-data.ts` file exports shared fixtures (sample tables, URLs, expected markdown snippets).

## Debugging Tests

### Debug Unit Tests
```bash
npx vitest --ui
```

### Run Specific Test File
```bash
npm test -- popup.utils.test.ts
```

### Run Tests Matching Pattern
```bash
npm test -- --grep "should extract"
```

## Common Issues

### Integration Tests Fail on `chrome.storage.sync`
- Ensure `tests/integration/setup.ts` mocks both `storage.local` and `storage.sync`
- Production wrappers in `src/popup/chrome-api.ts` call APIs at invocation time, not import time

### Tests Timeout
- Increase timeout in config files
- Check for hanging async operations

### Chrome API Mock Errors
- Verify mock setup in `tests/unit/setup.ts` or `tests/integration/setup.ts`
- Check that all required APIs are mocked
