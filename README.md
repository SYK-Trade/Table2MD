<div align="center">
  <a href="#">
    <img src="extension/logo.svg" alt="Table2MD Logo" width="80" height="80" style="vertical-align: middle; margin-right: 16px;">
  </a>


  **Table2MD** - A Chrome Extension (Manifest V3) that extracts tables and their associated headings from webpages and exports them to Markdown files.
</div>



## Features

| Feature                    | Description                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Table Extraction**       | Automatically detects and extracts all HTML tables from the current page                             |
| **Heading Detection**      | Smartly pairs tables with their nearest preceding headings for context                               |
| **Live Selection**         | Choose exactly which tables you want to export using a simple checkbox interface                     |
| **Visual Highlighting**    | Hover over a table in the extension popup to see it highlighted with a yellow outline on the webpage |
| **Persistent Preferences** | Save your table selections per domain so they remain consistent across page reloads                  |
| **Markdown Export**        | Download selected tables as a single, well-formatted Markdown file                                   |


## Installation

### From Source

1. Clone or download this repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build the extension:
   ```bash
   npm run build
   ```
4. Open Google Chrome or any Chromium-based browser (Edge, Brave, etc.)
5. Navigate to `chrome://extensions/`
6. Enable **Developer mode** using the toggle in the top-right corner
7. Click **Load unpacked** and select the `extension/` directory

### For Development

Run `npm run dev` to automatically rebuild the extension when you make changes to the source files. After making changes, click the refresh button on the extension card in `chrome://extensions/`.


## Usage

1. Navigate to a webpage that contains tables
2. Click the **Table Extractor** icon in your browser's toolbar
3. Use the checkboxes to select the tables you wish to extract
4. (Optional) Toggle "Save selection for this domain" to persist your choices
5. Click **Download Markdown** to save the tables to your computer


## Technical Details

- **Language**: TypeScript (source), compiled to JavaScript for the browser
- **Build Tool**: esbuild for fast TypeScript compilation
- **API**: Uses Chrome Extension Manifest V3 APIs (`chrome.scripting`, `chrome.storage`, `chrome.tabs`)
- **Dependencies**: esbuild (build tool only), TypeScript (type checking)
