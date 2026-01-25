# Table2MD Testing Documentation

This directory contains the complete test suite for the Table2MD browser extension.

## Test Structure

```
tests/
├── unit/                      # Unit tests for pure functions
│   ├── setup.ts              # Global test setup
│   ├── helpers/
│   │   └── chrome-mock.ts    # Chrome API mocks
│   ├── popup.utils.test.ts   # Tests for popup utilities
│   └── content.extractor.test.ts # Tests for content script
│
├── integration/              # Integration tests
│   ├── setup.ts              # Integration test setup
│   ├── storage.test.ts       # Chrome storage operations
│   ├── messaging.test.ts     # Message passing
│   └── preferences.test.ts   # Preference management
│
├── e2e/                      # End-to-end tests
│   ├── basic-extraction.spec.ts
│   ├── preferences.spec.ts
│   ├── pattern-builder.spec.ts
│   └── download.spec.ts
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

### E2E Tests Only
```bash
npm run test:e2e
```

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
import { extractDomain } from '@/src/popup/utils';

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

Integration tests test multiple components working together:

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { StorageAPI } from '@/src/popup/chrome-api';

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

### E2E Tests

E2E tests use Playwright to test the extension in a real browser:

```typescript
import { test, expect } from '@playwright/test';

test('should extract tables', async ({ page }) => {
  await page.goto('http://localhost:8080/sample-tables.html');

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);

  await expect(popup.locator('.table-preview')).toHaveCountGreaterThan(0);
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

The `tests/fixtures/test-data.ts` file exports test data:

```typescript
import { sampleTables, expectedMarkdown, testUrls } from './fixtures/test-data';
```

## CI/CD

Tests run automatically on push/PR to main/dev branches via GitHub Actions.

The workflow includes:
1. Unit tests with coverage reporting
2. Integration tests
3. E2E tests with Playwright
4. Test result artifacts

## Debugging Tests

### Debug Unit Tests
```bash
npm test -- --ui
```

### Debug E2E Tests
```bash
npm run test:e2e -- --debug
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

### E2E Tests Fail to Load Extension
- Ensure `extension/manifest.json` exists
- Check extension path in the E2E test setup

### Tests Timeout
- Increase timeout in config files
- Check for hanging async operations

### Chrome API Mock Errors
- Verify mock setup in `tests/unit/setup.ts`
- Check that all required APIs are mocked
