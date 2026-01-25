# Table2MD UX Improvements

This document tracks UX improvement ideas for the Table2MD Chrome Extension.

---

## Issue 1: Improve Error Messages with Specific Guidance

**Priority:** High | **Type:** Enhancement | **Labels:** `enhancement`, `ux`

### Problem
Users currently see generic error messages like "Error: Please refresh the page and try again" or "Content script not available" which don't explain what went wrong or how to fix it.

### Current Behavior
| Error Type | Current Message |
|------------|----------------|
| No tables | "No tables found on this page." |
| Content script | "Content script not available" |
| Invalid page | "Cannot extract tables from browser pages" |

### Proposed Solution
Replace generic errors with specific, actionable guidance:

| Error Type | Better Message |
|------------|----------------|
| No tables | "No tables found. Try a different page or check if tables are in iframes." |
| Content script | "Couldn't connect to the page. Try closing and reopening the popup." |
| Invalid page | "Table2MD works on regular webpages, not browser settings pages." |

### Files to Modify
- `extension/popup.js:673` - Main error handling in `extractTables()`

### Acceptance Criteria
- [ ] All error messages provide actionable guidance
- [ ] Error messages maintain the existing visual style (`.status.error`)
- [ ] Test each error scenario to verify messages display correctly

---

## Issue 2: Replace Alert Dialogs with Toast Notifications

**Priority:** High | **Type:** Enhancement, Bug | **Labels:** `enhancement`, `ux`, `bug`

### Problem
The extension uses native `alert()` dialogs for validation feedback in the pattern builder, which is jarring and doesn't match the design system.

### Current Behavior
- `extension/popup.js:287` - `alert('Please select at least one segment to wildcard.')`
- `extension/popup.js:292` - `alert(`Pattern saved: ${pattern}`)`

### Proposed Solution
Use the existing toast notification system (`.status` element) for all user feedback:

1. Add a new `showToast(message, type)` utility function
2. Replace all `alert()` calls with toast notifications
3. Auto-dismiss success toasts after 2-3 seconds
4. Keep error/warning toasts visible until dismissed

### Files to Modify
- `extension/popup.js:283-293` - `saveCurrentPattern()` function
- Optionally add `showToast()` utility function

### Design Reference
Use existing styles from `extension/styles.css:39-70`:
- `.status.loading` - yellow background
- `.status.success` - green background
- `.status.warning` - yellow background
- `.status.error` - red background

### Acceptance Criteria
- [ ] No native `alert()` calls remain in the codebase
- [ ] Pattern save feedback shows as in-page toast
- [ ] Validation errors show as in-page toast
- [ ] Success toasts auto-dismiss after 2-3 seconds

---

## Issue 3: Show Preference State on Save Domain Button

**Priority:** High | **Type:** Enhancement | **Labels:** `enhancement`, `ux`

### Problem
Users can't tell if preferences are already saved for the current domain. The "Save domain" button always shows the same text regardless of state.

### Current Behavior
- Button always says "Save domain"
- After saving, shows "Saved!" briefly, then reverts to "Save domain"
- No indication of how many tables are in saved preferences

### Proposed Solution
Update the button to reflect saved preference state:

1. **Initial state**: "Save domain"
2. **After saving**: "Preferences saved ✓ (5 tables)"
3. **On page load with existing prefs**: Show saved state with table count

Visual option: Add a small dot/badge indicator when prefs are active.

### Files to Modify
- `extension/popup.js:582-594` - `setupSaveDomainButton()` function
- `extension/popup.js:640-643` - Load and display existing prefs in `extractTables()`
- `extension/styles.css:217-233` - Add styles for saved state button

### Acceptance Criteria
- [ ] Button shows saved state when preferences exist for current domain
- [ ] Button displays table count in saved state
- [ ] Visual indicator (checkmark or badge) shows prefs are active
- [ ] Button click updates existing prefs instead of always creating new ones

---

## Issue 4: Add Download Confirmation Toast

**Priority:** Low | **Type:** Enhancement | **Labels:** `enhancement`, `ux`

### Problem
After clicking "Download Markdown", users get no visual confirmation that the download started successfully. The only feedback is the browser's download manager.

### Current Behavior
- User clicks download button
- File downloads silently
- No confirmation in the extension popup

### Proposed Solution
Show a brief success toast after download initiates:

```javascript
function downloadMarkdown() {
  // ... existing download code ...

  // Show confirmation
  showStatus('Download started!', 'success');
  setTimeout(() => {
    statusDiv.textContent = '';
    statusDiv.className = 'status';
  }, 2000);
}
```

### Files to Modify
- `extension/popup.js:439-458` - `downloadMarkdown()` function

### Acceptance Criteria
- [ ] Success message displays after download starts
- [ ] Message auto-dismisses after 2 seconds
- [ ] Uses existing `.status.success` styling
- [ ] Doesn't interfere with the download action

---

## Issue 5: Add Loading Progress Indicator for Table Extraction

**Priority:** Medium | **Type:** Enhancement | **Labels:** `enhancement`, `ux`

### Problem
During table extraction, users only see "Extracting tables..." text. On pages with many tables or slow networks, there's no indication that work is happening.

### Current Behavior
- Static text: "Extracting tables..."
- No visual activity indicator
- Users may think the popup is frozen

### Proposed Solution
Add an animated loading indicator:

**Option 1: Spinner** (Recommended)
- Add a CSS spinner animation
- Display alongside text: "Scanning for tables..."

**Option 2: Skeleton loading**
- Show placeholder table cards while loading
- More modern but requires more CSS

**Option 3: Progress counter**
- Show "Found X tables..." as tables are discovered
- Requires content script changes to report progress

### Files to Modify
- `extension/popup.html:15-16` - Add spinner element
- `extension/styles.css:39-52` - Add spinner animation styles
- `extension/popup.js:622-623` - Update loading state

### Design Example (CSS Spinner)

```css
@keyframes spin {
  to { transform: rotate(360deg); }
}

.spinner {
  display: inline-block;
  width: 16px;
  height: 16px;
  border: 2px solid #856404;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin-right: 8px;
}
```

### Acceptance Criteria
- [ ] Animated spinner displays during extraction
- [ ] Loading text is more descriptive ("Scanning...")
- [ ] Spinner hides when extraction completes
- [ ] Works consistently across different page load times

---

## Issue 6: Add Search/Filter for Table List

**Priority:** Low | **Type:** Enhancement | **Labels:** `enhancement`, `ux`

### Problem
On pages with many tables (20+), users must scroll through the entire list to find specific tables. No way to quickly locate tables by name.

### Current Behavior
- All tables displayed in a scrollable list
- No search or filter functionality
- Long scroll on pages with 50+ tables

### Proposed Solution
Add a search input above the table list that filters by heading text:

```html
<div class="table-search">
  <input type="text" id="tableSearch" placeholder="Search tables..." />
  <span class="search-count">5 matching</span>
</div>
```

Features:
- Real-time filtering as user types
- Show count of matching tables
- Clear button to reset search
- Keyboard shortcut: `/` to focus search

### Files to Modify
- `extension/popup.html:18-28` - Add search input above table list
- `extension/styles.css` - Add search input styles
- `extension/popup.js` - Add filter logic

### Acceptance Criteria
- [ ] Search input filters tables by heading text
- [ ] Matching count updates in real-time
- [ ] Clear button resets the filter
- [ ] Select All checkbox only affects visible (filtered) tables
- [ ] Search persists across popup open/close (optional)

---

## Issue 7: Enhance Table Preview with Column Count

**Priority:** Medium | **Type:** Enhancement | **Labels:** `enhancement`, `ux`

### Problem
Table preview only shows the heading and row count. Users can't tell how many columns a table has before selecting it.

### Current Behavior
```
Sales Data Q4
12 rows
```

### Proposed Solution
Add column count to the preview:

```
Sales Data Q4
12 rows · 4 columns
```

Even better, show a preview of the first row/columns:

```
Sales Data Q4
12 rows · 4 cols
Date | Revenue | Units | Region
```

### Files to Modify
- `extension/popup.js:542-544` - Update row count display
- `extension/popup.js` - Add column count extraction in `loadTableData()`
- `extension/styles.css:203-206` - Update `.table-rows` styles if needed

### Acceptance Criteria
- [ ] Column count displays for each table
- [ ] Format: "X rows · Y columns" or similar
- [ ] Optional: Show first row as preview
- [ ] Handles edge cases (tables with no headers, etc.)

---

## Issue 8: Add Help Tooltip to Pattern Builder

**Priority:** Medium | **Type:** Enhancement, Documentation | **Labels:** `enhancement`, `ux`, `documentation`

### Problem
The URL Pattern Builder feature is confusing. Users don't understand:
- What wildcards (*) do
- When to use patterns vs domain preferences
- What URLs a pattern will match

### Current Behavior
- Only instruction: "Click segments to convert to wildcard (*)"
- No examples or explanations
- No way to test a pattern before saving

### Proposed Solution
Add contextual help within the pattern builder:

1. **Help icon with tooltip**
   - Icon next to "URL Pattern Builder" header
   - Tooltip explains: "Create URL patterns to save preferences for multiple pages at once"

2. **Example section**
   - Show example: `example.com/products/*` matches all product pages
   - Show what the current pattern would match

3. **"Test Pattern" button** (stretch goal)
   - Shows a list of URLs that would match
   - Helps users verify before saving

### Files to Modify
- `extension/popup.html:34-42` - Add help icon to header
- `extension/popup.html:44-59` - Add examples section
- `extension/styles.css` - Add tooltip styles
- `extension/popup.js` - Add matching logic for examples

### Acceptance Criteria
- [ ] Help icon displays next to pattern builder header
- [ ] Tooltip/icon explains when to use patterns
- [ ] Example shows what pattern matching does
- [ ] Optional: Test pattern feature

---

## Summary by Priority

### High Priority
1. Improve Error Messages with Specific Guidance
2. Replace Alert Dialogs with Toast Notifications
3. Show Preference State on Save Domain Button

### Medium Priority
4. Add Loading Progress Indicator
5. Enhance Table Preview with Column Count
6. Add Help Tooltip to Pattern Builder

### Low Priority (Quick Wins)
7. Add Download Confirmation Toast
8. Add Search/Filter for Table List

---

## Effort Estimates

| Issue | Estimated Time |
|-------|----------------|
| Error Messages | 30-45 min |
| Toast Notifications | 30-45 min |
| Preference State | 45-60 min |
| Download Confirmation | 15-20 min |
| Loading Indicator | 30-45 min |
| Search/Filter | 1-2 hours |
| Column Count | 30-45 min |
| Pattern Builder Help | 1-2 hours |
