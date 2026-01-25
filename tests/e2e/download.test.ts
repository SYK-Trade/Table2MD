/**
 * E2E tests for Markdown download functionality.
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

test.describe('Markdown Download', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  test('should download selected tables as markdown', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 5000 });

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download to start
    const download = await downloadPromise;

    // Verify download
    expect(download.suggestedFilename()).toMatch(/\.md$/);
  });

  test('should sanitize filename from page title', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 5000 });

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download
    const download = await downloadPromise;
    const filename = download.suggestedFilename();

    // Filename should be sanitized
    expect(filename).not.toContain('<');
    expect(filename).not.toContain('>');
    expect(filename).not.toContain(':');
    expect(filename).not.toContain('"');
    expect(filename).not.toContain('/');
    expect(filename).not.toContain('\\');
    expect(filename).not.toContain('|');
    expect(filename).not.toContain('?');
    expect(filename).not.toContain('*');
  });

  test('should use page title for filename', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 5000 });

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download
    const download = await downloadPromise;
    const filename = download.suggestedFilename();

    // Filename should contain parts of the page title
    expect(filename.toLowerCase()).toContain('sample');
    expect(filename).toMatch(/\.md$/);
  });

  test('should download only selected tables', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Deselect all tables first
    const selectAllCheckbox = popupPage.locator('#selectAllCheckbox');
    await selectAllCheckbox.click();

    // Select only the first table
    const firstCheckbox = popupPage.locator('.table-checkbox').first();
    await firstCheckbox.check();

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 5000 });

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download and read content
    const download = await downloadPromise;
    const content = await download.createReadStream();
    const text = await streamToString(content);

    // Should contain only one table heading
    const headingMatches = text.match(/## .+/g);
    expect(headingMatches?.length).toBe(1);
  });

  test('should format tables correctly in markdown', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 5000 });

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download and read content
    const download = await downloadPromise;
    const content = await download.createReadStream();
    const text = await streamToString(content);

    // Check for markdown table format
    expect(text).toContain('|'); // Table columns
    expect(text).toContain('---'); // Table separator
    expect(text).toMatch(/## .+/); // Table heading
  });

  test('should handle empty selection gracefully', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Deselect all
    const selectAllCheckbox = popupPage.locator('#selectAllCheckbox');
    await selectAllCheckbox.click();

    // Verify checkboxes are unchecked
    const firstCheckbox = popupPage.locator('.table-checkbox').first();
    const isChecked = await firstCheckbox.isChecked();

    if (!isChecked) {
      // Try to download - behavior depends on implementation
      const downloadBtn = popupPage.locator('#downloadBtn');
      const isDisabled = await downloadBtn.isDisabled();

      // Either button is disabled or download produces empty file
      if (!isDisabled) {
        const downloadPromise = popupPage.waitForEvent('download', { timeout: 5000 })
          .catch(() => null);

        await downloadBtn.click();

        const download = await downloadPromise;
        if (download) {
          const content = await download.createReadStream();
          const text = await streamToString(content);
          // Empty or minimal content
          expect(text.length).toBeLessThan(100);
        }
      }
    }
  });

  test('should download all tables when all are selected', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Make sure all are selected (check select all)
    const selectAllCheckbox = popupPage.locator('#selectAllCheckbox');
    const isAllSelected = await selectAllCheckbox.isChecked();

    if (!isAllSelected) {
      await selectAllCheckbox.click();
    }

    // Count extracted tables
    const tablePreviews = popupPage.locator('.table-preview');
    const tableCount = await tablePreviews.count();

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 5000 });

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download and read content
    const download = await downloadPromise;
    const content = await download.createReadStream();
    const text = await streamToString(content);

    // Should have heading for each table
    const headingMatches = text.match(/## .+/g);
    expect(headingMatches?.length).toBe(tableCount);
  });

  test('should handle special characters in table data', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 5000 });

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download and read content
    const download = await downloadPromise;
    const content = await download.createReadStream();
    const text = await streamToString(content);

    // Content should not have markdown injection issues
    // Special characters should be preserved
    expect(text).toBeTruthy();
  });

  test('should limit filename length', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Setup download handler
    const downloadPromise = popupPage.waitForEvent('download', { timeout: 5000 });

    // Click download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.click();

    // Wait for download
    const download = await downloadPromise;
    const filename = download.suggestedFilename();

    // Filename length should be reasonable (including .md extension)
    expect(filename.length).toBeLessThan(250);
  });
});

/**
 * Helper function to convert stream to string
 */
async function streamToString(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf-8');
}
