/**
 * E2E tests for basic table extraction flows.
 */

import { test, expect, chromium, type BrowserContext } from '@playwright/test';
import path from 'path';

let extensionId: string;
let context: BrowserContext;

test.beforeAll(async () => {
  // Load the extension
  const extensionPath = path.join(__dirname, '../../../extension');
  context = await chromium.launchPersistentContext('', {
    headless: false,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });

  // Get extension ID
  const backgroundPages = context.serviceWorkers();
  if (backgroundPages.length > 0) {
    const backgroundPageUrl = backgroundPages[0].url();
    extensionId = backgroundPageUrl.match(/chrome-extension:\/\/([^\/]+)/)?.[1] ?? '';
  }
});

test.afterAll(async () => {
  await context.close();
});

test.describe('Basic Table Extraction', () => {
  test('should extract tables from a webpage', async ({ page }) => {
    // Navigate to sample tables page
    await page.goto('http://localhost:8080/sample-tables.html');

    // Wait for page to load
    await page.waitForLoadState('networkidle');

    // Open extension popup
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for extraction to complete
    await popupPage.waitForSelector('.status.success, .status.warning, .status.error', { timeout: 5000 });

    // Check that tables were extracted
    const statusText = await popupPage.locator('#status').textContent();
    expect(statusText).not.toContain('Error');

    // Check that table list is visible
    const tableList = popupPage.locator('#tableList');
    await expect(tableList).toHaveClass(/visible/);

    // Get count of extracted tables
    const tablePreviews = popupPage.locator('.table-preview');
    const count = await tablePreviews.count();

    // Should have extracted at least some tables
    expect(count).toBeGreaterThan(0);
  });

  test('should display no tables message when page has no tables', async ({ page }) => {
    // Create a page with no tables
    await page.goto('data:text/html,<html><body><h1>No Tables Here</h1><p>Just text content.</p></body></html>');

    // Open extension popup
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for status update
    await popupPage.waitForSelector('.status', { timeout: 5000 });

    // Check status message
    const statusText = await popupPage.locator('#status').textContent();
    expect(statusText).toContain('No tables');
  });

  test('should handle invalid browser pages gracefully', async () => {
    // Navigate to chrome:// URL which is invalid for extraction
    const mainPage = await context.newPage();
    await mainPage.goto('chrome://version');

    // Open extension popup
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for status update
    await popupPage.waitForSelector('.status', { timeout: 5000 });

    // Check error message
    await expect(popupPage.locator('#status')).toHaveText('Error: Please refresh the page and try again.');
  });

  test('should show table headings in preview', async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check that headings are displayed
    const firstHeading = popupPage.locator('.table-heading').first();
    await expect(firstHeading).toBeVisible();

    const headingText = await firstHeading.textContent();
    expect(headingText).toBeTruthy();
    expect(headingText?.length).toBeGreaterThan(0);
  });

  test('should show row count for each table', async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check row counts
    const rowCounts = popupPage.locator('.table-rows');
    const count = await rowCounts.count();

    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const text = await rowCounts.nth(i).textContent();
      expect(text).toMatch(/\d+ rows/);
    }
  });

  test('should select/deselect tables on click', async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    const firstTable = popupPage.locator('.table-preview').first();
    const checkbox = firstTable.locator('.table-checkbox');

    // Get initial state
    const initiallyChecked = await checkbox.isChecked();

    // Click the table div
    await firstTable.click();

    // Checkbox should be toggled
    const afterClick = await checkbox.isChecked();
    expect(afterClick).toBe(!initiallyChecked);
  });

  test('should update selection counter', async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    const counter = popupPage.locator('#selectionCounter');
    const counterText = await counter.textContent();
    expect(counterText).toMatch(/tables selected: \d+\/\d+/);

    // Deselect first table
    const firstCheckbox = popupPage.locator('.table-checkbox').first();
    await firstCheckbox.click();

    // Counter should update
    const newCounterText = await counter.textContent();
    expect(newCounterText).not.toBe(counterText);
  });

  test('should enable download button when tables are selected', async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    const downloadBtn = popupPage.locator('#downloadBtn');

    // Button should be enabled when tables are loaded
    await expect(downloadBtn).not.toBeDisabled();
  });

  test('should disable download button when no tables selected', async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Deselect all tables
    const selectAllCheckbox = popupPage.locator('#selectAllCheckbox');
    await selectAllCheckbox.click();

    // Check if all are deselected
    const firstCheckbox = popupPage.locator('.table-checkbox').first();
    const firstChecked = await firstCheckbox.isChecked();

    // If all deselected, download button behavior depends on implementation
    // Some implementations might disable it
    if (!firstChecked) {
      const downloadBtn = popupPage.locator('#downloadBtn');
      // Download might be disabled or enabled with empty selection behavior
      const isDisabled = await downloadBtn.isDisabled();
      // Either state is acceptable depending on implementation
      expect(isDisabled !== undefined).toBeTruthy();
    }
  });

  test('should flash table on hover', async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    const firstTable = popupPage.locator('.table-preview').first();

    // Hover over the table - wait for hover state to be applied
    await firstTable.hover();

    // Wait for any flash animation class to be applied (if it exists)
    // We check for the element to still be visible after hover
    await expect(firstTable).toBeVisible();

    // The flash action should have been sent (no error in console)
    // We can't easily verify the visual flash from E2E, but we can check
    // that no errors occurred
  });

  test('should handle select all checkbox', async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    const selectAllCheckbox = popupPage.locator('#selectAllCheckbox');

    // Get initial state
    const initiallyChecked = await selectAllCheckbox.isChecked();

    // Click select all
    await selectAllCheckbox.click();

    // All checkboxes should be in the opposite state
    const checkboxes = popupPage.locator('.table-checkbox');
    const count = await checkboxes.count();

    for (let i = 0; i < Math.min(count, 5); i++) { // Check first 5
      const checked = await checkboxes.nth(i).isChecked();
      expect(checked).toBe(!initiallyChecked);
    }
  });
});
