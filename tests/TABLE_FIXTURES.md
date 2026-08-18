# Table Fixture Test Cases

Strategy for a curated corpus of HTML tables used to harden Table2MD extraction and Markdown/CSV export. Goal: cover **real failure modes**, not every possible table on the web.

---

## Why this exists

Table extraction is a domain where clean unit tests pass while production still breaks. Structural quirks (multi-row headers, spans, layout tables) and text quirks (`|`, `<br>`, newlines) often only show up on real financial, wiki, and docs pages.

Existing coverage (`tests/fixtures/sample-tables.html`, `tableHtmlFixtures`, extractor unit tests) is a start. What we need is a **systematic taxonomy** tied to **export quality**, not only “table found.”

---

## Principles

| Do | Don't |
| -- | ----- |
| Curate by structural / text risk | Accumulate random volume |
| One strong representative per pattern | Clone full live sites |
| Assert **intentional** expected grid + Markdown | Only assert “N cells extracted” |
| Write expectations from desired behavior | Capture expectations from a live buggy/current run |
| Grow from real user/page failures | Invent 200 synthetic CSS variants |
| Keep fixtures minimal, stable, anonymized | Depend on live network HTML |

**Impossible and not worth it:** covering “all possible tables.”  
**Worth it:** structural patterns, Markdown-breaking text, semantic ambiguity, and a few real-world-ish fixtures.

Healthy loop:

```text
user paste / report → minimal HTML repro → hand-written expected grid/MD → test fails → fix product → stays forever
```

---

## How to write fixture tests (correctness, not green-at-all-costs)

This section is the **required approach** for anyone adding gallery / golden / registry tests. It exists so we never again treat “current code output” as the expected result just to get a green suite.

### The rule

> **Expectations are the specification of correct export behavior.**  
> **Product code is what we verify against that specification.**  
> If they disagree, the code is wrong (or the expectation was mistaken)—not the other way around by default.

Tests exist to **challenge** `extractTableData` / `formatToMarkdown` (and related helpers). They do **not** exist to rubber-stamp whatever those functions already emit.

### Forbidden: characterization dumps

Do **not**:

1. Run extract + format on the fixture HTML  
2. Write that output into `expected/*.md` or `expectedGrid` / `expectedMarkdown`  
3. Assert equality so the suite goes green  

That only proves “code matches itself.” A wrong merge, unescaped `|`, smashed `CMPRs.`, or shifted rowspan row would become the “correct” answer forever.

Also forbidden as a fix loop:

```text
test fails → regenerate expected from live output → commit → green
```

That hides regressions instead of finding them.

### Required: intentional specs

For each fixture, author **by hand** (from the HTML and the failure mode you care about):

| Artifact | What it is |
| -------- | ---------- |
| **Gallery HTML** | Minimal repro with stable `id` + comment stating the risk |
| **`expectedGrid`** | The rectangular grid that extraction **should** produce (merged headers, expanded spans, normalized text) |
| **`expectedMarkdown`** | The full MD export that **should** result (heading + pipes + escapes) |
| **`mustContain` / `mustNotContain`** | Short probes for the classic bug shape (e.g. must contain `CMP Rs.`, must not contain `CMPRs.`) |

Work order:

```text
1. Write / reduce HTML fixture (what the page looks like)
2. Decide correct grid by inspection (what Table2MD should extract)
3. Decide correct Markdown by inspection (what export should look like)
4. Encode those as expected* in the registry (hand-authored)
5. Wire test: product output must equal expected*
6. If red: fix product (or fix a mistaken expectation after deliberate review)
7. Optionally sync expected/<id>.md from the registry for human review in git
```

You may use the current implementation as a **hint** while drafting expectations, but every cell and every MD line must be **reviewed against intent**. Never paste runtime output into the registry without that review.

### What good assertions look like

Prefer layers, not a single opaque snapshot:

1. **`extractTableData` ≡ `expectedGrid`** — primary extraction contract  
2. **`formatToMarkdown(...)` ≡ `expectedMarkdown`** — primary export contract  
3. **`mustContain` / `mustNotContain`** — failure-mode probes that stay meaningful even if someone weakens the full string  
4. **Shape checks** — rectangular grid; stable MD column count across rows  
5. **Regression probes** — for the worst bugs, explicit “if logic is wrong, this fails” cases (e.g. rowspan must not shift `Banana` into the category column)

Cell counts alone (“3 rows, 4 cols”) are **not** enough.

### Golden files vs registry

| Source of truth | Role |
| --------------- | ---- |
| **Registry** (`p0-registry.ts`, `p1-registry.ts`, `p2-registry.ts`, `p3-registry.ts`) | Hand-authored `expectedGrid` / `expectedMarkdown` / probes — **spec** |
| **`expected/<id>.md`** | Human-reviewable copy of intentional MD for PR diffs — **not** a dump from live extract |

`scripts/generate-p0-goldens.mjs` (or successors) may only **materialize registry `expectedMarkdown` into files**. It must **not** call extract/format and treat that as expected.

When the **product** changes correctly and the **contract** should change, update the registry by hand (or with careful review), then sync files. When the **product** is wrong, fix the product; leave the expectation alone.

### Red-first when fixing bugs

When a real page breaks export:

1. Minimal HTML that still fails  
2. Hand-written expected grid/MD for the **correct** output  
3. Test **fails** on current code  
4. Implement the fix  
5. Test **passes** without rewriting expectations to match the old bug  

If the test was green before the fix and you only added a snapshot of pre-fix output, you did not add a regression test.

### Anti-patterns (quick list)

| Anti-pattern | Why it fails us |
| ------------ | --------------- |
| Generate expected MD from live pipeline | Locks in bugs; tests code against itself |
| Update goldens to silence CI | Turns the suite into a no-op |
| Assert only “table found” / row count | Misses broken pipes, merges, spans |
| Huge live-site HTML as fixture | Flaky, opaque, hard to maintain |
| One giant snapshot with no probes | Hard to see *which* failure mode regressed |

---

## Recommended layout

```text
tests/fixtures/gallery/
  01-basic.html
  02-headers.html
  03-spans.html
  04-messy-text.html
  05-semantics.html
  06-layout-noise.html
  07-scale.html           # P2 wide / tall
  08-completeness.html    # P2 hidden / spa host / iframe shell
  09-locales.html         # P3 RTL / CJK / combining / ARIA grid

tests/fixtures/expected/
  <table-id>.md           # review copy of intentional Markdown (from registry)
  <table-id>.csv          # optional intentional CSV

tests/fixtures/p0-registry.ts   # hand-authored specs (P0)
tests/fixtures/p1-registry.ts   # hand-authored specs (P1)
tests/fixtures/p2-registry.ts   # hand-authored specs (P2)
tests/fixtures/p3-registry.ts   # hand-authored specs (P3)
```

Each table should have:

- A stable `id` (used as the golden filename stem and registry key)
- A short HTML comment: *what this fixture is testing*

---

## How tests are wired

| Layer | Role |
| ----- | ---- |
| **Registry specs** | Hand-authored `expectedGrid` / `expectedMarkdown` / probes — source of truth |
| **Unit** | Load gallery table by id → `extractTableData` / `formatToMarkdown` → assert against registry |
| **Gallery HTML** | Minimal input; also loadable manually in a browser |
| **`expected/*.md` files** | Reviewable MD mirrors of registry intent (PR-friendly diffs) |

Prefer local fixtures first. Do not aim for Playwright against the live web until the local corpus is solid.

For each fixture:

```text
input:   gallery HTML #table-id
spec:    registry.expectedGrid + registry.expectedMarkdown
assert:  extract(table) === expectedGrid
         format(...)   === expectedMarkdown
         mustContain / mustNotContain hold
```

That catches “extracted but Markdown is broken” — the class of bug multi-row financial headers produce — **and** refuses to accept a broken extract as the baseline.

---

## Target size

Roughly **25–40 tables**, not hundreds. After the initial matrix, add a fixture only when a real page breaks extraction or export (regression-driven growth).

---

## Coverage matrix (by risk)

### P0 — breaks grid or GFM alignment

**Status: implemented** — gallery HTML + hand-authored specs in `tests/fixtures/p0-registry.ts` (`expectedGrid` / `expectedMarkdown` / failure probes) + `tests/unit/table-fixtures-p0.test.ts`. Specs are intentional correctness contracts, not runtime characterization dumps.

| ID | Variant | Why it bites |
| -- | ------- | ------------ |
| `multi-row-thead` | Multi-row `<thead>` (labels + units) | Merged/misaligned header cells in MD |
| `br-in-headers` | `<br>` inside header cells | Newlines / smashed labels (`CMP` / `Rs.`) |
| `whitespace-newlines` | Extra whitespace / newlines in cells | Broken pipes or ragged rows |
| `colspan-header` | `colspan` in header row(s) | Wrong column count |
| `rowspan-body` | `rowspan` in body | Wrong grid → wrong pipes |
| `colspan-rowspan-mixed` | Spans in both header and body | Compound expand bugs |
| `pipe-in-cells` | `\|` in cell text | Unescaped MD table break |
| `md-special-chars` | `*`, `_`, backticks, HTML entities | Wrong text or broken emphasis |
| `empty-cells` | Empty / sparse cells | Separator or column drift |
| `ragged-rows` | Rows with unequal cell counts (no spans) | Trailing empty cols, pad errors |
| `trailing-empty-cols` | Empty last columns | Column count drift |

### P1 — semantic / selection quality

**Status: implemented** — gallery HTML (`05-semantics.html`, `06-layout-noise.html`) + hand-authored specs in `tests/fixtures/p1-registry.ts` + `tests/unit/table-fixtures-p1.test.ts`. Includes product contracts for header detection, heading resolution, nested tables, and filtering `role="presentation"` / 1×1 decorative tables.

| ID | Variant | Why it bites |
| -- | ------- | ------------ |
| `no-thead-all-td` | No `<thead>`, all `<td>` | Header detection wrong |
| `first-row-not-header` | First row is data | Optional / auto header mode |
| *(unit)* empty first `<tr>` / empty-only thead | Leading empty row | Must not treat the next data row as a GFM header (`detectFirstRowIsHeader`) |
| `th-in-first-column` | Row headers only (`th` in first col) | Ambiguous header model |
| `caption` | `<caption>` present | Heading resolution |
| `aria-label-table` | `aria-label` on `<table>` | Heading without nearby `h*` |
| `nearby-heading` | Preceding `h1`–`h6` | Classic heading pairing |
| `untitled` | No caption / aria / heading | “Untitled Table” fallback |
| `nested-tables` | Table inside table cell | Double-count or flatten poorly |
| `role-presentation` | Layout table `role="presentation"` | Noise on news/docs chrome |
| `tiny-1x1` | 1×1 decorative table | Should often be filtered |
| `summary-footer-row` | “Median: 14 Co.” style footer | Looks like data; often wanted as a row |
| `tfoot` | Explicit `<tfoot>` | Whether to include / place |

### P2 — completeness and scale

**Status: implemented** — gallery HTML (`07-scale.html`, `08-completeness.html`) + hand-authored specs in `tests/fixtures/p2-registry.ts` + `tests/unit/table-fixtures-p2.test.ts`. Hidden tables are still exported; SPA tables appear when extract is re-run (popup **Refresh** button); same-origin iframe tables are collected via `contentDocument` walk.

| ID | Variant | Why it bites |
| -- | ------- | ------------ |
| `wide-many-columns` | 15+ columns | Popup payload, MD readability |
| `tall-many-rows` | Large body | Perf / memory |
| `display-none` | Table in hidden panel | Export or skip? (currently **exported**) |
| `late-spa-inject` | Table added after load | Re-call extract / Refresh finds it |
| `same-origin-iframe` | Table inside iframe | Same-origin walk extracts it; cross-origin still invisible |

### P3 — edge locales / out-of-scope unless product expands

**Status: implemented** — gallery HTML (`09-locales.html`) + hand-authored specs in `tests/fixtures/p3-registry.ts` + `tests/unit/table-fixtures-p3.test.ts`. Locks **Unicode-preserving export** for real `<table>` cells (RTL, CJK, combining marks) and documents that div/ARIA grids remain **out of scope** (not extracted).

| ID | Variant | Why it bites |
| -- | ------- | ------------ |
| `rtl-text` | RTL cell content | Normalize / direction quirks |
| `cjk-text` | CJK without spaces | Width / wrapping assumptions |
| `combining-marks` | Unicode combining characters | Escape / normalize edges |
| `aria-grid-div` | Div-based “table” / ARIA grid | Out of scope unless product expands |

---

## Real-world-ish seeds (high value)

Anonymized, minimal clones of patterns—not full pages:

| Fixture idea | Patterns exercised |
| ------------ | ------------------ |
| **Screener / financial multi-header** | Multi-row thead, `<br>` units (`Rs.`, `%`), blank metric cells, median summary row |
| **Wikipedia-style** | `colspan` section headers, row headers, citations-like text with `\|` |
| **Docs / admin** | Nested layout tables + one real data table; `role="presentation"` noise |
| **Simple blog** | Caption or `h2` + clean thead/tbody |

The broken financial export case should become something like:

```text
#screener-multiheader  →  hand-authored expected grid/MD in registry + expected/screener-multiheader.md
```

That single regression is higher value than dozens of invent-for-coverage cases. Specs for it must still be intentional (correct merge + units + rows), not a dump of today’s export.

---

## Explicit non-goals

- Full live site clones (fragile, flaky, ToS noise)
- Exhaustive CSS themes (borders, zebra stripes) — irrelevant to extraction
- Div/ARIA grids everywhere unless product scope expands
- Hundreds of unnamed fixtures that fail without a clear story
- Characterization tests that only freeze current output without asserting intent

---

## Initial implementation order

1. **Regression fixture** for the financial multi-header / `<br>` / median-row case + intentional expected MD  
2. Fill **P0** matrix (~10–12 tables) with intentional expected grid/MD — **done**  
3. Fill **P1** semantic cases (~10–12) the same way — **done**  
4. Add **P2** completeness/scale fixtures — **done** (iframe walk + Refresh UI shipped; hidden-table policy still “export”)  
5. Add **P3** locale / out-of-scope fixtures — **done** (Unicode preserve + ARIA grid non-extraction)  
6. Grow thereafter only from **real failures**

---

## Assertion sketch

Pseudo-flow for unit tests (P0 pattern; reuse for P1+):

```ts
// Registry entry is the hand-authored spec (NOT produced by extract/format):
//   expectedGrid, expectedMarkdown, mustContain, mustNotContain
//
// For each entry:
// 1. Load gallery HTML; get table by id
// 2. data = extractTableData(table)
// 3. md = formatToMarkdown([{ heading, data, firstRowIsHeader }])
// 4. expect(data).toEqual(expectedGrid)           // intentional
// 5. expect(md).toEqual(expectedMarkdown)         // intentional
// 6. for (s of mustContain) expect(md).toContain(s)
// 7. for (s of mustNotContain) expect(md).not.toContain(s)
// 8. optional: expected/*.md file matches expectedMarkdown (review mirror only)
```

Optional: CSV export matches hand-authored `expected/${id}.csv` (same intentional rules).

---

## Checklist for adding a new fixture

When a real page breaks Table2MD (or when filling the next priority matrix):

- [ ] Reduce to the smallest HTML that still fails (or still exercises the risk)  
- [ ] Assign a stable `id` and document the failure mode in an HTML comment  
- [ ] Place under the right gallery file (or a new `0N-*.html` if needed)  
- [ ] **Hand-write** `expectedGrid` for correct extraction (inspect the HTML; do not paste live extract output unchecked)  
- [ ] **Hand-write** `expectedMarkdown` for correct export (include pipe escapes, merged headers, etc.)  
- [ ] Add `mustContain` / `mustNotContain` for the classic bug shape  
- [ ] Wire an automated test that **fails on current product** if the bug is still present  
- [ ] Implement the product fix if needed  
- [ ] Confirm tests pass **without** rewriting expectations to match a buggy run  
- [ ] Sync `expected/<id>.md` from the registry for review (optional helper: `node scripts/generate-p0-goldens.mjs` — registry → files only)  
- [ ] Update registry / golden **only** when the intentional contract changes

---

## Related files

| Path | Role |
| ---- | ---- |
| `tests/fixtures/gallery/` | Curated HTML tables (input) |
| `tests/fixtures/expected/` | Review copies of intentional Markdown |
| `tests/fixtures/p0-registry.ts` | **P0 source of truth** — hand-authored expected grid/MD/probes |
| `tests/fixtures/p1-registry.ts` | **P1 source of truth** — semantic / selection intentional specs |
| `tests/fixtures/p2-registry.ts` | **P2 source of truth** — scale / completeness intentional specs |
| `tests/fixtures/p3-registry.ts` | **P3 source of truth** — locale / out-of-scope intentional specs |
| `tests/unit/table-fixtures-p0.test.ts` | Asserts product logic against P0 registry specs |
| `tests/unit/table-fixtures-p1.test.ts` | Asserts product logic against P1 registry specs |
| `tests/unit/table-fixtures-p2.test.ts` | Asserts product logic against P2 registry specs |
| `tests/unit/table-fixtures-p3.test.ts` | Asserts product logic against P3 registry specs |
| `scripts/generate-p0-goldens.mjs` | Syncs `expected/*.md` **from P0 registry only** (never from live extract) |
| `scripts/generate-p1-goldens.mjs` | Syncs `expected/*.md` **from P1 registry only** (never from live extract) |
| `scripts/generate-p2-goldens.mjs` | Syncs `expected/*.md` **from P2 registry only** (never from live extract) |
| `scripts/generate-p3-goldens.mjs` | Syncs `expected/*.md` **from P3 registry only** (never from live extract) |
| `tests/fixtures/sample-tables.html` | Existing sample page |
| `tests/fixtures/test-data.ts` | Shared TS fixtures / HTML snippets |
| `tests/unit/content.extractor.test.ts` | Extractor unit tests |
| `tests/unit/popup.utils.test.ts` | Markdown formatting tests |
| `tests/README.md` | Test suite overview |
| `ROADMAP.md` | Product gaps (layout filter, stable IDs, rescan, iframes) |

---

## Summary

| Item | Guidance |
| ---- | -------- |
| **Corpus size** | ~25–40 curated tables, then regression-only growth |
| **Priority** | P0 grid/MD breaks → P1 semantics → P2 completeness → P3 locale/out-of-scope |
| **Assertions** | Hand-authored grid + Markdown (primary), probes, optional CSV |
| **Source of truth for expectations** | Intentional registry specs, reviewed against correct behavior |
| **Source of truth for new cases** | Real broken pages reduced to minimal HTML |
| **Never** | Capture expected output from a live run just to go green |
| **Not a goal** | Exhaustive coverage of every web table style |
