import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import esbuild from 'esbuild';
import { cleanTargetDir, TARGET_DIST_DIRS } from './clean-builds.mjs';
import { verifyExtensionBuild } from './verify-builds.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const targetArg = process.argv[2];
if (targetArg !== 'chrome' && targetArg !== 'firefox') {
  console.error('Usage: node scripts/build-extension.mjs <chrome|firefox>');
  process.exit(1);
}

const target = targetArg;
const distDirName = TARGET_DIST_DIRS[target];
const outDir = path.resolve(rootDir, distDirName);

async function buildExtension() {
  console.log(`\n[QuickFlow] Building ${target.toUpperCase()} extension -> ${distDirName}/`);

  // Clean ONLY this browser's output directory so the other browser's build stays intact
  cleanTargetDir(target, { recreate: true, rootDir });

  // Ensure React and third-party libraries bundle production builds inside extensions
  process.env.NODE_ENV = 'production';

  // 1. Build shared React UI (Full Editor + Popup) via Vite in target mode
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

  // 6. Verify manifest, referenced HTML/JS/CSS/icon/background/content assets
  const report = verifyExtensionBuild(target, { rootDir });

  console.log(
    `[QuickFlow] ${target.toUpperCase()} extension build verified in ${report.dirName}/ (${report.fileCount} files)\n`
  );
}

buildExtension().catch((err) => {
  console.error(`[QuickFlow] ${target.toUpperCase()} build failed:`, err);
  process.exit(1);
});
