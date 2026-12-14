import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-renderer', test: /node_modules\/three\/build/ },
            { name: 'three-effects', test: /node_modules\/three\/examples/ },
          ],
        },
      },
    },
  },
});
