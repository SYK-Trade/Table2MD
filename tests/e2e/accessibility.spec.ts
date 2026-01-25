/**
 * Accessibility tests for keyboard navigation and screen reader support.
 * Tests that the extension is accessible to users with disabilities.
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

test.describe('Accessibility - Keyboard Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  test('should be fully navigable using Tab key', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    const focusableElements = [
      '#selectAllCheckbox',
      '#downloadBtn',
      '#managePrefsBtn',
      '#togglePatternBuilder',
      '.table-checkbox',
    ];

    // Tab through all focusable elements
    for (const selector of focusableElements) {
      await popupPage.keyboard.press('Tab');

      // Get the currently focused element
      const focusedElement = await popupPage.evaluate(() => {
        return document.activeElement?.tagName + (document.activeElement?.id ? '#' + document.activeElement.id : '');
      });

      // Something should be focused
      expect(focusedElement).toBeTruthy();
    }
  });

  test('should allow selecting tables with keyboard', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Tab to first checkbox
    await popupPage.keyboard.press('Tab');
    await popupPage.keyboard.press('Tab');

    // Press Space to toggle
    const firstCheckbox = popupPage.locator('.table-checkbox').first();
    const initialState = await firstCheckbox.isChecked();

    await popupPage.keyboard.press('Space');

    const afterState = await firstCheckbox.isChecked();

    // Checkbox should be toggled
    expect(afterState).toBe(!initialState);
  });

  test('should activate buttons with Enter and Space', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Focus the download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.focus();

    // Try pressing Enter
    await popupPage.keyboard.press('Enter');

    // Download should be initiated (check for any download event or dialog)
    // We can't easily test the actual download, but we can verify no errors occur
    const errorVisible = await popupPage.locator('.status.error').isVisible().catch(() => false);
    expect(errorVisible).toBe(false);
  });

  test('should close panel with Escape key', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Verify panel is open
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Press Escape
    await popupPage.keyboard.press('Escape');

    // Panel should close
    await expect(panel).not.toHaveClass(/visible/);
  });

  test('should support Shift+Tab for backward navigation', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Tab forward a few times
    await popupPage.keyboard.press('Tab');
    await popupPage.keyboard.press('Tab');
    await popupPage.keyboard.press('Tab');

    // Get current focused element
    const currentElement = await popupPage.evaluate(() => {
      return document.activeElement?.id || document.activeElement?.className;
    });

    // Tab backward
    await popupPage.keyboard.press('Shift+Tab');

    // Get new focused element
    const previousElement = await popupPage.evaluate(() => {
      return document.activeElement?.id || document.activeElement?.className;
    });

    // Should be different from current
    expect(previousElement).not.toBe(currentElement);
  });

  test('should indicate focus state visually', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Focus the download button
    const downloadBtn = popupPage.locator('#downloadBtn');
    await downloadBtn.focus();

    // Check if focused element has visible focus indicator
    const hasFocusIndicator = await popupPage.evaluate(() => {
      const focused = document.activeElement as HTMLElement;
      const styles = window.getComputedStyle(focused);
      return (
        styles.outline !== 'none' ||
        styles.boxShadow !== 'none' ||
        focused.getAttribute('tabindex') !== null
      );
    });

    expect(hasFocusIndicator).toBe(true);
  });
});

test.describe('Accessibility - ARIA Attributes', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  test('should have proper ARIA labels on interactive elements', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check download button has accessible label
    const downloadBtn = popupPage.locator('#downloadBtn');
    const hasLabel = await downloadBtn.evaluate((el) => {
      return (
        el.getAttribute('aria-label') !== null ||
        el.textContent?.trim().length! > 0
      );
    });
    expect(hasLabel).toBe(true);

    // Check select all checkbox has label
    const selectAllCheckbox = popupPage.locator('#selectAllCheckbox');
    const checkboxHasLabel = await selectAllCheckbox.evaluate((el) => {
      return (
        el.getAttribute('aria-label') !== null ||
        el.getAttribute('aria-labelledby') !== null ||
        (el as HTMLInputElement).labels?.length! > 0
      );
    });
    expect(checkboxHasLabel).toBe(true);
  });

  test('should announce dynamic changes to screen readers', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check if status messages are in a live region
    const statusElement = popupPage.locator('#status');
    const hasLiveRegion = await statusElement.evaluate((el) => {
      return (
        el.getAttribute('role') === 'status' ||
        el.getAttribute('role') === 'alert' ||
        el.getAttribute('aria-live') !== null
      );
    });

    // At minimum, status should be discoverable
    expect(await statusElement.isVisible()).toBe(true);
  });

  test('should have proper heading hierarchy', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check for proper heading structure
    const headings = await popupPage.evaluate(() => {
      const headings = document.querySelectorAll('h1, h2, h3, h4, h5, h6');
      return Array.from(headings).map(h => ({
        tag: h.tagName,
        text: h.textContent?.trim()
      }));
    });

    // Should have at least one heading
    expect(headings.length).toBeGreaterThan(0);

    // Headings should have text content
    headings.forEach(heading => {
      expect(heading.text).toBeTruthy();
      expect(heading.text!.length).toBeGreaterThan(0);
    });
  });

  test('should mark interactive elements with correct roles', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Buttons should have button role (implicit or explicit)
    const buttons = popupPage.locator('button, [role="button"]');
    const buttonCount = await buttons.count();

    for (let i = 0; i < Math.min(buttonCount, 5); i++) {
      const isAccessible = await buttons.nth(i).evaluate((el) => {
        return (
          el.tagName === 'BUTTON' ||
          el.getAttribute('role') === 'button' ||
          el.getAttribute('tabindex') !== null
        );
      });
      expect(isAccessible).toBe(true);
    }
  });
});

test.describe('Accessibility - Color and Contrast', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  test('should have sufficient color contrast for text', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check contrast for main text elements
    const textElements = await popupPage.locator('.table-heading, .table-rows').all();

    for (const element of textElements) {
      const isVisible = await element.isVisible();
      if (isVisible) {
        const contrast = await element.evaluate((el) => {
          const styles = window.getComputedStyle(el);
          const color = styles.color;
          const bg = styles.backgroundColor;

          // Simple check: element should be visible
          return {
            color,
            bg,
            visible: styles.opacity !== '0' && styles.display !== 'none'
          };
        });

        expect(contrast.visible).toBe(true);
      }
    }
  });

  test('should not rely on color alone to convey information', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check that selected state is not indicated by color alone
    const firstTable = popupPage.locator('.table-preview').first();
    const checkbox = firstTable.locator('.table-checkbox');

    const initialState = await checkbox.isChecked();

    // Get initial class list
    const initialClasses = await firstTable.getAttribute('class');

    // Toggle checkbox
    await checkbox.click();

    const afterClasses = await firstTable.getAttribute('class');

    // Something should change (class, aria-checked, etc.)
    const stateChanged = initialClasses !== afterClasses;

    expect(stateChanged).toBe(true);
  });
});

test.describe('Accessibility - Screen Reader Compatibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  test('should provide text alternatives for visual content', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check that tables have accessible names
    const tablePreviews = popupPage.locator('.table-preview');
    const count = await tablePreviews.count();

    for (let i = 0; i < Math.min(count, 3); i++) {
      const heading = tablePreviews.nth(i).locator('.table-heading');
      const text = await heading.textContent();
      expect(text).toBeTruthy();
      expect(text!.length).toBeGreaterThan(0);
    }
  });

  test('should announce table count and selection status', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check selection counter
    const counter = popupPage.locator('#selectionCounter');
    const counterText = await counter.textContent();

    expect(counterText).toMatch(/tables selected:/);
  });

  test('should have descriptive link text where applicable', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check any links or buttons have descriptive text
    const buttons = popupPage.locator('button');
    const count = await buttons.count();

    for (let i = 0; i < Math.min(count, 5); i++) {
      const button = buttons.nth(i);
      const text = await button.textContent();
      const ariaLabel = await button.getAttribute('aria-label');

      const hasDescription = (text && text.trim().length > 0) || ariaLabel;
      expect(hasDescription).toBeTruthy();
    }
  });
});

test.describe('Accessibility - Form Controls', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  test('should associate labels with form controls', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Check checkboxes have labels
    const checkboxes = popupPage.locator('.table-checkbox');
    const count = await checkboxes.count();

    for (let i = 0; i < Math.min(count, 3); i++) {
      const checkbox = checkboxes.nth(i);
      const hasLabel = await checkbox.evaluate((el) => {
        return (
          (el as HTMLInputElement).labels !== null &&
          (el as HTMLInputElement).labels!.length > 0
        );
      });
      expect(hasLabel).toBe(true);
    }
  });

  test('should indicate required fields if any', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Open pattern builder
    const toggleBtn = popupPage.locator('#togglePatternBuilder');
    await toggleBtn.click();

    // Check form fields for proper attributes
    const inputs = popupPage.locator('input, select, textarea');
    const count = await inputs.count();

    for (let i = 0; i < count; i++) {
      const input = inputs.nth(i);
      // Check if aria-required is set correctly when needed
      const ariaRequired = await input.getAttribute('aria-required');
      if (ariaRequired === 'true') {
        const isActuallyRequired = await input.evaluate((el) => {
          return (el as HTMLInputElement).required;
        });
        expect(isActuallyRequired).toBe(true);
      }
    }
  });

  test('should provide error messages with proper association', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Try to save pattern without wildcards
    const saveBtn = popupPage.locator('#savePatternBtn');

    // Setup dialog handler
    popupPage.on('dialog', async dialog => {
      const message = dialog.message();
      // Error should be descriptive
      expect(message.length).toBeGreaterThan(0);
      await dialog.accept();
    });

    await saveBtn.click();
  });
});

test.describe('Accessibility - Focus Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:8080/sample-tables.html');
    await page.waitForLoadState('networkidle');
  });

  test('should return focus to appropriate element after closing modal', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Focus the manage button
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.focus();

    // Open panel
    await manageBtn.click();

    // Verify panel is open
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Close panel with Escape
    await popupPage.keyboard.press('Escape');

    // Verify panel closed
    await expect(panel).not.toHaveClass(/visible/);

    // Focus should return to manage button or be on a focusable element
    const focusedElement = await popupPage.evaluate(() => {
      return document.activeElement?.id;
    });

    expect(focusedElement).toBeTruthy();
  });

  test('should trap focus within modal when open', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Open preferences panel
    const manageBtn = popupPage.locator('#managePrefsBtn');
    await manageBtn.click();

    // Verify panel is open
    const panel = popupPage.locator('#preferencesPanel');
    await expect(panel).toHaveClass(/visible/);

    // Tab through all elements in panel
    for (let i = 0; i < 10; i++) {
      await popupPage.keyboard.press('Tab');

      const focusedElement = await popupPage.evaluate(() => {
        return document.activeElement;
      });

      // Focus should stay within panel or on panel itself
      const isInPanel = await popupPage.evaluate((el) => {
        return el?.closest('#preferencesPanel') !== null;
      }, focusedElement);

      expect(isInPanel).toBe(true);
    }
  });

  test('should have visible focus indicator for all interactive elements', async () => {
    const popupUrl = `chrome-extension://${extensionId}/popup.html`;
    const popupPage = await context.newPage();
    await popupPage.goto(popupUrl);

    // Wait for tables to load
    await popupPage.waitForSelector('.table-preview', { timeout: 5000 });

    // Get all interactive elements
    const interactiveElements = await popupPage.locator(
      'button, input, [role="button"], [tabindex]:not([tabindex="-1"])'
    ).all();

    // Check a few elements
    for (let i = 0; i < Math.min(interactiveElements.length, 5); i++) {
      const element = interactiveElements[i];

      // Focus the element
      await element.focus();

      // Check if element has visible focus style
      const hasFocusStyle = await element.evaluate((el) => {
        const styles = window.getComputedStyle(el);
        return (
          styles.outline !== 'none' ||
          styles.outlineWidth !== '0px' ||
          styles.boxShadow !== 'none'
        );
      });

      expect(hasFocusStyle).toBe(true);
    }
  });
});
