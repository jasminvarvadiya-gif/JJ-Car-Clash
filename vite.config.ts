import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const envPort = Number(
  (globalThis as { process?: { env?: { PORT?: string } } }).process?.env?.PORT
);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: envPort || 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: envPort || 4173,
    allowedHosts: true,
  },
});
