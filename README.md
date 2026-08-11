<div align="center">
  <a href="#">
    <img src="extension/logo.png" alt="Table2MD Logo" width="80" height="80" style="vertical-align: middle; margin-right: 16px;">
  </a>

  **Table2MD** — A Chrome Extension (Manifest V3) that extracts tables and their associated headings from webpages and exports them to Markdown or CSV.
</div>

## Table of Contents

- [Features](#features)
- [User Guide](#user-guide)
  - [Installation](#installation)
  - [How to Use](#how-to-use)
- [Developer Guide](#developer-guide)
  - [Project Structure](#project-structure)
  - [Prerequisites & Setup](#prerequisites--setup)
  - [Build Commands](#build-commands)
  - [Loading Extension in Chrome](#loading-extension-in-chrome)
  - [Running Tests](#running-tests)
  - [Tech Stack](#tech-stack)

---

## Features

| Feature | Description |
| ------- | ----------- |
| **Table Extraction** | Detects HTML tables on the current page |
| **Heading Detection** | Pairs tables with their nearest preceding headings for context |
| **Live Selection** | Choose exactly which tables to export with checkboxes (Select All supported) |
| **Visual Highlighting** | Hover a table in the popup to highlight it on the page (yellow outline / flash) |
| **Copy** | Copy selected tables to the clipboard as **Markdown** or **CSV** |
| **Download** | Download selected tables as a **`.md`** or **`.csv`** file (filename from page title) |
| **Domain Preferences** | Optionally save table selections for the current domain across visits |
| **URL Pattern Preferences** | Build custom URL patterns with wildcards and save selections for matching pages |
| **Manage Preferences** | View, switch between domain/pattern prefs, and clear saved preferences from the popup |

---

## User Guide

### Installation

> End users do **not** need Node.js if they use the pre-built `extension/` folder from the repo.

#### Option 1: Pre-built `extension/` folder

1. Get the `extension/` folder from this repository.
2. Open Chrome (or Edge/Brave) → `chrome://extensions/`.
3. Enable **Developer mode** (top-right).
4. Click **Load unpacked** and select the `extension/` folder (it must contain `manifest.json`).

#### Option 2: Build from source

Follow the [Developer Guide](#developer-guide) to install dependencies, build, and load `extension/`.

### How to Use

1. Open a webpage that contains tables.
2. Click the **Table2MD** icon in the toolbar.
3. Select or deselect tables in the popup (use **Select All** if needed).
4. Hover a table row in the popup to highlight it on the page.
5. **Copy** or **Download**, then choose **Markdown** or **CSV**.
6. *(Optional)* Under **Save selection for**:
   - **This domain** — remember selections for this hostname.
   - **Custom URL pattern** — click URL segments to turn them into `*` wildcards, preview the pattern, then save.
7. *(Optional)* Open **Manage saved preferences** to review or clear domain/pattern prefs.

---

## Developer Guide

### Project Structure

```text
Table2MD/
├── src/                  # TypeScript source (edit these)
│   ├── background/       # Service worker
│   ├── content/          # DOM extraction & highlighting
│   ├── popup/            # Popup UI, utils, styles
│   ├── assets/           # Icons
│   └── manifest.json     # Manifest V3 metadata
├── extension/            # Built output (do not edit by hand)
├── scripts/              # Debug helpers
├── tests/                # Vitest unit, integration, performance tests
├── esbuild.config.js     # Build pipeline
└── package.json
```

> Source of truth is `src/`. Rebuild after changes; do not hand-edit `extension/*.js`.

### Prerequisites & Setup

- **Node.js** v18+ recommended  
- **npm** (or bun for install; use npm/npx for tests—see below)

```bash
npm install
```

### Build Commands

```bash
# One-shot build → extension/
npm run build

# Rebuild on change
npm run dev
```

### Loading Extension in Chrome

1. `npm run build` (or `npm run dev`).
2. `chrome://extensions/` → **Developer mode** → **Load unpacked** → select `extension/`.
3. After code changes, rebuild (if not watching) and click the extension **Reload** button (`Ctrl+R` / `Cmd+R` on the extensions page).

### Running Tests

```bash
# Unit tests
npm test

# Coverage
npm run test:coverage

# Integration tests (mocked Chrome APIs)
npm run test:integration

# Unit + integration
npm run test:all
```

> Do **not** use `bun test` for this repo—it uses Bun’s native runner. Prefer `npm test` / `npx vitest run`.

### Tech Stack

- **Manifest:** V3 (`activeTab`, `scripting`, `storage`, host access for sites you visit)
- **Language:** TypeScript
- **Bundler:** esbuild
- **Testing:** Vitest, JSDOM, Sinon-Chrome
- **Preferences storage:** `chrome.storage.sync`
