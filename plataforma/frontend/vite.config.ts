import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Una letra pequeña metida en el CSS la bloquea la política de seguridad de producción (font-src 'self').
  build: { assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined) },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // En Docker sobre Windows los cambios de archivos no avisan solos.
    watch: { usePolling: process.env.VITE_POLLING === '1' },
    // Conserva la dirección original: de ella sale la institución.
    proxy: {
      '^(/[a-z0-9-]+)?/api/v1/': {
        target: process.env.API_URL ?? 'http://localhost:8180',
        changeOrigin: false,
      },
      // El canal de las partidas en vivo
      '/tiempo-real': {
        target: process.env.API_URL ? 'ws://reverb:8080' : 'ws://localhost:8181',
        ws: true,
        rewrite: (path) => path.replace(/^\/tiempo-real/, ''),
      },
    },
  },
  // 15 s: las pruebas largas de pantalla pasan de los 5 de fábrica en una computadora ocupada.
  test: { environment: 'jsdom', setupFiles: './src/test-setup.ts', testTimeout: 15_000 },
});
