import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  // The Tailwind plugin lets Vite process utility styles used across the app.
  plugins: [react(), tailwindcss()],
  // "./" keeps generated asset paths relative when deployed to a GitHub Pages subfolder.
  base: './',
})
