/**
 * Vitest global type declarations
 */

declare global {
  const global: {
    clearTimeout: typeof clearTimeout;
    spyOn: typeof vi.spyOn;
  };
}

export {};
