# AGENTS.md

This file contains guidelines and commands for agentic coding agents working on the Table2MD Chrome extension.

## Project Overview

Table2MD is a Chrome Extension (Manifest V3) that extracts tables and their headings from webpages and exports them to Markdown files. The extension allows users to:
- Extract all tables from the current page
- Select which tables to export
- Highlight tables on hover for better visibility
- Save preferences per domain
- Download selected tables as formatted Markdown

## Commands

**Install dependencies:**
```bash
bun install
```

**Run unit tests:**
```bash
bun test
```

**Run integration tests:**
```bash
bun run test:integration
```

**Run all tests:**
```bash
bun run test:all
```

**Run Playwright tests:**
```bash
bun run test:e2e
```

**Load extension for development:**
1. Open Chrome/Edge and navigate to `chrome://extensions/`
2. Enable "Developer mode" (toggle in top-right)
3. Click "Load unpacked"
4. Select the `extension/` directory

**Reload extension after changes:**
- Click the refresh button on the extension card in `chrome://extensions/`
- Or use keyboard shortcut: `Ctrl+R` / `Cmd+R` on the extensions page

**Test manually:**
1. Navigate to a webpage with tables
2. Click the extension icon to open the popup
3. Verify table extraction, selection, highlighting, and download functionality

Manual testing is still useful for visual verification, but automated tests are available via the commands above.

## Code Style Guidelines

### JavaScript

**Imports & Structure:**
- No import/export modules used (vanilla JS)
- All code in top-level functions or event listeners
- Chrome Extension APIs accessed via global `chrome` object

**Naming Conventions:**
- Functions: camelCase (e.g., `extractTables`, `formatToMarkdown`, `buildHeadingCache`)
- Variables: camelCase (e.g., `extractedTables`, `selectedTables`, `headingCache`)
- Constants: UPPER_SNAKE_CASE (not currently used, but preferred for immutable values)
- DOM IDs: camelCase (e.g., `downloadBtn`, `selectAllCheckbox`)
- CSS Classes: kebab-case (e.g., `table-preview`, `checkmark`, `primary-btn`)

**Type Guidelines:**
- Vanilla JavaScript with no TypeScript
- Use `const` for variables that don't change
- Use `let` for variables that need reassignment
- Avoid `var` entirely

**Error Handling:**
- Always wrap async operations in try/catch blocks
- Check for null/undefined before accessing properties
- Use meaningful error messages in catch blocks
- Gracefully handle Chrome extension runtime errors
- Example pattern from popup.js:252-404

**Async/Await:**
- Use async/await for all Chrome API calls (chrome.tabs.query, chrome.storage.*, chrome.scripting.executeScript)
- Always await async operations before using results
- Use Promise wrappers for callback-based Chrome APIs

**Message Passing:**
- Use `chrome.runtime.onMessage.addListener` in content scripts
- Use `chrome.tabs.sendMessage` from popup to communicate with content scripts
- Always return `true` from message listeners to keep channel open
- Handle timeout errors gracefully

### CSS

**Formatting:**
- 2 spaces indentation
- Kebab-case for all class names
- Group related styles together (component-based organization)
- Use consistent units: px for fixed sizes, % for percentages

**Naming:**
- BEM-inspired naming: `.component-element--modifier`
- State classes: `.visible`, `.disabled`, `.loading`
- Utility classes avoided in favor of semantic names

**Style Guide:**
- Font stack: system fonts (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif`)
- Primary colors: #333 (dark gray), #666, #888
- Background: #fafafa (light gray)
- Border radius: 8px for cards/buttons, 4px for small elements
- Transitions: `0.2s ease` for interactive elements
- Use standard CSS properties (no vendor prefixes needed for modern browsers)

### HTML

**Structure:**
- Semantic HTML5 elements (`header`, `main`, `footer`)
- Indent with 2 spaces
- Self-close void elements correctly (`<br>`, `<img>`, `<input>`)

**Attributes:**
- IDs for JavaScript hooks (e.g., `id="downloadBtn"`)
- Classes for styling only
- Inline SVG icons for UI elements
- Accessibility: Use `aria-label` when needed, proper label association for inputs

### Chrome Extension Specifics

**Permissions:**
- `activeTab` - access current tab
- `scripting` - inject content scripts
- `storage` - save preferences
- `host_permissions: ["<all_urls>"]` - work on any webpage

**Files:**
- `extension/manifest.json` - extension configuration
- `extension/background.js` - service worker (minimal logging)
- `extension/content.js` - injected into webpages, handles table extraction and highlighting
- `extension/popup.js` - popup UI logic, handles user interactions and preferences
- `extension/popup.html` - popup interface
- `extension/styles.css` - all styles for popup

**Storage Format:**
- Key format: `prefs_${domain}` for table selections
- Key format: `prefsEnabled_${domain}` for preference toggle
- Values: Arrays of table IDs or booleans

## Testing Strategy

Since no automated testing is configured, test manually:

1. **Table Extraction**: Visit various pages with tables and verify all tables are found
2. **Heading Detection**: Ensure tables are paired with correct headings
3. **Selection**: Verify checkboxes work correctly, select all/individual tables
4. **Highlighting**: Hover over table items in popup, verify yellow outline appears on page
5. **Preferences**: Enable/disable preferences, reload page, verify selections persist
6. **Download**: Download markdown, verify format and content
7. **Edge Cases**: Test on pages with no tables, nested tables, empty tables

## Common Patterns

**Debouncing** (extension/content.js:97-105): Use 500ms delay for highlight operations
**Domain Extraction** (extension/popup.js:6-13): Parse URL to get hostname
**Markdown Formatting** (extension/popup.js:191-213): Use pipe `|` for table syntax
**File Download** (extension/popup.js:215-234): Create Blob, create anchor, trigger click, cleanup
**Content Script Injection** (extension/popup.js:167-189): Ping first, inject if needed, retry on failure

## Important Notes

- No external dependencies or frameworks
- All code must work in Chrome/Edge browser extension context
- Content script can be injected multiple times - handle gracefully
- Message passing may fail if content script not loaded - add retries
- Preferences are stored per-domain, not per-URL
- Debounce highlight operations to avoid performance issues on large pages
