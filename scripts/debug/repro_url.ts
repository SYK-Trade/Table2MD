
import { urlMatchesPattern } from './src/popup/utils';

const url = 'https://a.b';
const pattern = 'https://*/*';

console.log(`URL: ${url}`);
console.log(`Pattern: ${pattern}`);
console.log(`Result: ${urlMatchesPattern(url, pattern)}`);

// Let's also check other cases
console.log(`https://a.b/ against https://*/*: ${urlMatchesPattern('https://a.b/', 'https://*/*')}`);
console.log(`https://a.b/path against https://*/*: ${urlMatchesPattern('https://a.b/path', 'https://*/*')}`);
console.log(`https://example.com against https://example.com/*: ${urlMatchesPattern('https://example.com', 'https://example.com/*')}`);
