import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Component tests use synthetic accounts; live service contracts are checked separately.
  test: { environment: 'jsdom', env: { VITE_USE_MOCKS: 'true' }, restoreMocks: true, clearMocks: true },
});
