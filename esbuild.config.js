import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

const isWatch = process.argv.includes('--watch');

// Build configuration for each entry point
const builds = [
  {
    entry: 'src/popup/popup.ts',
    outfile: 'extension/popup.js',
    define: { 'global': 'window' }
  },
  {
    entry: 'src/content/content.ts',
    outfile: 'extension/content.js',
    define: { 'global': 'window' }
  },
  {
    entry: 'src/background/background.ts',
    outfile: 'extension/background.js',
    define: { 'global': 'globalThis' }
  }
];

async function build() {
  console.log('Building TypeScript files...');

  for (const config of builds) {
    try {
      await esbuild.build({
        entryPoints: [config.entry],
        bundle: true,
        outfile: config.outfile,
        target: 'es2020',
        format: 'iife',
        minify: true,
        sourcemap: true,
        define: config.define,
        logLevel: 'info',
      });
      console.log(`✓ Built ${config.entry} -> ${config.outfile}`);
    } catch (error) {
      console.error(`✗ Error building ${config.entry}:`, error);
      process.exit(1);
    }
  }

  // Copy static files (HTML, CSS, images) to extension directory
  console.log('Copying static files...');

  const staticFiles = [
    { src: 'src/popup/popup.html', dest: 'extension/popup.html' },
    { src: 'src/popup/styles.css', dest: 'extension/styles.css' },
    { src: 'src/manifest.json', dest: 'extension/manifest.json' },
    { src: 'src/assets/logo.png', dest: 'extension/logo.png' },
    { src: 'src/assets/logo.svg', dest: 'extension/logo.svg' },
  ];

  // Ensure destination directories exist
  for (const file of staticFiles) {
    const destDir = join(process.cwd(), file.dest, '..');
    if (!existsSync(destDir)) {
      mkdirSync(destDir, { recursive: true });
    }
  }

  for (const file of staticFiles) {
    try {
      const srcPath = join(process.cwd(), file.src);
      const destPath = join(process.cwd(), file.dest);

      if (existsSync(srcPath)) {
        copyFileSync(srcPath, destPath);
        console.log(`✓ Copied ${file.src} -> ${file.dest}`);
      } else {
        console.log(`⚠ Source file not found: ${file.src} (skipping)`);
      }
    } catch (error) {
      console.error(`✗ Error copying ${file.src}:`, error);
    }
  }

  console.log('Build complete!');
}

// Watch mode for development
async function watch() {
  console.log('Starting watch mode...');

  const ctxs = [];

  for (const config of builds) {
    const ctx = await esbuild.context({
      entryPoints: [config.entry],
      bundle: true,
      outfile: config.outfile,
      target: 'es2020',
      format: 'iife',
      sourcemap: true,
      define: config.define,
      logLevel: 'info',
    });

    await ctx.watch();
    ctxs.push(ctx);
    console.log(`Watching ${config.entry}`);
  }

  console.log('Watch mode active. Press Ctrl+C to stop.');
}

if (isWatch) {
  watch();
} else {
  build();
}
