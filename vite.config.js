import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './', // works under username.github.io/repo/
  plugins: [react()],
  build: { rollupOptions: { input: ['index.html', 'app/index.html'] } },
})
