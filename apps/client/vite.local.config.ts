// Build de demonstração: um único arquivo HTML, mundo rodando no navegador com bots.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  define: { 'import.meta.env.VITE_LOCAL': JSON.stringify('1') },
  build: { outDir: 'dist-local', chunkSizeWarningLimit: 5000 },
});
