import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2020',
    outDir: 'dist-verify',
    lib: { entry: 'src/verify.ts', formats: ['es'], fileName: 'pulsenet-verify' },
    minify: false,
  },
});
