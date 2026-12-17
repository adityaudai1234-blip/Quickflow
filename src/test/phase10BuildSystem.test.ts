import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  cleanAllDistDirs,
  cleanTargetDir,
  resolveSafeDistDir,
} from '../../scripts/clean-builds.mjs';
import { verifyExtensionBuild } from '../../scripts/verify-builds.mjs';
import { createZipArchive, verifyExtensionArchive } from '../../scripts/package-extension.mjs';

const tempRoots: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quickflow-phase10-'));
  tempRoots.push(dir);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'quickflow', version: '1.0.0' }));
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'keep.ts'), 'export const keep = true;\n');
  return dir;
}

function populateValidDistribution(rootDir: string, target: 'chrome' | 'firefox'): string {
  const distName = target === 'chrome' ? 'chrome-dist' : 'firefox-dist';
  const distDir = path.join(rootDir, distName);
  fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'background'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'content'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'popup'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'options'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'icons'), { recursive: true });

  fs.writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log("app");');
  fs.writeFileSync(path.join(distDir, 'assets', 'popup.js'), 'console.log("popup");');
  fs.writeFileSync(path.join(distDir, 'assets', 'app.css'), 'body { margin: 0; }');
  fs.writeFileSync(path.join(distDir, 'background', 'background.js'), 'console.log("bg");');
  fs.writeFileSync(path.join(distDir, 'content', 'content.js'), 'console.log("content");');
  fs.writeFileSync(path.join(distDir, 'icons', 'icon-16.png'), 'png16');
  fs.writeFileSync(path.join(distDir, 'icons', 'icon-48.png'), 'png48');
  fs.writeFileSync(path.join(distDir, 'icons', 'icon-128.png'), 'png128');

  fs.writeFileSync(
    path.join(distDir, 'index.html'),
    '<!doctype html><html><head><link rel="stylesheet" href="./assets/app.css"></head><body><script type="module" src="./assets/app.js"></script></body></html>'
  );
  fs.writeFileSync(
    path.join(distDir, 'popup', 'index.html'),
    '<!doctype html><html><head><link rel="stylesheet" href="../assets/app.css"></head><body><script type="module" src="../assets/popup.js"></script></body></html>'
  );
  fs.writeFileSync(
    path.join(distDir, 'options', 'index.html'),
    '<!doctype html><html><head><link rel="stylesheet" href="../assets/app.css"></head><body><script type="module" src="../assets/app.js"></script></body></html>'
  );

  const manifest =
    target === 'chrome'
      ? {
          manifest_version: 3,
          name: 'QuickFlow',
          version: '1.0.0',
          description: 'Chrome build',
          permissions: ['storage', 'activeTab', 'contextMenus'],
          background: { service_worker: 'background/background.js', type: 'module' },
          action: {
            default_popup: 'popup/index.html',
            default_icon: { '16': 'icons/icon-16.png', '48': 'icons/icon-48.png', '128': 'icons/icon-128.png' },
          },
          options_ui: { page: 'options/index.html', open_in_tab: true },
          icons: { '16': 'icons/icon-16.png', '48': 'icons/icon-48.png', '128': 'icons/icon-128.png' },
        }
      : {
          manifest_version: 3,
          name: 'QuickFlow',
          version: '1.0.0',
          description: 'Firefox build',
          permissions: ['storage', 'activeTab', 'contextMenus'],
          background: { scripts: ['background/background.js'] },
          action: {
            default_popup: 'popup/index.html',
            default_icon: { '16': 'icons/icon-16.png', '48': 'icons/icon-48.png', '128': 'icons/icon-128.png' },
          },
          options_ui: { page: 'options/index.html', open_in_tab: true },
          browser_specific_settings: {
            gecko: {
              id: 'quickflow@automation.dev',
              strict_min_version: '140.0',
              data_collection_permissions: { required: ['none'] },
            },
          },
          icons: { '16': 'icons/icon-16.png', '48': 'icons/icon-48.png', '128': 'icons/icon-128.png' },
        };

  fs.writeFileSync(path.join(distDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return distDir;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    const dir = tempRoots.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('QuickFlow Phase 10 — Distribution Cleanup, Isolation & Manifest Verification', () => {
  it('cleans only the targeted browser distribution folder and refuses unsafe paths', () => {
    const rootDir = createTempWorkspace();
    const chromeDir = populateValidDistribution(rootDir, 'chrome');
    const firefoxDir = populateValidDistribution(rootDir, 'firefox');

    // Cleaning Chrome leaves firefox-dist/ and src/ intact
    cleanTargetDir('chrome', { rootDir });
    expect(fs.existsSync(chromeDir)).toBe(false);
    expect(fs.existsSync(firefoxDir)).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'src', 'keep.ts'))).toBe(true);

    // Cleaning both removes chrome-dist and firefox-dist while keeping src/ intact
    populateValidDistribution(rootDir, 'chrome');
    cleanAllDistDirs({ rootDir });
    expect(fs.existsSync(chromeDir)).toBe(false);
    expect(fs.existsSync(firefoxDir)).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'src', 'keep.ts'))).toBe(true);

    // Refuses unsafe non-distribution names
    expect(() => resolveSafeDistDir('src', rootDir)).toThrow(/non-distribution directory/i);
    expect(() => resolveSafeDistDir('..', rootDir)).toThrow(/non-distribution directory/i);
  });

  it('passes manifest and asset verification for valid Chrome and Firefox root builds', () => {
    const rootDir = createTempWorkspace();
    populateValidDistribution(rootDir, 'chrome');
    populateValidDistribution(rootDir, 'firefox');

    const chromeReport = verifyExtensionBuild('chrome', { rootDir });
    const firefoxReport = verifyExtensionBuild('firefox', { rootDir });

    expect(chromeReport.dirName).toBe('chrome-dist');
    expect(firefoxReport.dirName).toBe('firefox-dist');
    expect(chromeReport.jsAssetCount).toBe(2);
    expect(firefoxReport.cssAssetCount).toBe(1);
  });

  it('catches missing referenced files, dev leftovers, and cross-browser manifest contamination', () => {
    const rootDir = createTempWorkspace();
    const chromeDir = populateValidDistribution(rootDir, 'chrome');
    const firefoxDir = populateValidDistribution(rootDir, 'firefox');

    // Missing icon referenced by Chrome manifest
    fs.rmSync(path.join(chromeDir, 'icons', 'icon-48.png'));
    expect(() => verifyExtensionBuild('chrome', { rootDir })).toThrow(/icon-48\.png/i);

    // Missing background script in Firefox
    fs.rmSync(path.join(firefoxDir, 'background', 'background.js'));
    expect(() => verifyExtensionBuild('firefox', { rootDir })).toThrow(/background\/background\.js/i);

    // Fresh distributions: catch sourcemaps & unbundled HTML dev entries
    const cleanRoot = createTempWorkspace();
    const cDir = populateValidDistribution(cleanRoot, 'chrome');
    fs.writeFileSync(path.join(cDir, 'assets', 'app.js.map'), '{}');
    expect(() => verifyExtensionBuild('chrome', { rootDir: cleanRoot })).toThrow(/Disallowed/i);
    fs.rmSync(path.join(cDir, 'assets', 'app.js.map'));

    fs.writeFileSync(
      path.join(cDir, 'index.html'),
      '<!doctype html><html><body><script type="module" src="/src/main.tsx"></script></body></html>'
    );
    expect(() => verifyExtensionBuild('chrome', { rootDir: cleanRoot })).toThrow(/development script/i);

    // Firefox manifest rejects unsupported optional_permissions entries like "alarms"
    const ffDir = populateValidDistribution(cleanRoot, 'firefox');
    const badFfManifest = JSON.parse(fs.readFileSync(path.join(ffDir, 'manifest.json'), 'utf8'));
    badFfManifest.optional_permissions = ['tabs', 'scripting', 'alarms', 'notifications'];
    fs.writeFileSync(path.join(ffDir, 'manifest.json'), JSON.stringify(badFfManifest, null, 2));
    expect(() => verifyExtensionBuild('firefox', { rootDir: cleanRoot })).toThrow(/optional_permissions.*alarms/i);

    // Firefox manifest rejects missing data_collection_permissions
    const noDataCollectionManifest = JSON.parse(JSON.stringify(badFfManifest));
    noDataCollectionManifest.optional_permissions = ['tabs', 'scripting'];
    delete noDataCollectionManifest.browser_specific_settings.gecko.data_collection_permissions;
    fs.writeFileSync(path.join(ffDir, 'manifest.json'), JSON.stringify(noDataCollectionManifest, null, 2));
    expect(() => verifyExtensionBuild('firefox', { rootDir: cleanRoot })).toThrow(
      /data_collection_permissions/i
    );
  });

  it('creates deterministic ZIP and Firefox XPI archives with manifest.json at archive root', () => {
    const rootDir = createTempWorkspace();
    populateValidDistribution(rootDir, 'chrome');
    populateValidDistribution(rootDir, 'firefox');

    const chromeReport = verifyExtensionBuild('chrome', { rootDir });
    const firefoxReport = verifyExtensionBuild('firefox', { rootDir });

    const chromeZipA = path.join(rootDir, 'QuickFlow-Chrome-A.zip');
    const chromeZipB = path.join(rootDir, 'QuickFlow-Chrome-B.zip');
    const firefoxXpi = path.join(rootDir, 'QuickFlow-Firefox.xpi');

    createZipArchive(chromeReport.files, chromeZipA);
    createZipArchive(chromeReport.files, chromeZipB);
    createZipArchive(firefoxReport.files, firefoxXpi);

    // Deterministic archive bytes across identical inputs
    expect(fs.readFileSync(chromeZipA).equals(fs.readFileSync(chromeZipB))).toBe(true);

    const chromeInfo = verifyExtensionArchive(chromeZipA, 'chrome');
    const firefoxInfo = verifyExtensionArchive(firefoxXpi, 'firefox');
    expect(chromeInfo.entries).toContain('manifest.json');
    expect(firefoxInfo.entries).toContain('manifest.json');
    expect(chromeInfo.manifest.background.service_worker).toBe('background/background.js');
    expect(firefoxInfo.manifest.browser_specific_settings.gecko.id).toBe('quickflow@automation.dev');

    // Cross-target validation refuses mixed browser manifests
    expect(() => verifyExtensionArchive(chromeZipA, 'firefox')).toThrow(/valid Firefox MV3 manifest/i);
    expect(() => verifyExtensionArchive(firefoxXpi, 'chrome')).toThrow(/valid Chrome MV3 manifest/i);
  });
});
