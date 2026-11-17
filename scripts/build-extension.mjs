import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const targetArg = process.argv[2];
if (targetArg !== 'chrome' && targetArg !== 'firefox') {
  console.error('Usage: node scripts/build-extension.mjs <chrome|firefox>');
  process.exit(1);
}

const target = targetArg;
const outDir = path.resolve(rootDir, 'dist', target);

async function buildExtension() {
  console.log(`\n[QuickFlow] Building ${target.toUpperCase()} extension -> dist/${target}/`);

  // Clean previous target output
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Build shared React UI (Full Editor + Popup) via Vite
  await viteBuild({
    root: rootDir,
    mode: target,
    configFile: path.resolve(rootDir, 'vite.config.ts'),
  });

  // 2. Bundle background entry point cleanly without code-split chunk imports
  await esbuild.build({
    entryPoints: [path.resolve(rootDir, 'src/extension/background/index.ts')],
    bundle: true,
    platform: 'browser',
    target: target === 'chrome' ? 'chrome116' : 'firefox128',
    format: target === 'chrome' ? 'esm' : 'iife',
    outfile: path.join(outDir, 'background', 'background.js'),
    define: {
      __QUICKFLOW_TARGET__: JSON.stringify(target),
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    minify: true,
    sourcemap: false,
  });

  // 3. Bundle content script as self-contained IIFE
  await esbuild.build({
    entryPoints: [path.resolve(rootDir, 'src/extension/content/index.ts')],
    bundle: true,
    platform: 'browser',
    target: target === 'chrome' ? 'chrome116' : 'firefox128',
    format: 'iife',
    outfile: path.join(outDir, 'content', 'content.js'),
    define: {
      __QUICKFLOW_TARGET__: JSON.stringify(target),
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    minify: true,
    sourcemap: false,
  });

  // 4. Copy target-specific manifest.json
  const manifestSrc = path.resolve(rootDir, 'extension', target, 'manifest.json');
  const manifestDest = path.join(outDir, 'manifest.json');
  fs.copyFileSync(manifestSrc, manifestDest);

  // 5. Copy icons
  const iconsSrcDir = path.resolve(rootDir, 'extension/icons');
  const iconsDestDir = path.join(outDir, 'icons');
  fs.mkdirSync(iconsDestDir, { recursive: true });
  for (const file of fs.readdirSync(iconsSrcDir)) {
    if (file.endsWith('.png')) {
      fs.copyFileSync(path.join(iconsSrcDir, file), path.join(iconsDestDir, file));
    }
  }

  // 6. Verify output integrity
  const manifest = JSON.parse(fs.readFileSync(manifestDest, 'utf-8'));
  const requiredPaths = [
    manifest.action?.default_popup,
    ...(manifest.background?.service_worker ? [manifest.background.service_worker] : []),
    ...(Array.isArray(manifest.background?.scripts) ? manifest.background.scripts : []),
    'content/content.js',
    'index.html',
    ...Object.values(manifest.icons || {}),
  ].filter(Boolean);

  for (const relPath of requiredPaths) {
    const cleanRel = String(relPath).split('?')[0];
    const abs = path.join(outDir, cleanRel);
    if (!fs.existsSync(abs)) {
      throw new Error(`Missing required extension build artifact: dist/${target}/${cleanRel}`);
    }
  }

  console.log(`[QuickFlow] ${target.toUpperCase()} extension build verified in dist/${target}/\n`);
}

buildExtension().catch((err) => {
  console.error(`[QuickFlow] ${target.toUpperCase()} build failed:`, err);
  process.exit(1);
});
