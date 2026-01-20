# Table Extractor

<div align="center">
  <img src="logo.svg" alt="Table Extractor Logo" width="128" height="128">
</div>

<div align="center">

A Chrome Extension (Manifest V3) that extracts tables and their associated headings from webpages and exports them to Markdown files.

[![Chrome Web Store](https:///img.shields.io/badgeChrome-Extension-blue)](https://chrome.google.com/webstore)

</div>

---

## Features

| Feature | Description |
|---------|-------------|
| **Table Extraction** | Automatically detects and extracts all HTML tables from the current page |
| **Heading Detection** | Smartly pairs tables with their nearest preceding headings for context |
| **Live Selection** | Choose exactly which tables you want to export using a simple checkbox interface |
| **Visual Highlighting** | Hover over a table in the extension popup to see it highlighted with a yellow outline on the webpage |
| **Persistent Preferences** | Save your table selections per domain so they remain consistent across page reloads |
| **Markdown Export** | Download selected tables as a single, well-formatted Markdown file |

---

## Installation

1. Clone or download this repository
2. Open Google Chrome or any Chromium-based browser (Edge, Brave, etc.)
3. Navigate to `chrome://extensions/`
4. Enable **Developer mode** using the toggle in the top-right corner
5. Click **Load unpacked** and select the directory containing the extension files

---

## Usage

1. Navigate to a webpage that contains tables
2. Click the **Table Extractor** icon in your browser's toolbar
3. Use the checkboxes to select the tables you wish to extract
4. (Optional) Toggle "Save selection for this domain" to persist your choices
5. Click **Download Markdown** to save the tables to your computer

---

## Project Structure

```
Table Extractor/
├── manifest.json      # Extension configuration and permissions
├── popup.html         # User interface for the extension popup
├── popup.js           # Logic for the extension popup
├── content.js         # Script injected into webpages to detect and highlight tables
├── background.js      # Service worker for background tasks
├── styles.css         # Styling for the extension popup
└── logo.svg           # Extension logo
```

---

## Technical Details

- **Language**: Vanilla JavaScript (ES6+), HTML5, CSS3
- **API**: Uses Chrome Extension Manifest V3 APIs (`chrome.scripting`, `chrome.storage`, `chrome.tabs`)
- **No Dependencies**: Built without external libraries or frameworks for maximum performance and security

---

## License

MIT
