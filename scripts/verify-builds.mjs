import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOT_DIR, TARGET_DIST_DIRS } from './clean-builds.mjs';

const SUPPORTED_TARGETS = ['chrome', 'firefox'];

function collectFilesRecursive(dir, baseDir = dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(baseDir, abs).split(path.sep).join('/');
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(abs, baseDir));
    } else if (entry.isFile()) {
      results.push({ abs, rel, size: fs.statSync(abs).size });
    }
  }
  return results;
}

function normalizeLocalRef(rawRef) {
  const clean = String(rawRef || '').split('#')[0].split('?')[0].trim();
  if (!clean) return null;
  if (/^(https?:|data:|blob:|mailto:|javascript:|chrome-extension:|moz-extension:)/i.test(clean)) {
    return { external: true, path: clean };
  }
  if (clean.startsWith('//')) {
    return { external: true, path: clean };
  }
  if (clean.startsWith('/')) {
    return { external: false, absoluteRoot: true, path: clean };
  }
  return { external: false, absoluteRoot: false, path: clean.replace(/^\.\//, '') };
}

function assertFileExistsInside(distDir, relPath, contextLabel, targetLabel) {
  const cleanRel = String(relPath).split('#')[0].split('?')[0].replace(/^\.\//, '');
  if (!cleanRel) {
    throw new Error(`[${targetLabel}] ${contextLabel} resolved to an empty path.`);
  }
  const abs = path.resolve(distDir, cleanRel);
  const relative = path.relative(distDir, abs);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(
      `[${targetLabel}] ${contextLabel} escapes ${path.basename(distDir)}/: "${relPath}"`
    );
  }
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    throw new Error(
      `[${targetLabel}] Missing file referenced by ${contextLabel}: ${path.basename(distDir)}/${cleanRel}`
    );
  }
  if (fs.statSync(abs).size === 0) {
    throw new Error(
      `[${targetLabel}] File referenced by ${contextLabel} is empty: ${path.basename(distDir)}/${cleanRel}`
    );
  }
  return abs;
}

function verifyHtmlBundleReferences(distDir, htmlRelPath, targetLabel) {
  const htmlAbs = assertFileExistsInside(distDir, htmlRelPath, `HTML page (${htmlRelPath})`, targetLabel);
  const html = fs.readFileSync(htmlAbs, 'utf8');
  const htmlDir = path.dirname(htmlAbs);

  // Reject development Vite entrypoints or local machine paths accidentally left in built HTML
  if (/\/src\/main\.tsx|\/src\/extension\/popup\/main\.tsx|@vite\/client/i.test(html)) {
    throw new Error(
      `[${targetLabel}] Built HTML "${htmlRelPath}" still contains unbundled development script references.`
    );
  }

  const refRegex = /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  const localRefs = [];
  let match;
  while ((match = refRegex.exec(html)) !== null) {
    const parsed = normalizeLocalRef(match[1]);
    if (!parsed || parsed.external) continue;
    if (parsed.absoluteRoot) {
      throw new Error(
        `[${targetLabel}] HTML "${htmlRelPath}" contains root-relative asset path "${parsed.path}". Extension pages must use relative paths (e.g. "./assets/...").`
      );
    }
    const resolvedFromHtml = path.resolve(htmlDir, parsed.path);
    const relFromDist = path.relative(distDir, resolvedFromHtml).split(path.sep).join('/');
    localRefs.push(relFromDist);
    assertFileExistsInside(
      distDir,
      relFromDist,
      `asset referenced in ${htmlRelPath}`,
      targetLabel
    );
  }

  if (!localRefs.some((r) => r.endsWith('.js'))) {
    throw new Error(
      `[${targetLabel}] HTML "${htmlRelPath}" does not reference any compiled JavaScript bundle.`
    );
  }

  return localRefs;
}

export function verifyExtensionBuild(target, options = {}) {
  if (!SUPPORTED_TARGETS.includes(target)) {
    throw new Error(`Invalid verification target "${target}". Expected "chrome" or "firefox".`);
  }

  const rootDir = options.rootDir || ROOT_DIR;
  const dirName = TARGET_DIST_DIRS[target];
  const distDir = path.resolve(rootDir, dirName);
  const targetLabel = `${target.toUpperCase()} (${dirName}/)`;

  if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
    throw new Error(`[${targetLabel}] Distribution directory does not exist: ${distDir}`);
  }

  // 1. Package version & manifest parsing
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = fs.existsSync(pkgPath)
    ? JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
    : { version: '1.0.0' };

  const manifestAbs = assertFileExistsInside(distDir, 'manifest.json', 'extension root', targetLabel);
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestAbs, 'utf8'));
  } catch (err) {
    throw new Error(`[${targetLabel}] Invalid JSON in manifest.json: ${err.message}`);
  }

  if (manifest.manifest_version !== 3) {
    throw new Error(
      `[${targetLabel}] Expected manifest_version 3, got ${String(manifest.manifest_version)}`
    );
  }
  if (!manifest.name || !manifest.description) {
    throw new Error(`[${targetLabel}] manifest.json must define both "name" and "description".`);
  }
  if (pkg.version && manifest.version !== pkg.version) {
    throw new Error(
      `[${targetLabel}] manifest.version (${manifest.version}) does not match package.json (${pkg.version}).`
    );
  }

  // 2. Permissions validation
  if (!Array.isArray(manifest.permissions) || !manifest.permissions.includes('storage')) {
    throw new Error(
      `[${targetLabel}] manifest.permissions must be an array including "storage".`
    );
  }
  for (const field of ['permissions', 'optional_permissions', 'optional_host_permissions']) {
    if (manifest[field] !== undefined) {
      if (
        !Array.isArray(manifest[field]) ||
        manifest[field].some((p) => typeof p !== 'string' || !p.trim())
      ) {
        throw new Error(`[${targetLabel}] manifest.${field} must contain non-empty strings.`);
      }
    }
  }

  // 3. Target-specific background & cross-browser contamination validation
  if (target === 'chrome') {
    if (!manifest.background?.service_worker) {
      throw new Error(
        `[${targetLabel}] Chrome MV3 manifest must define background.service_worker.`
      );
    }
    if (manifest.background?.scripts !== undefined) {
      throw new Error(
        `[${targetLabel}] Chrome MV3 manifest must not include Firefox background.scripts.`
      );
    }
    if (manifest.browser_specific_settings !== undefined) {
      throw new Error(
        `[${targetLabel}] Chrome MV3 manifest must not include Firefox browser_specific_settings.`
      );
    }
    assertFileExistsInside(
      distDir,
      manifest.background.service_worker,
      'manifest.background.service_worker',
      targetLabel
    );
  } else {
    if (!Array.isArray(manifest.background?.scripts) || manifest.background.scripts.length === 0) {
      throw new Error(
        `[${targetLabel}] Firefox MV3 manifest must define non-empty background.scripts.`
      );
    }
    if (manifest.background?.service_worker !== undefined) {
      throw new Error(
        `[${targetLabel}] Firefox manifest must not define Chrome-only background.service_worker.`
      );
    }
    if (manifest.minimum_chrome_version !== undefined) {
      throw new Error(
        `[${targetLabel}] Firefox manifest must not include Chrome-only minimum_chrome_version.`
      );
    }
    for (const bgScript of manifest.background.scripts) {
      assertFileExistsInside(
        distDir,
        bgScript,
        'manifest.background.scripts',
        targetLabel
      );
    }
    if (!manifest.browser_specific_settings?.gecko?.id) {
      throw new Error(
        `[${targetLabel}] Firefox manifest must define browser_specific_settings.gecko.id.`
      );
    }
    if (!manifest.browser_specific_settings?.gecko?.strict_min_version) {
      throw new Error(
        `[${targetLabel}] Firefox manifest must define browser_specific_settings.gecko.strict_min_version.`
      );
    }
    const dataCollection = manifest.browser_specific_settings?.gecko?.data_collection_permissions;
    if (!dataCollection || typeof dataCollection !== 'object') {
      throw new Error(
        `[${targetLabel}] Firefox manifest must define browser_specific_settings.gecko.data_collection_permissions.`
      );
    }
    const VALID_REQUIRED_DATA_CATEGORIES = new Set([
      'none',
      'authenticationInfo',
      'bookmarksInfo',
      'browsingActivity',
      'financialAndPaymentInfo',
      'healthInfo',
      'locationInfo',
      'personalCommunications',
      'personallyIdentifyingInfo',
      'searchTerms',
      'websiteActivity',
      'websiteContent',
    ]);
    if (
      !Array.isArray(dataCollection.required) ||
      dataCollection.required.length === 0 ||
      dataCollection.required.some((c) => !VALID_REQUIRED_DATA_CATEGORIES.has(c))
    ) {
      throw new Error(
        `[${targetLabel}] Firefox manifest data_collection_permissions.required must contain valid categories (e.g. ["none"]).`
      );
    }
    if (dataCollection.required.includes('none') && dataCollection.required.length > 1) {
      throw new Error(
        `[${targetLabel}] Firefox manifest data_collection_permissions.required must not combine "none" with other categories.`
      );
    }
    const geckoMinMajor = Number.parseInt(
      String(manifest.browser_specific_settings.gecko.strict_min_version),
      10
    );
    if (!Number.isFinite(geckoMinMajor) || geckoMinMajor < 140) {
      throw new Error(
        `[${targetLabel}] Firefox manifest browser_specific_settings.gecko.strict_min_version (${manifest.browser_specific_settings.gecko.strict_min_version}) must be >= 140.0 when declaring data_collection_permissions.`
      );
    }
    const FIREFOX_UNSUPPORTED_OPTIONAL_PERMISSIONS = new Set([
      'alarms',
      'storage',
      'unlimitedStorage',
    ]);
    for (const optPerm of manifest.optional_permissions || []) {
      if (FIREFOX_UNSUPPORTED_OPTIONAL_PERMISSIONS.has(optPerm) || optPerm.includes('://')) {
        throw new Error(
          `[${targetLabel}] Invalid Firefox optional_permissions entry "${optPerm}". Firefox rejects "${optPerm}" in optional_permissions; move required APIs to permissions or hosts to optional_host_permissions.`
        );
      }
    }
  }

  // 4. Content scripts validation (declared + programmatic injection bundle)
  if (Array.isArray(manifest.content_scripts)) {
    for (const entry of manifest.content_scripts) {
      for (const jsFile of entry.js || []) {
        assertFileExistsInside(distDir, jsFile, 'manifest.content_scripts[].js', targetLabel);
      }
      for (const cssFile of entry.css || []) {
        assertFileExistsInside(distDir, cssFile, 'manifest.content_scripts[].css', targetLabel);
      }
    }
  }
  // QuickFlow injects content/content.js via scripting.executeScript at runtime
  assertFileExistsInside(
    distDir,
    'content/content.js',
    'runtime content script bundle (content/content.js)',
    targetLabel
  );

  // 5. Popup, Options & Core App HTML validation
  const checkedHtmlRefs = new Set();
  const appRefs = verifyHtmlBundleReferences(distDir, 'index.html', targetLabel);
  appRefs.forEach((r) => checkedHtmlRefs.add(r));

  if (manifest.action?.default_popup) {
    const popupRefs = verifyHtmlBundleReferences(
      distDir,
      manifest.action.default_popup,
      targetLabel
    );
    popupRefs.forEach((r) => checkedHtmlRefs.add(r));
  }

  if (manifest.options_ui?.page) {
    if (/[?#]/.test(manifest.options_ui.page)) {
      throw new Error(
        `[${targetLabel}] manifest.options_ui.page ("${manifest.options_ui.page}") must be a direct relative HTML file path without query or hash parameters.`
      );
    }
    const optRefs = verifyHtmlBundleReferences(distDir, manifest.options_ui.page, targetLabel);
    optRefs.forEach((r) => checkedHtmlRefs.add(r));
  }
  if (manifest.options_page) {
    if (/[?#]/.test(manifest.options_page)) {
      throw new Error(
        `[${targetLabel}] manifest.options_page ("${manifest.options_page}") must be a direct relative HTML file path without query or hash parameters.`
      );
    }
    const optRefs = verifyHtmlBundleReferences(distDir, manifest.options_page, targetLabel);
    optRefs.forEach((r) => checkedHtmlRefs.add(r));
  }

  // 6. Icons validation (manifest.icons + action.default_icon)
  if (!manifest.icons || Object.keys(manifest.icons).length === 0) {
    throw new Error(`[${targetLabel}] manifest.icons must define extension icons.`);
  }
  for (const [size, iconPath] of Object.entries(manifest.icons)) {
    assertFileExistsInside(distDir, iconPath, `manifest.icons["${size}"]`, targetLabel);
  }
  if (manifest.action?.default_icon && typeof manifest.action.default_icon === 'object') {
    for (const [size, iconPath] of Object.entries(manifest.action.default_icon)) {
      assertFileExistsInside(
        distDir,
        iconPath,
        `manifest.action.default_icon["${size}"]`,
        targetLabel
      );
    }
  }

  // 7. Web accessible resources (if configured)
  if (Array.isArray(manifest.web_accessible_resources)) {
    for (const entry of manifest.web_accessible_resources) {
      for (const resPath of entry.resources || []) {
        if (!String(resPath).includes('*')) {
          assertFileExistsInside(
            distDir,
            resPath,
            'manifest.web_accessible_resources[].resources',
            targetLabel
          );
        }
      }
    }
  }

  // 8. Global asset presence & hygiene checks (JS, CSS, no dev/test/sourcemap files)
  const allFiles = collectFilesRecursive(distDir);
  const jsAssets = allFiles.filter((f) => f.rel.startsWith('assets/') && f.rel.endsWith('.js'));
  const cssAssets = allFiles.filter((f) => f.rel.startsWith('assets/') && f.rel.endsWith('.css'));

  if (jsAssets.length === 0) {
    throw new Error(`[${targetLabel}] No compiled JavaScript bundles found in ${dirName}/assets/.`);
  }
  if (cssAssets.length === 0) {
    throw new Error(`[${targetLabel}] No compiled CSS bundles found in ${dirName}/assets/.`);
  }

  const disallowed = allFiles.filter(
    (f) =>
      f.rel.endsWith('.map') ||
      f.rel.includes('.test.') ||
      f.rel.includes('.spec.') ||
      f.rel.endsWith('.ts') ||
      f.rel.endsWith('.tsx') ||
      f.rel.startsWith('node_modules/') ||
      f.rel.startsWith('chrome-dist/') ||
      f.rel.startsWith('firefox-dist/')
  );

  if (disallowed.length > 0) {
    throw new Error(
      `[${targetLabel}] Disallowed dev/source/nested artifacts found: ${disallowed
        .map((d) => d.rel)
        .join(', ')}`
    );
  }

  // 9. Verify compiled JS bundles contain no unsafe dynamic innerHTML/outerHTML/insertAdjacentHTML/document.write
  const dynamicInnerHtmlPattern =
    /\.\s*innerHTML\s*=\s*(?!(?:["'`]<script><\\?\/script>["'`]|["'`]["'`]))/;
  const unsafeDomSinkPattern = /\.\s*outerHTML\s*=|\.\s*insertAdjacentHTML\s*\(|\bdocument\.write\s*\(/;

  for (const jsFile of allFiles.filter((f) => f.rel.endsWith('.js'))) {
    const jsText = fs.readFileSync(jsFile.abs, 'utf8');
    if (dynamicInnerHtmlPattern.test(jsText) || unsafeDomSinkPattern.test(jsText)) {
      throw new Error(
        `[${targetLabel}] Unsafe dynamic HTML insertion detected in compiled JS file: ${jsFile.rel}`
      );
    }
  }

  return {
    target,
    dirName,
    distDir,
    fileCount: allFiles.length,
    jsAssetCount: jsAssets.length,
    cssAssetCount: cssAssets.length,
    files: allFiles,
    manifest,
  };
}

function runCli() {
  const arg = process.argv[2];
  const targets =
    !arg || arg === 'all' || arg === 'both'
      ? SUPPORTED_TARGETS
      : SUPPORTED_TARGETS.includes(arg)
        ? [arg]
        : null;

  if (!targets) {
    console.error('Usage: node scripts/verify-builds.mjs [chrome|firefox|all]');
    process.exit(1);
  }

  try {
    for (const target of targets) {
      const report = verifyExtensionBuild(target);
      console.log(
        `[QuickFlow] Verified ${report.dirName}/: manifest v${report.manifest.version} (MV${report.manifest.manifest_version}), ${report.fileCount} files, ${report.jsAssetCount} JS bundles, ${report.cssAssetCount} CSS bundles.`
      );
    }
  } catch (err) {
    console.error(`\n[QuickFlow] Build verification FAILED: ${err.message}\n`);
    process.exit(1);
  }
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  runCli();
}
