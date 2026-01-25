/**
 * Visual regression tests for popup UI.
 * These tests capture screenshots and compare them against baseline images
 * to detect visual changes in the popup interface.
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

test.describe('Visual Regression - Popup UI', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to sample tables page
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  /**
   * Test: Initial state of popup with tables loaded
   */
  test('should display initial popup state correctly', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Capture screenshot of initial state
    await expect(popupPage).toHaveScreenshot('popup-initial-state.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Popup with no tables
   */
  test('should display no tables state correctly', async ({ page }) => {
    // Navigate to page with no tables
    await page.goto('data:text/html,<html><body><h1>No Tables</h1></body></html>');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for status update
    await popupPage.waitForSelector('.status', { timeout: 5000 });

    // Capture screenshot
    await expect(popupPage).toHaveScreenshot('popup-no-tables.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Popup with all tables selected
   */
  test('should display all tables selected state', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Ensure all are selected
    const selectAllCheckbox = popupPage.locator('#selectAllCheckbox');
    await selectAllCheckbox.check();

    // Capture screenshot
    await expect(popupPage).toHaveScreenshot('popup-all-selected.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Popup with some tables deselected
   */
  test('should display partial selection state', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Deselect first table
    const firstCheckbox = popupPage.locator('.table-checkbox').first();
    await firstCheckbox.uncheck();

    // Capture screenshot
    await expect(popupPage).toHaveScreenshot('popup-partial-selection.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Preferences panel open
   */
  test('should display preferences panel correctly', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Wait for panel to be visible
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Capture screenshot
    await expect(popupPage).toHaveScreenshot('popup-preferences-panel.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Pattern builder expanded
   */
  test('should display pattern builder correctly', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Toggle pattern builder
    const toggleBtn = popupPage.locator('#togglePatternBuilder');
    await toggleBtn.click();

    // Wait for content to be visible
    const content = popupPage.locator('#patternBuilderContent');
    await expect(content).toBeVisible();

    // Capture screenshot
    await expect(popupPage).toHaveScreenshot('popup-pattern-builder.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Pattern builder with wildcards selected
   */
  test('should display pattern with wildcards', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Toggle pattern builder
    const toggleBtn = popupPage.locator('#togglePatternBuilder');
    await toggleBtn.click();

    // Click on a segment to add wildcard
    const segments = popupPage.locator('.url-segment');
    const segmentCount = await segments.count();

    if (segmentCount > 1) {
      await segments.nth(1).click();

      // Wait for wildcard to be applied
      await expect(segments.nth(1)).toHaveClass(/wildcard/);

      // Capture screenshot
      await expect(popupPage).toHaveScreenshot('popup-pattern-wildcards.png', {
        maxDiffPixels: 100,
        threshold: 0.2,
      });
    }
  });

  /**
   * Test: Table item with hover state
   */
  test('should display table hover state', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Hover over first table
    const firstTable = popupPage.locator('.table-preview').first();
    await firstTable.hover();

    // Wait for hover effect
    await popupPage.waitForTimeout(100);

    // Capture screenshot
    await expect(popupPage).toHaveScreenshot('popup-table-hover.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Domain preferences tab in preferences panel
   */
  test('should display domain preferences tab', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Save some preferences first
    const saveBtn = popupPage.locator('#saveDomainBtn');
    await saveBtn.click();
    await expect(saveBtn).toHaveText(/Saved/i, { timeout: 3000 });

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Wait for panel
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Ensure domain tab is active
    const domainTab = popupPage.locator('#domainPrefsTab');
    await expect(domainTab).toHaveClass(/active/);

    // Capture screenshot
    await expect(popupPage).toHaveScreenshot('popup-domain-prefs-tab.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Pattern preferences tab in preferences panel
   */
  test('should display pattern preferences tab', async () => {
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

      const savePatternBtn = popupPage.locator('#savePatternBtn');
      popupPage.on('dialog', async dialog => await dialog.accept());
      await savePatternBtn.click();
      await expect(savePatternBtn).toContainText(/Saved|saved/i, { timeout: 3000 });
    }

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Wait for panel
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Switch to pattern tab
    const patternTab = popupPage.locator('#patternPrefsTab');
    await patternTab.click();

    // Wait for tab switch
    await expect(patternTab).toHaveClass(/active/);

    // Capture screenshot
    await expect(popupPage).toHaveScreenshot('popup-pattern-prefs-tab.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Empty preferences state
   */
  test('should display empty preferences state', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Open preferences panel (should be empty on first run)
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Wait for panel
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Capture screenshot of empty state
    await expect(popupPage).toHaveScreenshot('popup-empty-preferences.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });
});

test.describe('Visual Regression - Responsive Layouts', () => {
  /**
   * Test: Popup at different viewport sizes
   */
  for (const viewport of [
    { width: 320, height: 480, name: 'mobile-small' },
    { width: 375, height: 667, name: 'mobile-regular' },
    { width: 768, height: 600, name: 'tablet' },
    { width: 400, height: 800, name: 'popup-default' },
  ]) {
    test(`should display correctly at ${viewport.name}`, async () => {
      const popupUrl = `chrome-extension://${extensionId}/popup.html`;

      // Create new page with specific viewport
      const popupPage = await context.newPage({
        viewport: { width: viewport.width, height: viewport.height },
      });
      await popupPage.goto(popupUrl);

      // Wait for tables to load
      await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

      // Capture screenshot
      await expect(popupPage).toHaveScreenshot(`popup-viewport-${viewport.name}.png`, {
        maxDiffPixels: 100,
        threshold: 0.2,
      });

      await popupPage.close();
    });
  }
});

test.describe('Visual Regression - Different States', () => {
  /**
   * Test: Error state
   */
  test('should display error state correctly', async ({ page }) => {
    // Navigate to chrome page which should show error
    const mainPage = await context.newPage();
    await mainPage.goto('chrome://version');

    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for error status
    await popupPage.waitForSelector('.status.error, .status:has-text("Error")', { timeout: 5000 });

    // Capture screenshot
    await expect(popupPage).toHaveScreenshot('popup-error-state.png', {
      maxDiffPixels: 100,
      threshold: 0.2,
    });
  });

  /**
   * Test: Loading state
   */
  test('should display loading state correctly', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();

    // Start capturing before navigation to catch loading state
    const loadPromise = popupPage.goto(popupUrl);

    // Immediately try to capture loading state
    // Note: This may be flaky as loading state is very brief
    await popupPage.waitForTimeout(100);
    await loadPromise;

    // Capture screenshot (might show brief loading indicator if it exists)
    await expect(popupPage).toHaveScreenshot('popup-loading-state.png', {
      maxDiffPixels: 200, // Allow more pixels for loading state
      threshold: 0.3,
    });
  });

  /**
   * Test: Selection counter display
   */
  test('should display selection counter correctly', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Deselect a few tables
    const checkboxes = popupPage.locator('.table-checkbox');
    const count = await checkboxes.count();

    if (count > 2) {
      await checkboxes.nth(0).uncheck();
      await checkboxes.nth(1).uncheck();

      // Get counter element
      const counter = popupPage.locator('#selectionCounter');
      await expect(counter).toBeVisible();

      // Capture screenshot showing updated counter
      await expect(popupPage).toHaveScreenshot('popup-selection-counter.png', {
        maxDiffPixels: 100,
        threshold: 0.2,
      });
    }
  });
});
