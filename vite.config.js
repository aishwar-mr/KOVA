import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'

// On the computer that has the tracker tools, `npm run dev` also starts the tag helper.
const tagHelper = {
  name: 'tag-helper',
  configureServer(server) {
    const python = `${homedir()}/kova-tracker/venv/bin/python`
    if (process.env.CI || !existsSync(python)) return
    const child = spawn(python, ['scripts/tag-bridge.py'], { stdio: 'inherit' })
    process.once('exit', () => child.kill())
    server.httpServer?.once('close', () => child.kill())
  },
}

export default defineConfig({
  base: './', // works under username.github.io/repo/
  plugins: [react(), tagHelper],
  build: { rollupOptions: { input: ['index.html', 'app/index.html'] } },
})
