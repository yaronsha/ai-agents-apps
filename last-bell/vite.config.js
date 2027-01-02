import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// The build is one self-contained index.html: no server, fonts, models or sounds to load.
export default defineConfig({ base: './', plugins: [viteSingleFile()], build: { target: 'es2022', chunkSizeWarningLimit: 4000 } });
