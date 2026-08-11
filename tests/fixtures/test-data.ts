/**
 * Test data fixtures for E2E and integration tests.
 */

export interface TableData {
  id: number;
  heading: string;
  data: string[][];
}

export interface PatternPreference {
  id: string;
  pattern: string;
  domain: string;
  createdAt: number;
  tables: number[];
}

/**
 * Sample tables extracted from the test page
 */
export const sampleTables: TableData[] = [
  {
    id: '0',
    heading: 'User Data',
    data: [
      ['ID', 'Name', 'Email', 'Role'],
      ['1', 'Alice Johnson', 'alice@example.com', 'Admin'],
      ['2', 'Bob Smith', 'bob@example.com', 'User'],
      ['3', 'Charlie Brown', 'charlie@example.com', 'User']
    ]
  },
  {
    id: '1',
    heading: 'Product Catalog',
    data: [
      ['Product ID', 'Product Name', 'Price', 'Stock', 'Category'],
      ['P001', 'Laptop', '$999.99', '45', 'Electronics'],
      ['P002', 'Desk Chair', '$199.99', '120', 'Furniture'],
      ['P003', 'Coffee Maker', '$79.99', '0', 'Appliances']
    ]
  },
  {
    id: '2',
    heading: 'Nested Section - Sales Data',
    data: [
      ['Quarter', 'Revenue', 'Growth'],
      ['Q1 2024', '$1,250,000', '+12%'],
      ['Q2 2024', '$1,450,000', '+16%']
    ]
  },
  {
    id: '3',
    heading: 'Table with Special Characters',
    data: [
      ['Symbol', 'Description', 'Example'],
      ['<tag>', 'HTML tag', '<div>content</div>'],
      ['"quote"', 'Double quotes', 'She said "hello"'],
      ["'apos'", 'Single quote', 'It\'s great'],
      ['&', 'Ampersand', 'A&B']
    ]
  },
  {
    id: '4',
    heading: 'Mixed Header Table',
    data: [
      ['Category', 'Item', 'Value'],
      ['Fruits', 'Apple', '$1.50'],
      ['Fruits', 'Banana', '$0.75'],
      ['Vegetables', 'Carrot', '$0.50'],
      ['Vegetables', 'Broccoli', '$1.25']
    ]
  }
];

/**
 * Expected markdown output for sample tables
 */
export const expectedMarkdown = `## User Data

| ID | Name | Email | Role |
| --- | --- | --- | --- |
| 1 | Alice Johnson | alice@example.com | Admin |
| 2 | Bob Smith | bob@example.com | User |
| 3 | Charlie Brown | charlie@example.com | User |

## Product Catalog

| Product ID | Product Name | Price | Stock | Category |
| --- | --- | --- | --- | --- |
| P001 | Laptop | $999.99 | 45 | Electronics |
| P002 | Desk Chair | $199.99 | 120 | Furniture |
| P003 | Coffee Maker | $79.99 | 0 | Appliances |
`;

/**
 * Test URLs for pattern matching
 */
export const testUrls = {
  valid: [
    'https://example.com',
    'https://example.com/path/to/page',
    'https://api.example.com/v1/users',
    'https://sub.subdomain.example.com?query=param',
    'http://localhost:8080',
    'https://192.168.1.1:3000'
  ],
  invalid: [
    'chrome://settings',
    'chrome://extensions',
    'chrome-extension://abcdef/popup.html',
    'edge://settings',
    'about:blank',
    'about:preferences'
  ],
  patterns: {
    exact: 'https://example.com/path',
    withWildcard: 'https://example.com/*',
    multiWildcard: 'https://*.example.com/*',
    subdomainWildcard: 'https://*.github.com/*',
    pathWildcard: 'https://example.com/*/details'
  }
};

/**
 * Sample pattern preferences
 */
export const samplePatternPreferences: PatternPreference[] = [
  {
    id: 'pattern_1',
    pattern: 'https://example.com/*',
    domain: 'example.com',
    createdAt: Date.now() - 100000,
    tables: [0, 1, 2]
  },
  {
    id: 'pattern_2',
    pattern: 'https://*.github.com/*',
    domain: 'github.com',
    createdAt: Date.now() - 50000,
    tables: [3, 4]
  },
  {
    id: 'pattern_3',
    pattern: 'https://stackoverflow.com/questions/*',
    domain: 'stackoverflow.com',
    createdAt: Date.now(),
    tables: [5]
  }
];

/**
 * Domain preferences test data
 */
export const sampleDomainPreferences = {
  'example.com': [0, 1, 2],
  'github.com': [3, 4],
  'stackoverflow.com': [5]
};

/**
 * Merged preferences (domain + pattern)
 */
export const sampleMergedPreferences = {
  domain: 'example.com',
  domainPrefs: new Set([0, 1, 2]),
  patternPrefs: new Set([2, 3, 4]),
  merged: new Set([0, 1, 2, 3, 4])
};

/**
 * Mock tab data for testing
 */
export const mockTabs = {
  active: {
    id: '1',
    url: 'https://example.com/page',
    title: 'Example Page',
    active: true,
    currentWindow: true,
    index: 0,
    windowId: 1,
    highlighted: false,
    pinned: false,
    status: 'complete' as const
  },
  invalid: {
    id: '2',
    url: 'chrome://settings',
    title: 'Settings',
    active: true,
    currentWindow: true,
    index: 0,
    windowId: 1,
    highlighted: false,
    pinned: false,
    status: 'complete' as const
  }
};

/**
 * Chrome storage mock data
 */
export const mockStorageData = {
  domainPrefs: {
    'prefs_example.com': [0, 1, 2],
    'prefsEnabled_example.com': true
  },
  patternPrefs: {
    'patternPrefs': samplePatternPreferences
  },
  empty: {}
};

/**
 * Expected error messages
 */
export const expectedErrors = {
  noTables: 'No tables found on this page.',
  invalidUrl: 'Cannot extract tables from browser pages',
  contentScriptNotReady: 'Content script not available',
  sendMessageTimeout: 'sendMessage timeout',
  couldNotConnect: 'Could not establish connection'
};

/**
 * File name sanitization test cases
 */
export const filenameTestCases = [
  { input: 'Simple Page', expected: 'Simple-Page' },
  { input: 'Page<>With:Special"Chars', expected: 'Page-With-Special-Chars' },
  { input: 'Page/With\\Slashes', expected: 'Page-With-Slashes' },
  { input: 'Page|With?Pipes*And*Asterisks', expected: 'Page-With-Pipes-And-Asterisks' },
  { input: 'Multiple   Spaces', expected: 'Multiple-Spaces' },
  { input: 'a'.repeat(300), expectedLength: 200 }
];

/**
 * URL parsing test cases
 */
export const urlParsingTestCases = [
  { url: 'https://example.com', domain: 'example.com' },
  { url: 'https://api.example.com', domain: 'api.example.com' },
  { url: 'https://sub.subdomain.example.com', domain: 'sub.subdomain.example.com' },
  { url: 'https://example.com:8080', domain: 'example.com' },
  { url: 'https://example.com/path/to/page', domain: 'example.com' },
  { url: 'https://example.com?query=param', domain: 'example.com' },
  { url: 'http://localhost:3000', domain: 'localhost' },
  { url: 'http://192.168.1.1', domain: '192.168.1.1' },
  { url: 'not-a-url', domain: '' },
  { url: '', domain: '' }
];

/**
 * Pattern matching test cases
 */
export const patternMatchingTestCases = [
  { url: 'https://example.com/path', pattern: 'https://example.com/path', expected: true },
  { url: 'https://example.com/path', pattern: 'https://example.com/*', expected: true },
  { url: 'https://api.example.com/path', pattern: 'https://*.example.com/*', expected: true },
  { url: 'https://example.com/path/to/page', pattern: 'https://example.com/*', expected: false },
  { url: 'https://other.com/path', pattern: 'https://example.com/*', expected: false },
  { url: 'https://example.com/path+more', pattern: 'https://example.com/*', expected: true },
  { url: 'https://example.com/path?query=1', pattern: 'https://example.com/path?query=1', expected: true }
];

/**
 * HTML content for various table structures
 */
export const tableHtmlFixtures = {
  simple: `<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`,
  withHeading: `<h2>My Table</h2><table><tr><td>Data</td></tr></table>`,
  multipleTables: `
    <h2>First</h2>
    <table><tr><td>A</td></tr></table>
    <h2>Second</h2>
    <table><tr><td>B</td></tr></table>
  `,
  withEmptyRows: `
    <table>
      <tr><td>Row1</td></tr>
      <tr></tr>
      <tr><td>Row2</td></tr>
    </table>
  `,
  withWhitespace: `
    <table>
      <tr>
        <td>  Cell 1  </td>
        <td>  Cell 2  </td>
      </tr>
    </table>
  `,
  withSpecialChars: `
    <table>
      <tr>
        <td><tag></td>
        <td>"quote"</td>
        <td>&amp;</td>
      </tr>
    </table>
  `,
  nestedStructure: `
    <section>
      <h1>Main Section</h1>
      <div>
        <article>
          <table><tr><td>Nested</td></tr></table>
        </article>
      </div>
    </section>
  `
};

/**
 * Extract table data test cases
 */
export const extractTableTestCases = [
  {
    name: 'simple table',
    html: '<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>',
    expected: [['A', 'B'], ['C', 'D']]
  },
  {
    name: 'table with headers',
    html: '<table><tr><th>Name</th><th>Age</th></tr><tr><td>John</td><td>30</td></tr></table>',
    expected: [['Name', 'Age'], ['John', '30']]
  },
  {
    name: 'table with whitespace',
    html: '<table><tr><td>  A  </td><td>  B  </td></tr></table>',
    expected: [['A', 'B']]
  },
  {
    name: 'table with empty cells',
    html: '<table><tr><td>A</td><td></td><td>C</td></tr></table>',
    expected: [['A', '', 'C']]
  }
];

/**
 * Find closest heading test cases
 */
export const findHeadingTestCases = [
  {
    name: 'heading before table',
    html: '<h1>Heading</h1><table><tr><td>Data</td></tr></table>',
    expectedHeading: 'Heading'
  },
  {
    name: 'parent heading contains table',
    html: '<section><h2>Section</h2><table><tr><td>Data</td></tr></table></section>',
    expectedHeading: 'Section'
  },
  {
    name: 'no heading',
    html: '<table><tr><td>Data</td></tr></table>',
    expectedHeading: null
  },
  {
    name: 'heading after table',
    html: '<table><tr><td>Data</td></tr></table><h1>After</h1>',
    expectedHeading: null
  },
  {
    name: 'nested structure',
    html: '<h1>Main</h1><div><h2>Sub</h2><div><table><tr><td>Data</td></tr></table></div></div>',
    expectedHeading: 'Sub'
  }
];

/**
 * Performance test data
 */
export const performanceTestData = {
  small: {
    rows: 10,
    cols: 5,
    description: 'Small table for baseline performance'
  },
  medium: {
    rows: 100,
    cols: 10,
    description: 'Medium table for typical use case'
  },
  large: {
    rows: 1000,
    cols: 20,
    description: 'Large table for stress testing'
  },
  veryLarge: {
    rows: 10000,
    cols: 50,
    description: 'Very large table for extreme performance testing'
  }
};

/**
 * Generate a table with specified dimensions for performance testing
 */
export function generatePerformanceTable(rows: number, cols: number, id = 0): TableData {
  const data: string[][] = [];
  for (let i = 0; i < rows; i++) {
    const row: string[] = [];
    for (let j = 0; j < cols; j++) {
      if (i === 0) {
        row.push(`Header ${j + 1}`);
      } else {
        row.push(`R${i}C${j + 1}`);
      }
    }
    data.push(row);
  }
  return {
    id,
    heading: `Generated Table ${rows}x${cols}`,
    data
  };
}

/**
 * Accessibility test data
 */
export const accessibilityTestData = {
  keyboardNavigableElements: [
    '#downloadBtn',
    '#selectAllCheckbox',
    '#managePrefsBtn',
    '#togglePatternBuilder',
    '#saveDomainBtn',
    '#savePatternBtn',
    '#resetPatternBtn',
    '#closePrefsBtn',
    '.table-checkbox',
    '.table-preview',
    '.clear-pref-btn',
    '#clearAllPrefsBtn'
  ],
  focusableElements: [
    'button',
    'input[type="checkbox"]',
    '[tabindex]:not([tabindex="-1"])',
    'a[href]',
    'select',
    'textarea'
  ],
  ariaLabels: {
    downloadBtn: 'Download selected tables as Markdown',
    selectAllCheckbox: 'Select or deselect all tables',
    managePrefsBtn: 'Manage preferences',
    togglePatternBuilder: 'Toggle pattern builder'
  },
  roles: {
    button: 'button',
    checkbox: 'checkbox',
    panel: 'panel',
    dialog: 'dialog'
  },
  keyboardShortcuts: [
    { key: 'Enter', action: 'Activate focused element' },
    { key: 'Escape', action: 'Close modal/panel' },
    { key: 'Space', action: 'Toggle checkbox' },
    { key: 'Tab', action: 'Move focus to next element' },
    { key: 'Shift+Tab', action: 'Move focus to previous element' },
    { key: 'ArrowDown', action: 'Move to next item' },
    { key: 'ArrowUp', action: 'Move to previous item' }
  ]
};

/**
 * Visual regression test data
 */
export const visualRegressionTestData = {
  themes: [
    { name: 'light', class: '' },
    { name: 'dark', class: 'dark' },
    { name: 'high-contrast', class: 'high-contrast' }
  ],
  viewportSizes: [
    { width: 320, height: 480, name: 'mobile-small' },
    { width: 375, height: 667, name: 'mobile-regular' },
    { width: 768, height: 1024, name: 'tablet' },
    { width: 1024, height: 768, name: 'desktop-small' },
    { width: 1920, height: 1080, name: 'desktop-large' }
  ],
  uiStates: [
    { name: 'initial-tables-loaded', selector: '.table-preview.visible' },
    { name: 'preferences-panel-open', selector: '#preferencesPanel.visible' },
    { name: 'pattern-builder-expanded', selector: '#patternBuilderContent.visible' },
    { name: 'all-tables-selected', selector: '#selectAllCheckbox:checked' },
    { name: 'some-tables-deselected', selector: '.table-checkbox:not(:checked)' },
    { name: 'no-tables-found', selector: '.status.warning' }
  ]
};

/**
 * Error handling test data
 */
export const errorHandlingTestData = {
  chromeErrors: [
    { message: 'Receiving end does not exist', type: 'connection' },
    { message: 'Could not establish connection', type: 'connection' },
    { message: 'The message port closed', type: 'port-closed' },
    { message: 'Extension context invalidated', type: 'context' }
  ],
  networkErrors: [
    { message: 'Failed to fetch', type: 'network' },
    { message: 'Network request failed', type: 'network' },
    { message: 'Request timeout', type: 'timeout' }
  ],
  storageErrors: [
    { message: 'QUOTA_EXCEEDED_ERR', type: 'quota' },
    { message: 'Storage access denied', type: 'permission' }
  ]
};

/**
 * Localization test data
 */
export const localizationTestData = {
  locales: [
    'en-US',
    'en-GB',
    'es-ES',
    'fr-FR',
    'de-DE',
    'ja-JP',
    'zh-CN',
    'ar-SA',
    'he-IL'
  ],
  rtlLocales: ['ar-SA', 'he-IL'],
  numberFormats: {
    'en-US': { decimal: '.', thousands: ',' },
    'de-DE': { decimal: ',', thousands: '.' },
    'fr-FR': { decimal: ',', thousands: ' ' }
  }
};

/**
 * Boundary value test data
 */
export const boundaryTestData = {
  tableCounts: {
    zero: 0,
    one: 1,
    many: 50,
    maximum: 100
  },
  stringLengths: {
    empty: '',
    single: 'a',
    short: 'abc',
    long: 'a'.repeat(100),
    veryLong: 'a'.repeat(1000),
    maxFilename: 'a'.repeat(250)
  },
  tableDimensions: [
    { rows: 1, cols: 1, name: 'minimum' },
    { rows: 1, cols: 100, name: 'single-row-many-cols' },
    { rows: 100, cols: 1, name: 'many-rows-single-col' },
    { rows: 1000, cols: 100, name: 'large' }
  ],
  numericValues: {
    zero: 0,
    negative: -1,
    minPositive: 1,
    large: 999999
  }
};

/**
 * Integration test scenarios
 */
export const integrationTestScenarios = {
  completeWorkflow: {
    name: 'Complete extraction workflow',
    steps: [
      'Navigate to page with tables',
      'Wait for content script to be ready',
      'Extract tables from page',
      'Display table previews',
      'User selects tables',
      'User downloads markdown',
      'Verify markdown content'
    ]
  },
  errorRecovery: {
    name: 'Error recovery workflow',
    steps: [
      'Navigate to page with tables',
      'Content script injection fails',
      'Retry injection',
      'Successfully extract tables',
      'Continue with normal workflow'
    ]
  },
  preferencePersistence: {
    name: 'Preference persistence across sessions',
    steps: [
      'Save domain preferences',
      'Close and reopen popup',
      'Verify preferences loaded',
      'Extract with saved preferences',
      'Verify correct table selection'
    ]
  }
};

/**
 * Export all test data
 */
export const testData = {
  sampleTables,
  expectedMarkdown,
  testUrls,
  samplePatternPreferences,
  sampleDomainPreferences,
  sampleMergedPreferences,
  mockTabs,
  mockStorageData,
  expectedErrors,
  filenameTestCases,
  urlParsingTestCases,
  patternMatchingTestCases,
  tableHtmlFixtures,
  extractTableTestCases,
  findHeadingTestCases,
  performanceTestData,
  accessibilityTestData,
  visualRegressionTestData,
  errorHandlingTestData,
  localizationTestData,
  boundaryTestData,
  integrationTestScenarios
};