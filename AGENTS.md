# Chrome Extension - Data Extractor

## Project Overview
This Chrome extension is designed to extract data from currently open webpages.

## Project Structure

```
Screener_data/
├── manifest.json          # Extension manifest
├── background.js          # Service worker/background script
├── popup.html             # Extension popup UI
├── popup.js               # Popup logic
├── content.js             # Content script (runs on webpages)
├── styles.css             # CSS styles
└── AGENTS.md              # This file
```

## Development Commands

### Building the Extension
- No build process required - load directly in Chrome

### Loading in Chrome
1. Navigate to `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked"
4. Select this directory

### Testing
- Test on different websites to ensure data extraction works
- Check console logs for debugging

## Key Components

### Content Script (`content.js`)
- Runs in the context of webpages
- Accesses and extracts data from DOM
- Communicates with popup/background via messages

### Background Script (`background.js`)
- Handles extension lifecycle
- Processes data extraction requests
- Manages storage if needed

### Popup (`popup.html`, `popup.js`)
- User interface for triggering extraction
- Displays extracted data
- Provides export options

## Data Extraction Approach

- Identify target elements via selectors
- Extract text, attributes, or structured data
- Handle dynamic content (lazy loading, infinite scroll)
- Validate and clean extracted data

## Common Tasks

- Adding new extraction patterns
- Improving selector robustness
- Exporting to markdown
- Handling website-specific edge cases
- Implementing rate limiting