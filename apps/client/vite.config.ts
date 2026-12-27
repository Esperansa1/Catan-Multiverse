import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@hex/rules': fileURLToPath(new URL('../../packages/rules/src/index.ts', import.meta.url)) } }, // the source, so a rule edit shows up at once
  publicDir: '../../assets',
  server: { port: Number(process.env.CLIENT_PORT ?? 5173) }
});
