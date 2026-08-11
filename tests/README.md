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
│   └── content.extractor.test.ts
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
└── fixtures/                 # Test fixtures
    ├── sample-tables.html    # Sample HTML page
    └── test-data.ts          # Test data constants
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

### Sample Tables HTML

The `tests/fixtures/sample-tables.html` file contains various table structures:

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
