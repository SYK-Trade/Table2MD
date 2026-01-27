# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Table2MD is a Chrome/Chromium extension (Manifest V3) that extracts HTML tables from webpages and converts them to Markdown format. Users can select which tables to export, preview them with visual highlighting, and persist preferences per domain.

## Architecture

### TypeScript Source with Build Output

This project uses TypeScript as the single source of truth. The `extension/` directory contains built JavaScript files generated from `src/` by esbuild.

- **Source files (`src/`)**: TypeScript files - edit these
- **Output files (`extension/`)**: Built by esbuild - do not edit directly

**Important:** The `extension/` directory is gitignored. Always edit source files in `src/` and run `npm run build` (or `npm run dev` for watch mode) to rebuild.

### Key Files

| Source File (`src/`) | Purpose |
|---------------------|---------|
| `popup/popup.ts` | Popup UI logic - table extraction, preferences, download |
| `popup/chrome-api.ts` | Chrome API wrappers with dependency injection for testability |
| `popup/utils.ts` | Pure utility functions (no side effects) |
| `popup/popup.html` | Popup HTML structure |
| `popup/styles.css` | Popup styles |
| `content/content.ts` | Content script - DOM traversal, table highlighting, message handling |
| `content/table-extractor.ts` | Table extraction and heading detection logic |
| `background/background.ts` | Service worker - minimal logging only |
| `manifest.json` | Extension config (Manifest V3, permissions, content scripts) |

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

**Install dependencies:**
```bash
bun install
# or
npm ci
```

**Build the extension:**
```bash
npm run build          # Build TypeScript to extension/
npm run build:watch    # Watch mode - rebuilds on file changes
npm run dev            # Alias for build:watch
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
1. Run `npm run build` to build the extension files
2. Open Chrome/Edge to `chrome://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked" and select the `extension/` directory
5. After making changes: run `npm run build` again, then click the refresh button on the extension card

**For active development:** Use `npm run dev` to automatically rebuild when you save changes.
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

- **TypeScript/JavaScript**: camelCase for functions/variables, UPPER_SNAKE_CASE for constants, `const`/`let` only (no `var`)
- **CSS**: kebab-case classes, 2-space indent, system font stack
- **HTML**: Semantic elements, 2-space indent, inline SVG icons

## Important Patterns

- **Window-level caching**: Content script uses `window.table2MD_*` properties for performance (heading cache, highlighted tables)
- **Debouncing**: Highlight operations are debounced 500ms
- **Retry logic**: Content script injection has ping-retry pattern (src/popup/popup.ts:167-189)
- **Always return true**: Message listeners must return `true` to keep channel open for async responses
