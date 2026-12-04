// Bundles the demo (react + pinthread source) into examples/demo/dist/demo.js with esbuild.
import { build } from 'esbuild';
await build({
  entryPoints: ['examples/demo/demo.tsx'],
  bundle: true,
  outfile: 'examples/demo/dist/demo.js',
  format: 'iife',
  jsx: 'automatic',
  target: 'es2022',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});
console.log('demo built');
