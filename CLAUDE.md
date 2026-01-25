# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Table2MD is a Chrome/Chromium extension (Manifest V3) that extracts HTML tables from webpages and converts them to Markdown format. Users can select which tables to export, preview them with visual highlighting, and persist preferences per domain.

## Architecture

### Hybrid Codebase Structure

This project uses a unique dual-source pattern:

- **Runtime files (`extension/`)**: Vanilla JavaScript files (`extension/popup.js`, `extension/content.js`) that are loaded by the browser
- **Source files (`src/`)**: TypeScript versions that mirror the JS logic, used for type-safe testing

When making changes to core logic, update **both** the runtime JS file and its corresponding TypeScript source in `src/`. The tests run against the TypeScript versions.

### Key Files

| File | Purpose |
|------|---------|
| `extension/manifest.json` | Extension config (Manifest V3, permissions, content scripts) |
| `extension/popup.js` | Popup UI logic (765 lines) - table extraction, preferences, download |
| `extension/content.js` | Content script (194 lines) - DOM traversal, table highlighting, message handling |
| `extension/background.js` | Service worker - minimal logging only |
| `src/popup/chrome-api.ts` | Chrome API wrappers with dependency injection for testability |
| `src/popup/utils.ts` | Pure utility functions (no side effects) |
| `src/content/table-extractor.ts` | Table extraction and heading detection logic |

### Message Passing Flow

Popup ↔ Content Script communication via `chrome.runtime.sendMessage` / `chrome.runtime.onMessage`:
- `PING` - Check if content script is loaded
- `EXTRACT_TABLES` - Get all tables from the page
- `FLASH_TABLE` / `UNFLASH_TABLE` - Visual highlighting
- `CLEAR_HIGHLIGHTS` - Remove all highlights

### Storage Schema

| Key Pattern | Value Type | Purpose |
|-------------|------------|---------|
| `prefs_{domain}` | `number[]` | Selected table IDs for a domain |
| `prefsEnabled_{domain}` | `boolean` | Whether domain preferences are enabled |
| `patternPrefs` | `PatternPreference[]` | URL pattern-based preferences |

## Development Commands

**Install dependencies (Bun is preferred):**
```bash
bun install
# or
npm ci
```

**Run tests:**
```bash
npx vitest run            # Unit tests (Vitest with jsdom environment)
npm test                  # Same as above (alias for npx vitest run)
bun run test:integration --run # Integration tests
bun run test:e2e --run         # E2E tests (Playwright)
bun run test:all --run         # All test suites
```

**Important:** Use `npx vitest` or `npm test` for unit tests. Do NOT use `bun test` directly as it uses bun's native test runner which doesn't load the vitest config or provide the jsdom environment.

**Load extension for development:**
1. Open Chrome/Edge to `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked" and select the `extension/` directory
4. Click refresh button on extension card after code changes

## Testing

- **Unit tests**: `tests/unit/` - Vitest with jsdom, mocks Chrome API globally
- **Integration tests**: `tests/integration/` - Vitest for storage, messaging, preferences
- **E2E tests**: `tests/e2e/` - Playwright with Chromium
- **Coverage target**: 80%+ (run `npm run test:coverage`)

Test fixtures are in `tests/fixtures/`.

## Code Style

- **JavaScript**: camelCase for functions/variables, UPPER_SNAKE_CASE for constants, `const`/`let` only (no `var`)
- **CSS**: kebab-case classes, 2-space indent, system font stack
- **HTML**: Semantic elements, 2-space indent, inline SVG icons

## Important Patterns

- **Window-level caching**: Content script uses `window.table2MD_*` properties for performance (heading cache, highlighted tables)
- **Debouncing**: Highlight operations are debounced 500ms
- **Retry logic**: Content script injection has ping-retry pattern (extension/popup.js:167-189)
- **Always return true**: Message listeners must return `true` to keep channel open for async responses
