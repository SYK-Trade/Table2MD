<div align="center">
  <a href="#">
    <img src="extension/logo.png" alt="Table2MD Logo" width="80" height="80" style="vertical-align: middle; margin-right: 16px;">
  </a>

  **Table2MD** - A Chrome Extension (Manifest V3) that extracts tables and their associated headings from webpages and exports them to Markdown files.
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
| **Table Extraction** | Automatically detects and extracts all HTML tables from the current page |
| **Heading Detection** | Smartly pairs tables with their nearest preceding headings for context |
| **Live Selection** | Choose exactly which tables you want to export using a simple checkbox interface |
| **Visual Highlighting** | Hover over a table in the extension popup to see it highlighted with a yellow outline on the webpage |
| **Persistent Preferences** | Save your table selections per domain so they remain consistent across page reloads |
| **Markdown Export** | Download selected tables as a single, well-formatted Markdown file |

---

## User Guide

### Installation

> 💡 **Note**: End users do **not** need Node.js or the entire source code repository. You only need the pre-compiled `extension/` folder!

#### Option 1: Pre-built Package (For End Users)

1. Download the latest release `.zip` (or download/extract just the pre-built `extension/` folder).
2. Open Google Chrome (or any Chromium browser like Edge or Brave).
3. Navigate to `chrome://extensions/`.
4. Enable **Developer mode** using the toggle switch in the top-right corner.
5. Click **Load unpacked** and select the `extension/` folder.

#### Option 2: Build from Source (For Developers)

If you are modifying the code or contributing, follow the steps in the [Developer Guide](#developer-guide) to clone the repository, install dependencies, and build the extension.

### How to Use

1. Navigate to any webpage containing data tables.
2. Click the **Table2MD** extension icon in your browser toolbar.
3. Select or deselect tables using the checkboxes in the popup interface.
4. Hover over any table item in the popup to highlight its exact location on the webpage.
5. *(Optional)* Toggle "Save selection for this domain" to persist your choices across reloads.
6. Click **Download Markdown** to save the formatted markdown file to your computer.

---

## Developer Guide

### Project Structure

```text
Table2MD/
├── src/                  # Source TypeScript files (Single Source of Truth - Edit these!)
│   ├── background/       # Extension service worker
│   ├── content/          # Content scripts (DOM extraction & table highlighting)
│   ├── popup/            # Popup UI logic & styling
│   └── manifest.json     # Extension Manifest V3 metadata
├── extension/            # Compiled distribution files (Do NOT edit manually)
├── esbuild.config.js     # Build pipeline script
└── package.json          # Dependencies & test/build scripts
```

> ⚠️ **Important**: Source code lives exclusively in `src/`. Built outputs in `extension/` are compiled via `esbuild`. Do not edit files inside `extension/` directly.

### Prerequisites & Setup

- **Node.js**: v18 or higher recommended
- **Package Manager**: `npm` (or `bun`)

Install dependencies:
```bash
npm install
```

### Build Commands

- **Build Output**: Compiles TypeScript from `src/` to `extension/`
  ```bash
  npm run build
  ```

- **Watch Mode**: Rebuilds automatically on changes in `src/`
  ```bash
  npm run dev
  ```

### Loading Extension in Chrome

1. Run the build command (`npm run build` or `npm run dev`).
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `extension/` directory.
5. After updating code in `src/`, reload the extension on the `chrome://extensions/` page (or press `Ctrl+R` / `Cmd+R`).

### Running Tests

- **Unit Tests**:
  ```bash
  npm test
  ```
- **Test Coverage**:
  ```bash
  npm run test:coverage
  ```
- **Integration Tests**:
  ```bash
  npm run test:integration
  ```
- **Run All Tests**:
  ```bash
  npm run test:all
  ```

### Tech Stack

- **Manifest Version**: V3 (`activeTab`, `scripting`, `storage`)
- **Language**: TypeScript
- **Bundler**: esbuild
- **Testing**: Vitest, JSDOM, Sinon-Chrome
