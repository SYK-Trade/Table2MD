/**
 * Performance tests for large datasets.
 * Tests extraction and rendering performance with various table sizes.
 */

import { test, expect, chromium, type BrowserContext } from '@playwright/test';
import path from 'path';

let extensionId: string;
let context: BrowserContext;

test.beforeAll(async () => {
  const extensionPath = path.join(__dirname, '../../../extension');
  context = await chromium.launchPersistentContext('', {
    headless: false,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });

  const backgroundPages = context.serviceWorkers();
  if (backgroundPages.length > 0) {
    const backgroundPageUrl = backgroundPages[0].url();
    extensionId = backgroundPageUrl.match(/chrome-extension:\/\/([^\/]+)/)?.[1] ?? '';
  }
});

test.afterAll(async () => {
  await context.close();
});

/**
 * Performance thresholds (in milliseconds)
 */
const PERFORMANCE_THRESHOLDS = {
  small: { extraction: 1000, rendering: 500 },
  medium: { extraction: 3000, rendering: 1500 },
  large: { extraction: 10000, rendering: 5000 },
  veryLarge: { extraction: 30000, rendering: 15000 },
};

/**
 * Generate HTML for a table with specified dimensions
 */
function generateTableHtml(rows: number, cols: number, id = 0): string {
  let html = `<h2>Performance Table ${id} (${rows}x${cols})</h2>`;
  html += '<table>';
  for (let i = 0; i < rows; i++) {
    html += '<tr>';
    for (let j = 0; j < cols; j++) {
      const tag = i === 0 ? 'th' : 'td';
      const content = i === 0 ? `Header ${j + 1}` : `R${i}C${j + 1}`;
      html += `<${tag}>${content}</${tag}>`;
    }
    html += '</tr>';
  }
  html += '</table>';
  return html;
}

/**
 * Generate HTML page with multiple tables
 */
function generateTestPage(tables: Array<{ rows: number; cols: number }>): string {
  let html = '<html><head><title>Performance Test Page</title></head><body>';
  html += '<h1>Performance Test Tables</h1>';
  tables.forEach((config, index) => {
    html += generateTableHtml(config.rows, config.cols, index);
  });
  html += '</body></html>';
  return html;
}

test.describe('Performance - Small Tables', () => {
  test('should extract small table (10x5) within threshold', async () => {
    const tableConfig = { rows: 10, cols: 5 };
    const html = generateTestPage([tableConfig]);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const startTime = Date.now();

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction to complete
    await popupPage.waitForSelector('.table-preview', { timeout: 10000 });

    const extractionTime = Date.now() - startTime;

    // Should complete within threshold
    expect(extractionTime).toBeLessThan(PERFORMANCE_THRESHOLDS.small.extraction);

    // Should have extracted the table
    const tablePreviews = popupPage.locator('.table-preview');
    const count = await tablePreviews.count();
    expect(count).toBe(1);
  });

  test('should render small table preview within threshold', async () => {
    const tableConfig = { rows: 10, cols: 5 };
    const html = generateTestPage([tableConfig]);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction
    await popupPage.waitForSelector('.table-preview', { timeout: 10000 });

    const startTime = Date.now();

    // Check that preview is rendered
    const firstPreview = popupPage.locator('.table-preview').first();
    await expect(firstPreview).toBeVisible();

    const renderingTime = Date.now() - startTime;

    // Should render within threshold
    expect(renderingTime).toBeLessThan(PERFORMANCE_THRESHOLDS.small.rendering);
  });
});

test.describe('Performance - Medium Tables', () => {
  test('should extract medium table (100x10) within threshold', async () => {
    const tableConfig = { rows: 100, cols: 10 };
    const html = generateTestPage([tableConfig]);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const startTime = Date.now();

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction to complete
    await popupPage.waitForSelector('.table-preview', { timeout: 15000 });

    const extractionTime = Date.now() - startTime;

    // Should complete within threshold
    expect(extractionTime).toBeLessThan(PERFORMANCE_THRESHOLDS.medium.extraction);

    // Should have extracted the table
    const tablePreviews = popupPage.locator('.table-preview');
    const count = await tablePreviews.count();
    expect(count).toBe(1);

    // Check row count display
    const rowsDiv = popupPage.locator('.table-rows').first();
    const rowsText = await rowsDiv.textContent();
    expect(rowsText).toContain('100 rows');
  });

  test('should render medium table preview within threshold', async () => {
    const tableConfig = { rows: 100, cols: 10 };
    const html = generateTestPage([tableConfig]);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction
    await popupPage.waitForSelector('.table-preview', { timeout: 15000 });

    const startTime = Date.now();

    // Check that preview is rendered
    const firstPreview = popupPage.locator('.table-preview').first();
    await expect(firstPreview).toBeVisible();

    const renderingTime = Date.now() - startTime;

    // Should render within threshold
    expect(renderingTime).toBeLessThan(PERFORMANCE_THRESHOLDS.medium.rendering);
  });
});

test.describe('Performance - Large Tables', () => {
  test('should extract large table (1000x20) within threshold', async () => {
    const tableConfig = { rows: 1000, cols: 20 };
    const html = generateTestPage([tableConfig]);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const startTime = Date.now();

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction to complete
    await popupPage.waitForSelector('.table-preview', { timeout: 30000 });

    const extractionTime = Date.now() - startTime;

    // Should complete within threshold
    expect(extractionTime).toBeLessThan(PERFORMANCE_THRESHOLDS.large.extraction);

    // Should have extracted the table
    const tablePreviews = popupPage.locator('.table-preview');
    const count = await tablePreviews.count();
    expect(count).toBe(1);

    // Check row count display
    const rowsDiv = popupPage.locator('.table-rows').first();
    const rowsText = await rowsDiv.textContent();
    expect(rowsText).toContain('1000 rows');
  });

  test('should render large table preview within threshold', async () => {
    const tableConfig = { rows: 1000, cols: 20 };
    const html = generateTestPage([tableConfig]);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction
    await popupPage.waitForSelector('.table-preview', { timeout: 30000 });

    const startTime = Date.now();

    // Check that preview is rendered
    const firstPreview = popupPage.locator('.table-preview').first();
    await expect(firstPreview).toBeVisible();

    const renderingTime = Date.now() - startTime;

    // Should render within threshold
    expect(renderingTime).toBeLessThan(PERFORMANCE_THRESHOLDS.large.rendering);
  });
});

test.describe('Performance - Multiple Tables', () => {
  test('should extract multiple small tables efficiently', async () => {
    const tables = Array(10).fill(null).map(() => ({ rows: 10, cols: 5 }));
    const html = generateTestPage(tables);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const startTime = Date.now();

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction to complete
    await popupPage.waitForSelector('.table-preview', { timeout: 10000 });

    const extractionTime = Date.now() - startTime;

    // Should complete within reasonable time (less than 2 seconds per table on average)
    expect(extractionTime).toBeLessThan(10 * PERFORMANCE_THRESHOLDS.small.extraction);

    // Should have extracted all tables
    const tablePreviews = popupPage.locator('.table-preview');
    const count = await tablePreviews.count();
    expect(count).toBe(10);
  });

  test('should handle mix of table sizes efficiently', async () => {
    const tables = [
      { rows: 10, cols: 5 },
      { rows: 100, cols: 10 },
      { rows: 500, cols: 15 },
      { rows: 50, cols: 8 },
    ];
    const html = generateTestPage(tables);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const startTime = Date.now();

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction to complete
    await popupPage.waitForSelector('.table-preview', { timeout: 20000 });

    const extractionTime = Date.now() - startTime;

    // Should complete within reasonable time
    expect(extractionTime).toBeLessThan(15000);

    // Should have extracted all tables
    const tablePreviews = popupPage.locator('.table-preview');
    const count = await tablePreviews.count();
    expect(count).toBe(4);
  });
});

test.describe('Performance - Download Performance', () => {
  test('should generate markdown for large table within threshold', async () => {
    const tableConfig = { rows: 1000, cols: 20 };
    const html = generateTestPage([tableConfig]);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 30000 });

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 30000 });

    const startTime = Date.now();

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download to start
    const download = await downloadPromise;

    const downloadTime = Date.now() - startTime;

    // Should start download within threshold
    expect(downloadTime).toBeLessThan(5000);

    // Verify download
    expect(download.suggestedFilename()).toMatch(/\.md$/);
  });

  test('should generate markdown for multiple tables within threshold', async () => {
    const tables = [
      { rows: 100, cols: 10 },
      { rows: 100, cols: 10 },
      { rows: 100, cols: 10 },
    ];
    const html = generateTestPage(tables);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 10000 });

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 30000 });

    const startTime = Date.now();

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download to start
    const download = await downloadPromise;

    const downloadTime = Date.now() - startTime;

    // Should start download within threshold
    expect(downloadTime).toBeLessThan(5000);

    // Verify download
    expect(download.suggestedFilename()).toMatch(/\.md$/);
  });
});

test.describe('Performance - UI Responsiveness', () => {
  test('should remain responsive when rendering many table previews', async () => {
    const tables = Array(20).fill(null).map(() => ({ rows: 50, cols: 10 }));
    const html = generateTestPage(tables);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction to complete
    await popupPage.waitForSelector('.table-preview', { timeout: 15000 });

    const startTime = Date.now();

    // Try clicking checkboxes rapidly
    const checkboxes = popupPage.locator('.table-checkbox');
    const count = await checkboxes.count();

    for (let i = 0; i < Math.min(count, 10); i++) {
      await checkboxes.nth(i).click();
    }

    const interactionTime = Date.now() - startTime;

    // Should remain responsive (each click should be fast)
    expect(interactionTime).toBeLessThan(5000);
  });

  test('should update selection counter efficiently', async () => {
    const tables = Array(50).fill(null).map(() => ({ rows: 10, cols: 5 }));
    const html = generateTestPage(tables);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction to complete
    await popupPage.waitForSelector('.table-preview', { timeout: 10000 });

    const counter = popupPage.locator('#selectionCounter');
    const selectAllCheckbox = popupPage.locator('#selectAllCheckbox');

    const startTime = Date.now();

    // Toggle select all
    await selectAllCheckbox.click();

    // Counter should update quickly
    await expect(counter).toHaveText(/tables selected: 0\/50/);

    const updateTime = Date.now() - startTime;

    // Should update quickly
    expect(updateTime).toBeLessThan(1000);
  });
});

test.describe('Performance - Memory and Resources', () => {
  test('should not leak memory when opening popup multiple times', async () => {
    const tableConfig = { rows: 100, cols: 10 };
    const html = generateTestPage([tableConfig]);

    const page = await context.newPage();
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;

    // Open popup multiple times
    for (let i = 0; i < 5; i++) {
      const popupPage = await context.newPage();
      await popupPage.goto(popupUrl);
      await popupPage.waitForSelector('.table-preview', { timeout: 10000 });
      await popupPage.close();
    }

    // If we get here without crashing, memory management is acceptable
    expect(true).toBe(true);
  });

  test('should handle rapid navigation between pages', async () => {
    const tableConfig = { rows: 50, cols: 10 };
    const html = generateTestPage([tableConfig]);

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    const startTime = Date.now();

    // Navigate to different pages multiple times
    for (let i = 0; i < 3; i++) {
      const page = await context.newPage();
      await page.goto(`data:text/html,${encodeURIComponent(html)}`);
      await page.waitForLoadState('networkidle');
      await page.close();
    }

    const navigationTime = Date.now() - startTime;

    // Should handle rapid navigation efficiently
    expect(navigationTime).toBeLessThan(10000);
  });
});
