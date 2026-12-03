import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

export const TARGET_DIST_DIRS = {
  chrome: 'chrome-dist',
  firefox: 'firefox-dist',
};

const SAFE_DELETABLE_DIR_NAMES = new Set(['chrome-dist', 'firefox-dist', 'dist']);

/**
 * Resolves a known distribution directory directly under the project root and
 * asserts strict path boundaries so source/user/unrelated files can never be deleted.
 */
export function resolveSafeDistDir(dirName, rootDir = ROOT_DIR) {
  if (!SAFE_DELETABLE_DIR_NAMES.has(dirName)) {
    throw new Error(`Refusing to clean non-distribution directory "${dirName}".`);
  }

  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, dirName);
  const relative = path.relative(resolvedRoot, resolvedTarget);

  if (
    !relative ||
    relative.startsWith('..') ||
    path.isAbsolute(relative) ||
    relative !== dirName
  ) {
    throw new Error(`Unsafe cleanup path resolved for "${dirName}": ${resolvedTarget}`);
  }

  return resolvedTarget;
}

export function cleanTargetDir(target, options = {}) {
  const { recreate = false, rootDir = ROOT_DIR } = options;
  const dirName = TARGET_DIST_DIRS[target];
  if (!dirName) {
    throw new Error(`Invalid extension target "${target}". Expected "chrome" or "firefox".`);
  }

  const targetPath = resolveSafeDistDir(dirName, rootDir);
  fs.rmSync(targetPath, { recursive: true, force: true });

  if (recreate) {
    fs.mkdirSync(targetPath, { recursive: true });
  }

  return targetPath;
}

export function cleanAllDistDirs(options = {}) {
  const { includeWeb = false, recreate = false, rootDir = ROOT_DIR } = options;
  const cleaned = [];

  for (const target of ['chrome', 'firefox']) {
    cleaned.push(cleanTargetDir(target, { recreate, rootDir }));
  }

  if (includeWeb) {
    const webDist = resolveSafeDistDir('dist', rootDir);
    fs.rmSync(webDist, { recursive: true, force: true });
    if (recreate) {
      fs.mkdirSync(webDist, { recursive: true });
    }
    cleaned.push(webDist);
  }

  return cleaned;
}

function runCli() {
  const args = process.argv.slice(2);
  const includeWeb = args.includes('--include-web') || args.includes('--all');
  const recreate = args.includes('--recreate');
  const positional = args.filter((arg) => !arg.startsWith('-'));

  if (positional.length === 0 || positional[0] === 'all' || positional[0] === 'both') {
    const cleaned = cleanAllDistDirs({ includeWeb, recreate });
    const labels = cleaned.map((p) => `${path.basename(p)}/`).join(', ');
    console.log(`[QuickFlow] Cleaned distribution directories: ${labels}`);
    return;
  }

  if (positional[0] === 'chrome' || positional[0] === 'firefox') {
    const cleanedPath = cleanTargetDir(positional[0], { recreate });
    console.log(`[QuickFlow] Cleaned ${path.basename(cleanedPath)}/`);
    return;
  }

  console.error(
    'Usage: node scripts/clean-builds.mjs [chrome|firefox|all] [--include-web] [--recreate]'
  );
  process.exit(1);
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  runCli();
}
