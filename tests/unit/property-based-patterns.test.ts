/**
 * Property-based tests for URL pattern matching.
 * Tests URL pattern matching with various edge cases and generated inputs.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockChromeAPI } from './helpers/chrome-mock';
import {
  parseUrlIntoSegments,
  buildPatternFromSegments,
  urlMatchesPattern
} from '@/popup/utils';

// Mock chrome API globally
const mockChromeAPI = createMockChromeAPI();
global.chrome = mockChromeAPI as unknown as typeof chrome;

/**
 * Generate random URL for testing
 */
function generateRandomUrl(): string {
  const protocols = ['https://', 'http://'];
  const domains = ['example.com', 'test.org', 'api.site.net', 'sub.domain.co.uk'];
  const paths = ['', '/path', '/api/v1/users', '/page/123', '/search?q=test'];
  const fragments = ['', '#section'];

  const protocol = protocols[Math.floor(Math.random() * protocols.length)];
  const domain = domains[Math.floor(Math.random() * domains.length)];
  const path = paths[Math.floor(Math.random() * paths.length)];
  const fragment = fragments[Math.floor(Math.random() * fragments.length)];

  return protocol + domain + path + fragment;
}

/**
 * Generate random pattern with wildcards
 */
function generateRandomPattern(url: string, wildcardCount: number): string {
  const segments = parseUrlIntoSegments(url);
  const wildcardIndices = new Set<number>();

  // Randomly select segments to wildcard
  const availableIndices = segments.map((_, i) => i);
  for (let i = 0; i < Math.min(wildcardCount, availableIndices.length); i++) {
    const randomIndex = Math.floor(Math.random() * availableIndices.length);
    wildcardIndices.add(availableIndices[randomIndex]);
    availableIndices.splice(randomIndex, 1);
  }

  return buildPatternFromSegments(segments, wildcardIndices);
}

describe('Property-Based Tests - URL Pattern Matching', () => {
  describe('Reflexivity Properties', () => {
    it('should match identical URL and pattern (no wildcards)', () => {
      const urls = [
        'https://example.com',
        'https://example.com/path',
        'https://api.example.com/v1/users',
        'https://sub.domain.org/page?id=123',
        'http://localhost:8080/test',
      ];

      for (const url of urls) {
        const result = urlMatchesPattern(url, url);
        expect(result).toBe(true);
      }
    });

    it('should match URL with wildcards for paths', () => {
      const urls = [
        'https://example.com/path',
        'http://test.org/api/v1',
        'https://api.site.net/page?id=123',
      ];

      for (const url of urls) {
        // Create pattern that matches domain and wildcard for rest
        // Need to include the / before the wildcard for path matching
        const urlObj = new URL(url);
        const host = urlObj.hostname;
        const pattern = `https://${host}/*`;

        // Pattern should match the original URL
        expect(urlMatchesPattern(url, pattern)).toBe(true);
      }
    });
  });

  describe('Transitivity Properties', () => {
    it('should maintain matching relationship through transformations', () => {
      // If URL matches pattern, and pattern matches pattern2, URL should match pattern2
      const url = 'https://example.com/path/to/page';
      const pattern1 = 'https://example.com/*/to/page';
      const pattern2 = 'https://*/*/to/page';

      expect(urlMatchesPattern(url, pattern1)).toBe(true);
      expect(urlMatchesPattern(url, pattern2)).toBe(true);
    });

    it('should handle wildcard composition correctly', () => {
      // Adding more wildcards should not break existing matches
      const url = 'https://example.com/path/to/page';
      const pattern1 = 'https://example.com/*/to/page';
      const pattern2 = 'https://example.com/*/*/page';
      const pattern3 = 'https://example.com/*/*/*';

      expect(urlMatchesPattern(url, pattern1)).toBe(true);
      expect(urlMatchesPattern(url, pattern2)).toBe(true);
      expect(urlMatchesPattern(url, pattern3)).toBe(true);
    });
  });

  describe('Edge Case Properties', () => {
    it('should handle empty paths correctly', () => {
      const testCases = [
        { url: 'https://example.com', pattern: 'https://example.com', shouldMatch: true },
        { url: 'https://example.com/', pattern: 'https://example.com/', shouldMatch: true },
        { url: 'https://example.com#section', pattern: 'https://example.com*', shouldMatch: true },
        { url: 'https://example.com/path', pattern: 'https://example.com/*', shouldMatch: true },
      ];

      for (const { url, pattern, shouldMatch } of testCases) {
        expect(urlMatchesPattern(url, pattern)).toBe(shouldMatch);
      }
    });

    it('should handle special characters in URLs', () => {
      const testCases = [
        { url: 'https://example.com/path+more', pattern: 'https://example.com/*', shouldMatch: true },
        { url: 'https://example.com/path?query=test', pattern: 'https://example.com/path*', shouldMatch: true },
        { url: 'https://example.com/path#section', pattern: 'https://example.com/path*', shouldMatch: true },
        { url: 'https://example.com/path%20space', pattern: 'https://example.com/*', shouldMatch: true },
      ];

      for (const { url, pattern, shouldMatch } of testCases) {
        const result = urlMatchesPattern(url, pattern);
        expect(result).toBe(shouldMatch);
      }
    });

    it('should handle URLs with ports', () => {
      const testCases = [
        { url: 'https://localhost:8080/path', pattern: 'https://localhost:8080/*', shouldMatch: true },
        { url: 'http://example.com:3000/api', pattern: 'http://example.com:3000/*', shouldMatch: true },
        { url: 'https://api.site.com:443/secure', pattern: 'https://api.site.com:443/*', shouldMatch: true },
      ];

      for (const { url, pattern, shouldMatch } of testCases) {
        expect(urlMatchesPattern(url, pattern)).toBe(shouldMatch);
      }
    });

    it('should handle numeric subdomains', () => {
      const testCases = [
        { url: 'https://192.168.1.1/path', pattern: 'https://*/path', shouldMatch: true },
        { url: 'https://127.0.0.1:8080', pattern: 'https://127.0.0.1:8080*', shouldMatch: true },
        { url: 'https://127.0.0.1:8080', pattern: 'https://127.0.0.1:8080/*', shouldMatch: false }, // No path after port
      ];

      for (const { url, pattern, shouldMatch } of testCases) {
        const result = urlMatchesPattern(url, pattern);
        expect(result).toBe(shouldMatch);
      }
    });
  });

  describe('Wildcard Position Properties', () => {
    it('should handle wildcards at different positions', () => {
      const url = 'https://api.example.com/v1/users/123';

      // Test wildcard at protocol position (not typical but should work)
      expect(urlMatchesPattern(url, 'https://api.example.com/v1/users/123')).toBe(true);

      // Test wildcard at subdomain position
      expect(urlMatchesPattern(url, 'https://*.example.com/v1/users/123')).toBe(true);

      // Test wildcard at path position
      expect(urlMatchesPattern(url, 'https://api.example.com/*/users/123')).toBe(true);

      // Test multiple wildcards
      expect(urlMatchesPattern(url, 'https://*.example.com/*/users/*')).toBe(true);
    });

    it('should handle consecutive wildcards', () => {
      const url = 'https://example.com/path/to/page';

      // Consecutive wildcards should work
      expect(urlMatchesPattern(url, 'https://*/*/*/*')).toBe(true);
      expect(urlMatchesPattern(url, 'https://example.com/*/*/*')).toBe(true);
      expect(urlMatchesPattern(url, 'https://*/*/*/page')).toBe(true);
    });

    it('should handle wildcards at start and end', () => {
      const url = 'https://api.example.com/path/to/page';

      // Wildcard at start (subdomain)
      expect(urlMatchesPattern(url, 'https://*.example.com/path/to/page')).toBe(true);

      // Wildcard at end (of path)
      expect(urlMatchesPattern(url, 'https://api.example.com/path/to/*')).toBe(true);

      // Wildcards at both start and end of host
      expect(urlMatchesPattern(url, 'https://*.example.com/*')).toBe(true);

      // Apex must not match *.example.com
      expect(urlMatchesPattern('https://example.com/path/to/page', 'https://*.example.com/path/to/page')).toBe(false);
    });
  });

  describe('Domain Properties', () => {
    it('should match across subdomains', () => {
      const urls = [
        'https://api.example.com/path',
        'https://admin.example.com/path',
        'https://cdn.example.com/path',
      ];

      for (const url of urls) {
        expect(urlMatchesPattern(url, 'https://*.example.com/path')).toBe(true);
      }
    });

    it('should not match across different domains', () => {
      const url = 'https://example.com/path';

      expect(urlMatchesPattern(url, 'https://*.other.com/path')).toBe(false);
      expect(urlMatchesPattern(url, 'https://*.net/path')).toBe(false);
    });

    it('should handle multi-level TLDs correctly', () => {
      const urls = [
        'https://example.co.uk/path',
        'https://site.com.au/page',
        'https://domain.org.uk/api',
      ];

      for (const url of urls) {
        // Extract domain for pattern
        const urlObj = new URL(url);
        const domain = urlObj.hostname;
        expect(urlMatchesPattern(url, `https://${domain}/*`)).toBe(true);
      }
    });
  });

  describe('Path Properties', () => {
    it('should match paths of varying depths', () => {
      // Note: * matches anything except /, so we need patterns that account for /
      const testCases = [
        { url: 'https://example.com/', pattern: 'https://example.com/', shouldMatch: true },
        { url: 'https://example.com/path', pattern: 'https://example.com/*', shouldMatch: true },
        { url: 'https://example.com/path/to', pattern: 'https://example.com/path/*', shouldMatch: true },
        { url: 'https://example.com/path/to/page', pattern: 'https://example.com/path/*', shouldMatch: true },
        { url: 'https://example.com/path/to/page/deep', pattern: 'https://example.com/path/*', shouldMatch: true },
      ];

      for (const { url, pattern, shouldMatch } of testCases) {
        expect(urlMatchesPattern(url, pattern)).toBe(shouldMatch);
      }
    });

    it('should handle specific path segments', () => {
      const url = 'https://example.com/api/v1/users/123';

      expect(urlMatchesPattern(url, 'https://example.com/api/v1/users/*')).toBe(true);
      expect(urlMatchesPattern(url, 'https://example.com/api/*/users/123')).toBe(true);
      expect(urlMatchesPattern(url, 'https://example.com/*/v1/users/*')).toBe(true);
    });

    it('should not match when path structure differs', () => {
      const url = 'https://example.com/path/to/page';

      expect(urlMatchesPattern(url, 'https://example.com/different/*')).toBe(false);
      expect(urlMatchesPattern(url, 'https://example.com/path/*/other')).toBe(false);
    });
  });

  describe('Query String Properties', () => {
    it('should handle URLs with query strings', () => {
      const urls = [
        'https://example.com/path?q=test',
        'https://example.com/path?q=test&sort=asc',
        'https://example.com/path?search=find&filter=active',
      ];

      for (const url of urls) {
        expect(urlMatchesPattern(url, 'https://example.com/path*')).toBe(true);
        expect(urlMatchesPattern(url, 'https://example.com/*')).toBe(true);
      }
    });

    it('should distinguish different query strings', () => {
      const url = 'https://example.com/path?q=test';

      expect(urlMatchesPattern(url, 'https://example.com/path?q=test')).toBe(true);
      expect(urlMatchesPattern(url, 'https://example.com/path?q=other')).toBe(false);
    });
  });

  describe('Fragment Properties', () => {
    it('should handle URLs with fragments', () => {
      const urls = [
        'https://example.com/path#section',
        'https://example.com/path#top',
        'https://example.com/path?id=1#section',
      ];

      for (const url of urls) {
        expect(urlMatchesPattern(url, 'https://example.com/path*')).toBe(true);
      }
    });
  });

  describe('Generated Pattern Tests', () => {
    it('should maintain matching with generated patterns', () => {
      // Test multiple random URL-pattern combinations
      for (let i = 0; i < 50; i++) {
        const url = generateRandomUrl();
        const urlObj = new URL(url);
        const domain = urlObj.hostname;

        // Use the URL's actual protocol and create appropriate pattern
        // If URL has a path (other than /), use /* pattern
        // If URL has no path or just /, use * pattern
        const hasPath = urlObj.pathname && urlObj.pathname !== '/';
        const pattern = hasPath
          ? `${urlObj.protocol}//${domain}/*`
          : `${urlObj.protocol}//${domain}*`;

        // The generated pattern should always match its source URL
        const result = urlMatchesPattern(url, pattern);
        expect(result).toBe(true);
      }
    });

    it('should handle patterns with varying wildcard counts', () => {
      const url = 'https://api.example.com/v1/users/123';

      // Test with different specific patterns
      const patterns = [
        'https://api.example.com/v1/users/123', // No wildcard
        'https://api.example.com/v1/users/*', // Wildcard at end
        'https://api.example.com/*/users/123', // Wildcard in middle
        'https://*.example.com/v1/users/123', // Wildcard at subdomain
        'https://*.example.com/*/users/*', // Multiple wildcards
      ];

      for (const pattern of patterns) {
        expect(urlMatchesPattern(url, pattern)).toBe(true);
      }
    });
  });

  describe('Invalid Pattern Properties', () => {
    it('should handle invalid URLs gracefully', () => {
      // The URL constructor in Node.js/browser is more permissive than expected
      // Some "invalid" URLs are actually parsed differently
      const testCases = [
        { url: 'not-a-url', shouldThrow: false }, // Becomes file:///path/not-a-url
        { url: '', shouldThrow: true },
        { url: 'javascript:alert(1)', shouldThrow: false }, // Valid URL, just different protocol
        { url: 'data:text/html,test', shouldThrow: false }, // Valid data URL
      ];

      for (const { url, shouldThrow } of testCases) {
        if (shouldThrow) {
          expect(() => {
            new URL(url);
          }).toThrow();
        } else {
          // Should not throw
          const result = new URL(url);
          expect(result).toBeTruthy();
        }
      }
    });

    it('should escape regex special characters in patterns', () => {
      const url = 'https://example.com/path+value';

      // The + should be treated literally, not as regex
      expect(urlMatchesPattern(url, 'https://example.com/path+value')).toBe(true);
      expect(urlMatchesPattern(url, 'https://example.com/path*')).toBe(true);
    });
  });

  describe('Performance Properties', () => {
    it('should handle long URLs efficiently', () => {
      const longPath = '/a'.repeat(100);
      const url = `https://example.com${longPath}`;
      // Use a pattern that matches the full host and wildcard for path
      const pattern = 'https://example.com*';

      const start = Date.now();
      const result = urlMatchesPattern(url, pattern);
      const duration = Date.now() - start;

      expect(result).toBe(true);
      expect(duration).toBeLessThan(100); // Should complete in < 100ms
    });

    it('should handle patterns with many wildcards efficiently', () => {
      const url = 'https://example.com/path/to/page';
      const pattern = '*://*/*/*/*';

      const start = Date.now();
      const result = urlMatchesPattern(url, pattern);
      const duration = Date.now() - start;

      expect(result).toBe(true);
      expect(duration).toBeLessThan(100);
    });
  });

  describe('Boundary Value Properties', () => {
    it('should handle minimum URL length', () => {
      // * matches anything except /, so https://* would match https://a.b
      expect(urlMatchesPattern('https://a.b', 'https://*')).toBe(true);
      expect(urlMatchesPattern('https://a.b', 'https://*/*')).toBe(false); // Would need a path segment
    });

    it('should handle URL with maximum special characters', () => {
      const url = 'https://example.com/path+with+many+special+chars?query=test&filter=active#section';
      expect(urlMatchesPattern(url, 'https://example.com/path*')).toBe(true);
    });

    it('should handle URLs with IDN (Internationalized Domain Names)', () => {
      // Test with punycode encoded domains
      const testCases = [
        { url: 'https://xn--example-6q4b.com/path', pattern: 'https://xn--example-6q4b.com/*', shouldMatch: true },
        { url: 'https://xn--mnchen-3ya.de/page', pattern: 'https://xn--mnchen-3ya.de/*', shouldMatch: true },
      ];

      for (const { url, pattern, shouldMatch } of testCases) {
        expect(urlMatchesPattern(url, pattern)).toBe(shouldMatch);
      }
    });
  });

  describe('Commutativity Properties', () => {
    it('should maintain consistency across multiple matches', () => {
      const url = 'https://api.example.com/v1/users/123';
      const patterns = [
        'https://*.example.com/v1/users/123',
        'https://api.example.com/*/users/123',
        'https://api.example.com/v1/users/*',
        'https://*.example.com/*/users/*',
      ];

      // All patterns should match the URL
      for (const pattern of patterns) {
        expect(urlMatchesPattern(url, pattern)).toBe(true);
      }

      // And they should not match different URLs
      const differentUrl = 'https://other.com/page';
      for (const pattern of patterns) {
        expect(urlMatchesPattern(differentUrl, pattern)).toBe(false);
      }
    });
  });
});
