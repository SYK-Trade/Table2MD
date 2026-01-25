/**
 * E2E tests for preference management UI.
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

test.describe('Preference Management', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to a page with tables
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  test('should show preferences panel button', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check for manage preferences button
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await expect(manageBtn).toBeVisible();
  });

  test('should open preferences panel', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Click manage preferences
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Panel should be visible
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);
  });

  test('should close preferences panel', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Open panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Close panel
    const closeBtn = popupPage.locator('#closePrefsBtn');
    await closeBtn.click();

    // Panel should not be visible
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).not.toHaveClass(/visible/);
  });

  test('should close panel when clicking outside', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Open panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Click on the panel overlay (not the content)
    const panel = popupPage.locator('#preferencesPanel');
    await panel.click({ position: { x: 10, y: 10 } });

    // Panel should close
    await expect(panel).not.toHaveClass(/visible/);
  });

  test('should display empty state for no preferences', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Open panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Check for empty state message
    const domainList = popupPage.locator('#domainPrefsList');
    const hasEmptyMessage = await domainList.locator('.no-prefs').count();
    const hasItems = await domainList.locator('.preference-item').count();

    // Should have either empty message or no items
    expect(hasEmptyMessage > 0 || hasItems === 0).toBeTruthy();
  });

  test('should save domain preferences', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Click save domain button
    const saveBtn = popupPage.locator('#saveDomainBtn');
    await saveBtn.click();

    // Should show saved message
    await expect(saveBtn).toHaveText(/Saved/i);
  });

  test('should display saved domain preferences', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Save preferences first
    const saveBtn = popupPage.locator('#saveDomainBtn');
    await saveBtn.click();

    // Wait for save to complete - button text should change
    await expect(saveBtn).toHaveText(/Saved/i, { timeout: 3000 });

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Wait for panel to be visible
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Check for saved preferences
    const domainList = popupPage.locator('#domainPrefsList');
    const domainName = domainList.locator('.domain-name').first();

    // Should have at least one domain listed
    const count = await domainList.locator('.preference-item').count();
    expect(count).toBeGreaterThan(0);
  });

  test('should show table count for domain preferences', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Save preferences
    const saveBtn = popupPage.locator('#saveDomainBtn');
    await saveBtn.click();

    // Wait for save to complete
    await expect(saveBtn).toHaveText(/Saved/i, { timeout: 3000 });

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Wait for panel to be visible
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Check table count display
    const prefsCount = popupPage.locator('.prefs-count').first();
    await expect(prefsCount).toBeVisible();

    const countText = await prefsCount.textContent();
    expect(countText).toMatch(/\d+ table\(s\)/);
  });

  test('should clear domain preference', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Save preferences first
    const saveBtn = popupPage.locator('#saveDomainBtn');
    await saveBtn.click();

    // Wait for save to complete
    await expect(saveBtn).toHaveText(/Saved/i, { timeout: 3000 });

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Wait for panel to be visible
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Find and click clear button
    const clearBtn = popupPage.locator('.clear-pref-btn').first();
    const hasClearBtn = await clearBtn.count();

    if (hasClearBtn > 0) {
      // Get initial count
      const initialCount = await popupPage.locator('.preference-item').count();

      await clearBtn.click();

      // Wait for preference to be removed - count should decrease
      await popupPage.waitForFunction(
        (count) => document.querySelectorAll('.preference-item').length < count,
        initialCount,
        { timeout: 3000 }
      );
    }
  });

  test('should clear all preferences', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Save preferences
    const saveBtn = popupPage.locator('#saveDomainBtn');
    await saveBtn.click();

    // Wait for save to complete
    await expect(saveBtn).toHaveText(/Saved/i, { timeout: 3000 });

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Wait for panel to be visible
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Handle confirmation dialog
    popupPage.on('dialog', async dialog => {
      await dialog.accept();
    });

    // Click clear all button
    const clearAllBtn = popupPage.locator('#clearAllPrefsBtn');
    await clearAllBtn.click();

    // Wait for clear to complete - items should be removed or empty message shown
    await popupPage.waitForFunction(() => {
      const items = document.querySelectorAll('.preference-item');
      const emptyMsg = document.querySelectorAll('.no-prefs');
      return items.length === 0 || emptyMsg.length > 0;
    }, { timeout: 3000 });

    // Preferences should be cleared
    const domainList = popupPage.locator('#domainPrefsList');
    const hasEmptyMessage = await domainList.locator('.no-prefs').count();
    const hasItems = await domainList.locator('.preference-item').count();

    expect(hasItems === 0 || hasEmptyMessage > 0).toBeTruthy();
  });

  test('should switch between domain and pattern tabs', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Click pattern prefs tab
    const patternTab = popupPage.locator('#patternPrefsTab');
    await patternTab.click();

    // Pattern tab should be active
    await expect(patternTab).toHaveClass(/active/);

    // Pattern list should be visible
    const patternList = popupPage.locator('#patternPrefsList');
    await expect(patternList).toHaveCSS('display', 'block');

    // Domain list should be hidden
    const domainList = popupPage.locator('#domainPrefsList');
    await expect(domainList).toHaveCSS('display', 'none');

    // Switch back to domain tab
    const domainTab = popupPage.locator('#domainPrefsTab');
    await domainTab.click();

    await expect(domainTab).toHaveClass(/active/);
    await expect(domainList).toHaveCSS('display', 'block');
    await expect(patternList).toHaveCSS('display', 'none');
  });
});
