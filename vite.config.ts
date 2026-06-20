import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ['pokersolver'],
  },
  // @ts-ignore - vitest extends vite config but types aren't merged in this vite version
  test: {
    globals: true,
    environment: 'node',
  },
})
