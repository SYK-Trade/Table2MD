# Table2MD Roadmap

Next steps for features and optimisations, based on the current state of **v1.4.0**: extract → select → highlight → Markdown/CSV copy & download → domain + URL-pattern preferences, stable table fingerprints, Refresh rescan, same-origin iframes, TypeScript + Vitest, Manifest V3.

---

## Highest leverage next steps

### 1. Correctness fixes (export quality) — done

| Gap                                                         | Status                                              |
| ----------------------------------------------------------- | --------------------------------------------------- |
| **Escape `\|` (and newlines) in Markdown cells**            | Done — `escapeMarkdownCell` in `formatToMarkdown`   |
| **Expand `colspan` / `rowspan`**                            | Done — rectangular grid in `extractTableData`       |
| **Prefer `<caption>` / `aria-label` over “Untitled Table”** | Done — `resolveTableHeading` priority chain         |
| **Optional “first row is not header”**                      | Done — auto-detect + “First row is header” checkbox. Empty leading `<tr>` / empty-only `<thead>` are skipped so the first data row is not stolen as a GFM header. |

---

### 2. Extraction robustness (where real pages fail) — done

| Feature                               | Status                                                                                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Filter layout / decorative tables** | Done — `role="presentation"` / `role="none"`, empty grids, 1×1, and single-row pure-link nav via `shouldIncludeTable`. Optional later: class-name blacklists.      |
| **Stable table IDs (not DOM index)**  | Done — content fingerprints (`heading + shape + first rows + el id + frame path`) with collision suffixes; prefs store string ids. Legacy `number[]` still maps by extract order. Domain and pattern sources resolve independently then union, so a mixed fingerprint + index load does not drop one side. |
| **Rescan / “Refresh tables”**         | Done — popup **Refresh** button re-runs extract. Optional later: MutationObserver while popup is open.                                                              |
| **Same-origin iframes**               | Done — `collectTablesFromDocument` walks accessible `contentDocument`s; cross-origin skipped.                                                                       |
| **Nested tables**                     | Done for extract — nested tables are separate entries; parent cells strip nested table text (P1 fixtures). Hierarchy / UI grouping still optional polish.           |

---

### 3. UX that matches power users

| Feature                                 | Why                                                                                 |
| --------------------------------------- | ----------------------------------------------------------------------------------- |
| **Search / filter in the table list**   | Pages with 20+ tables are hard; preview only shows heading + row count.             |
| **Expandable preview** (first 3–5 rows) | Confidence before copy/download without hovering the page.                          |
| **Chrome Side Panel**                   | Popup closes on outside click; side panel is better for multi-step select + export. |
| **Context menu: “Export this table”**   | Right-click on a table → instant MD/CSV. Feels native.                              |
| **Keyboard shortcut** (`commands`)      | e.g. open extension / copy all selected.                                            |
| **Dark mode (match system)**            | Small polish; popup is light-only today.                                            |

**Best “wow” feature next:** context menu *or* side panel. Context menu is usually less work.

---

### 4. Export formats & workflows

Markdown + CSV already ship. Natural extensions:

- **TSV** — pastes cleanly into Excel/Sheets
- **JSON** — for scripts / AI pipelines
- **One file per table** when downloading multiple (CSV already multi-string; MD is always combined)
- **Include page URL + title in export metadata** (YAML frontmatter or a first comment line)
- **Copy as GitHub-flavored MD** with alignment if `<th align>` exists

Optional later: XLSX (adds dependency weight—usually not worth it for an extension this size).

---

### 5. Performance & architecture optimisations

| Area                                                   | Idea                                                                                                                                                                                   |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Streaming / chunked extract**                        | Huge tables: send dimensions first, full data on demand (or only selected IDs). Popup currently receives full matrices for every table.                                                |
| **Virtualize the list**                                | Many tables → only render visible rows in `#preview`.                                                                                                                                  |
| **Lower highlight debounce or use pointerenter + rAF** | 500ms can feel sluggish for hover highlight; keep debounce for thrashing, not every hover.                                                                                             |
| **`chrome.storage.sync` size**                         | Sync has tight quotas; large pattern prefs or many domains may need `local` for bulk + sync for small prefs.                                                                           |
| **Wire up performance tests properly**                 | `tests/performance/` imports Playwright, but Playwright is not always wired in `package.json` and there is no real e2e/CI. Either restore a small Playwright suite or drop dead tests. |

---

### 6. Engineering / product hygiene

Not always user-facing, but compounds quality:

1. **GitHub Actions CI** — `npm run build` + `npm run test:all` on PR
2. **Chrome Web Store package** — versioned zip from `extension/`, store listing, privacy blurb for `<all_urls>`
3. **Firefox / Edge packaging** — mostly MV3-compatible; small polyfills if any
4. **Options page** — default format, auto-save prefs, exclude filters
5. **i18n** (`chrome.i18n`) if non-English users matter

---

## Recommended sequence

```text
P0  Correctness: MD pipe escape, caption, colspan/rowspan, optional non-header first row  ✅
P1  Semantic fixtures + presentation/1×1/pure-link filter + nested cell text  ✅
P1b Stable fingerprints + Refresh + same-origin iframes  ✅
P2  UX: list search + mini preview (and/or context-menu export)
P3  Platform: Side Panel or keyboard command
P4  Formats: TSV + JSON + page metadata in export
P5  Hardening: CI, fix/remove Playwright perf suite, store release
```

---

## If only one thing next

**Context-menu “Copy as Markdown”** *or* list search + mini preview — user-facing wins now that prefs + extract robustness are in good shape.

### Good starting PR scopes

1. **Context-menu “Copy as Markdown”**  
2. **List search + expandable mini preview**  
3. **CI + store packaging**  
