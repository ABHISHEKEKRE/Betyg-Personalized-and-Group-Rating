import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  // Google's login button needs this on http://localhost
  server: { headers: { 'Referrer-Policy': 'no-referrer-when-downgrade' } },
  plugins: [
    tailwindcss(),
  ],
})

