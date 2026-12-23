import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Site callahanx.github.io/grid altında yayınlanır. Kendi alan adına geçince '/' yapılır.
  base: process.env.BASE_PATH ?? '/grid/',
  plugins: [react()],
  server: { port: 5173 },
  test: { include: ['test/**/*.test.ts'], testTimeout: 15000 },
});
