/**
 * Sync tests/fixtures/expected/*.md from hand-authored registry specs
 * (p0-registry.ts expectedMarkdown) — not from a live extract/format dump.
 *
 *   node scripts/generate-p0-goldens.mjs
 *
 * If product logic fails tests, fix the product. Only change registry
 * expectations when the intended export contract itself changes.
 */

export {};
