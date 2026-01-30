# Copy to Clipboard Feature - Requirements Document

## Overview
Add copy to clipboard functionality to Table2MD, allowing users to copy selected tables in Markdown or CSV format directly to the system clipboard.

## Core Functionality

### Supported Formats
- **Markdown**: All selected tables combined into a single clipboard entry, separated by newlines (consistent with current download behavior)
- **CSV**: Each table copied as a separate clipboard entry, copied sequentially (without delay) to enable clipboard manager access

### Copy Button Behavior
| Condition | Behavior |
|-----------|----------|
| Tables selected | Copy button enabled |
| No tables selected | Copy button disabled |
| Copy successful | Button shows "Copied!" for 2 seconds, then reverts |
| Copy failed | Detailed error toast explaining the failure |

## User Interface

### Toolbar Layout
```
┌─────────────────────────────────────────────────────┐
│ [▼ Format: Markdown ▼] [Copy to Clipboard] [Download] │
└─────────────────────────────────────────────────────┘
```

- **Format dropdown**: Positioned in toolbar, separate from copy button
- **Copy button**: Primary action button that uses selected format

### Format Dropdown Options
- Markdown
- CSV

### Default Format Selection
- **Initial state**: Remember last choice (global preference)
- **Persistence**: Single global preference across all domains
- **Storage key**: `globalCopyFormat` with values `"markdown"` | `"csv"`

## User Feedback

### Visual Feedback
| Event | Feedback |
|-------|----------|
| Copy successful | Button text changes to "Copied!" for 2 seconds |
| Copy failed | Toast with detailed error message |
| ARIA announcement | Screen readers announce copy success/failure |

### Success Messages (Format-Specific)
- **Markdown**: "Copied N table(s) as Markdown to clipboard"
- **CSV**: "Copied N table(s) to clipboard (individual entries)"

### Error Messages
- Permission denied: "Could not copy to clipboard. The browser denied access. Please check clipboard permissions."
- Generic failure: "Could not copy to clipboard. Please try again."
- Large data warning: (see Large Data Handling)

## Accessibility

### Required ARIA Features
- **Live region announcements**: Screen readers announce copy status
- **Descriptive labels**:
  - Format dropdown: "Select copy format"
  - Copy button: "Copy selected tables as [format]"
- **Keyboard navigation**: Entire feature operable via keyboard (Tab, Enter, Space, Arrow keys)
- **Status updates**: ARIA live region announces success/error to assistive technology

### Keyboard Interaction
- Format dropdown: Standard select/combobox navigation
- Copy button: Activated via Enter or Space when focused
- No global keyboard shortcut required

## Error Handling

### Clipboard Access Failures
| Error Type | User Message | Additional Notes |
|------------|--------------|------------------|
| Permission denied | "Could not copy to clipboard. The browser denied access. Please check clipboard permissions." | Browser may block in certain contexts |
| Not supported | "Copy to clipboard is not supported in this browser." | Fallback detection |
| Generic failure | "Could not copy to clipboard. Please try again." | Catch-all for unknown errors |

### Large Data Handling
- **Warning threshold**: 1MB total data size
- **Warning message**: "The selected tables contain approximately X MB of data. This may take a moment to copy. Continue?"
- **User action**: Confirm or cancel
- **Size calculation**: Sum of all selected tables in selected format

## Technical Implementation

### Storage Schema

| Key | Type | Purpose |
|-----|------|---------|
| `globalCopyFormat` | `"markdown" \| "csv"` | User's last selected format (global) |

### Message Passing
No new message types required - all copy logic happens in popup.

### Browser APIs
- `navigator.clipboard.writeText()` for single clipboard entries
- Sequential writes for CSV format (individual clipboard manager entries)

### CSV Format Details
- Each table copied as a separate clipboard write
- Sequential execution (await each write before next)
- No explicit delay between writes

### Markdown Format Details
- All tables combined with double newline separator between tables
- Single clipboard write operation

## Edge Cases

### No Tables Selected
- Copy button disabled
- Button shows disabled state visually
- Tooltip: "Select at least one table to copy"

### Single Table Selected
- Same behavior as multiple tables
- Success messages use singular: "Copied 1 table as Markdown..."

### All Tables Selected
- Maximum data size calculation
- Large data warning triggered if over 1MB

### Clipboard Manager Compatibility
- CSV format designed to populate clipboard manager with individual entries
- Sequential writes enable clipboard history capture (Windows, macOS, third-party)

## Testing Requirements

### Unit Tests
- Format selection and persistence
- Button state management (enabled/disabled)
- Success/error message generation
- Data size calculation
- Markdown concatenation logic
- CSV sequential copy logic

### Integration Tests
- Clipboard API integration
- Storage integration for format preference
- Error handling for permission failures

### E2E Tests
- Complete user flow: select tables, choose format, copy
- Button state changes
- Success/error toasts
- Accessibility announcements (verify ARIA attributes)

### Manual Testing
- Test with clipboard managers (Windows clipboard history, macOS clipboard)
- Test with large datasets (1MB+)
- Test in different browser contexts (popup restrictions)
- Test with screen readers (NVDA, JAWS, VoiceOver)

## Future Enhancements (Out of Scope)
- Additional formats (HTML, JSON)
- Per-domain format preferences
- Custom keyboard shortcuts
- Copy options dialog (choose tables, custom separators)
- Clipboard history within extension
- Batch copy with delay setting for CSV format

## Definition of Done
- [ ] Copy button in toolbar with format dropdown
- [ ] Markdown format copies all tables combined
- [ ] CSV format copies each table separately
- [ ] Button disabled when no tables selected
- [ ] Button shows "Copied!" for 2 seconds on success
- [ ] Format-specific success messages
- [ ] Detailed error messages on failure
- [ ] 1MB warning for large data
- [ ] Global format preference persisted
- [ ] ARIA live region announcements
- [ ] Full keyboard navigation
- [ ] Unit tests (80%+ coverage)
- [ ] Integration tests
- [ ] E2E tests
- [ ] Accessibility audit (screen reader testing)
