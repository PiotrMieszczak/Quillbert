/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The release's version, written into package.json by release-please (#330).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Same origin as production, where nginx proxies /api to the backend.
  // API_URL overrides the target when :8000 is taken (Openship's control plane uses it).
  server: { proxy: { '/api': process.env.API_URL || 'http://localhost:8000' } },
  // lib/supabase throws at import without these; tests never reach Supabase.
  test: { env: { VITE_SUPABASE_URL: 'http://supabase.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'test' } },
})
