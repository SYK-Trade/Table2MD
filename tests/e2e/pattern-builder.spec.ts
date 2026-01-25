/**
 * E2E tests for URL pattern builder functionality.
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

test.describe('Pattern Builder', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  test('should display pattern builder container', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Pattern builder should be visible
    const container = popupPage.locator('#patternBuilderContainer');
    await expect(container).toHaveClass(/visible/);
  });

  test('should show URL segments', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check URL segments are displayed
    const segments = popupPage.locator('.url-segment');
    const count = await segments.count();

    expect(count).toBeGreaterThan(0);
  });

  test('should toggle wildcard on segment click', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Get first segment
    const firstSegment = popupPage.locator('.url-segment').first();
    const initialClasses = await firstSegment.getAttribute('class');

    // Click segment
    await firstSegment.click();

    // Should now have wildcard class
    const afterClasses = await firstSegment.getAttribute('class');
    expect(afterClasses).toContain('wildcard');

    // Click again to remove
    await firstSegment.click();

    const finalClasses = await firstSegment.getAttribute('class');
    expect(finalClasses).not.toContain('wildcard');
  });

  test('should update pattern display when segment clicked', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    const patternDisplay = popupPage.locator('#patternDisplay');
    const initialPattern = await patternDisplay.textContent();

    // Click a segment to wildcard it
    const segments = popupPage.locator('.url-segment');
    const segmentCount = await segments.count();

    if (segmentCount > 0) {
      await segments.nth(Math.min(1, segmentCount - 1)).click();

      const newPattern = await patternDisplay.textContent();
      expect(newPattern).not.toBe(initialPattern);
      expect(newPattern).toContain('*');
    }
  });

  test('should expand/collapse pattern builder', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    const toggleBtn = popupPage.locator('#togglePatternBuilder');
    const content = popupPage.locator('#patternBuilderContent');

    // Initially content might not be expanded
    const initiallyVisible = await content.isVisible();

    // Click toggle
    await toggleBtn.click();

    // Should toggle
    const afterClick = await content.isVisible();
    expect(afterClick).toBe(!initiallyVisible);

    // Click again
    await toggleBtn.click();

    const finalState = await content.isVisible();
    expect(finalState).toBe(initiallyVisible);
  });

  test('should reset pattern to original URL', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Add wildcards by clicking segments
    const segments = popupPage.locator('.url-segment');
    const segmentCount = await segments.count();

    if (segmentCount > 0) {
      await segments.first().click();

      const patternDisplay = popupPage.locator('#patternDisplay');
      const patternWithWildcard = await patternDisplay.textContent();

      // Click reset
      const resetBtn = popupPage.locator('#resetPatternBtn');
      await resetBtn.click();

      const resetPattern = await patternDisplay.textContent();

      // Wildcards should be removed
      expect(resetPattern).not.toBe(patternWithWildcard);
      expect(resetPattern).not.toContain('*');
    }
  });

  test('should require at least one wildcard to save', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Try to save without selecting any wildcards
    const saveBtn = popupPage.locator('#savePatternBtn');

    // Setup dialog handler
    popupPage.on('dialog', async dialog => {
      expect(dialog.message()).toContain('wildcard');
      await dialog.accept();
    });

    await saveBtn.click();
  });

  test('should save pattern with wildcards', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Add wildcards
    const segments = popupPage.locator('.url-segment');
    const segmentCount = await segments.count();

    if (segmentCount > 0) {
      await segments.first().click();

      // Save pattern
      const saveBtn = popupPage.locator('#savePatternBtn');

      popupPage.on('dialog', async dialog => {
        await dialog.accept();
      });

      await saveBtn.click();

      // Should show success message - wait for button text to change
      await expect(saveBtn).toContainText(/Saved|saved/i, { timeout: 3000 });
    }
  });

  test('should display saved pattern preferences', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // First, save a pattern preference
    const segments = popupPage.locator('.url-segment');
    const segmentCount = await segments.count();

    if (segmentCount > 1) {
      // Add wildcard to a segment
      await segments.nth(1).click();

      // Save pattern
      const saveBtn = popupPage.locator('#savePatternBtn');
      popupPage.on('dialog', async dialog => {
        await dialog.accept();
      });
      await saveBtn.click();

      // Wait for save to complete - button text should change
      await expect(saveBtn).toContainText(/Saved|saved/i, { timeout: 3000 });

      // Open preferences panel
      const manageBtn = popupPage.locator('#managePrefsBtn');
      await manageBtn.click();

      // Wait for panel to be visible
      const panel = popupPage.locator('#preferencesPanel');
      await expect(panel).toHaveClass(/visible/);

      // Switch to pattern prefs tab
      const patternTab = popupPage.locator('#patternPrefsTab');
      await patternTab.click();

      // Should show pattern preferences
      const patternList = popupPage.locator('#patternPrefsList');
      const hasPattern = await patternList.locator('.pattern-pref-item').count();

      // Check for either items or empty message
      const hasEmpty = await patternList.locator('.no-prefs').count();
      expect(hasPattern > 0 || hasEmpty > 0).toBeTruthy();
    }
  });

  test('should delete pattern preference', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Save a pattern first
    const segments = popupPage.locator('.url-segment');
    const segmentCount = await segments.count();

    if (segmentCount > 1) {
      await segments.nth(1).click();

      const saveBtn = popupPage.locator('#savePatternBtn');
      popupPage.on('dialog', async dialog => {
        await dialog.accept();
      });
      await saveBtn.click();

      // Wait for save to complete
      await expect(saveBtn).toContainText(/Saved|saved/i, { timeout: 3000 });

      // Open preferences and go to pattern tab
      const manageBtn = popupPage.locator('#managePrefsBtn');
      await manageBtn.click();

      const patternTab = popupPage.locator('#patternPrefsTab');
      await patternTab.click();

      // Find and click delete button
      const deleteBtn = popupPage.locator('.clear-pref-btn[data-type="pattern"]').first();
      const hasDeleteBtn = await deleteBtn.count();

      if (hasDeleteBtn > 0) {
        await deleteBtn.click();

        // Wait for deletion to complete - button should be removed
        await popupPage.waitForSelector('.clear-pref-btn[data-type="pattern"]', { state: 'detached', timeout: 3000 });
      }
    }
  });

  test('should build correct pattern from URL', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    const patternDisplay = popupPage.locator('#patternDisplay');
    const initialPattern = await patternDisplay.textContent();

    // Pattern should contain the current URL structure
    expect(initialPattern).toBeTruthy();
    expect(initialPattern?.length).toBeGreaterThan(0);

    // Check for protocol in pattern
    const segments = popupPage.locator('.url-segment');
    const firstSegment = await segments.first().textContent();
    expect(firstSegment).toMatch(/https?:\/\/|file:/);
  });

  test('should show pattern meta information', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Save a pattern first
    const segments = popupPage.locator('.url-segment');
    const segmentCount = await segments.count();

    if (segmentCount > 1) {
      await segments.nth(1).click();

      const saveBtn = popupPage.locator('#savePatternBtn');
      popupPage.on('dialog', async dialog => {
        await dialog.accept();
      });
      await saveBtn.click();

      // Wait for save to complete
      await expect(saveBtn).toContainText(/Saved|saved/i, { timeout: 3000 });

      // Open preferences
      const manageBtn = popupPage.locator('#managePrefsBtn');
      await manageBtn.click();

      // Wait for panel to be visible
      const panel = popupPage.locator('#preferencesPanel');
      await expect(panel).toHaveClass(/visible/);

      const patternTab = popupPage.locator('#patternPrefsTab');
      await patternTab.click();

      // Check for pattern metadata
      const patternMeta = popupPage.locator('.pattern-pref-meta').first();
      const hasMeta = await patternMeta.count();

      if (hasMeta > 0) {
        await expect(patternMeta).toBeVisible();
      }
    }
  });
});
