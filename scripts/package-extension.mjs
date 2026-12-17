import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import zlib from 'node:zlib';

import { TARGET_DIST_DIRS } from './clean-builds.mjs';
import { verifyExtensionBuild } from './verify-builds.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Deterministic UTC timestamp (supports standard SOURCE_DATE_EPOCH override)
const DEFAULT_SOURCE_DATE_EPOCH = 1735689600; // 2025-01-01T00:00:00Z

function getDeterministicDate() {
  const raw = process.env.SOURCE_DATE_EPOCH?.trim();
  if (raw && /^\d+$/.test(raw)) {
    return new Date(Number(raw) * 1000);
  }
  return new Date(DEFAULT_SOURCE_DATE_EPOCH * 1000);
}

// Compute standard IEEE 802.3 CRC32
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDateUTC(date) {
  const year = Math.max(1980, date.getUTCFullYear());
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export function createZipArchive(files, outZipPath, options = {}) {
  const deterministicDate = options.date || getDeterministicDate();
  const { dosTime, dosDate } = toDosTimeDateUTC(deterministicDate);
  const sortedFiles = [...files].sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of sortedFiles) {
    const raw = fs.readFileSync(file.abs);
    const checksum = crc32(raw);
    const deflated = zlib.deflateRawSync(raw, { level: 9 });
    const useStore = deflated.length >= raw.length;
    const method = useStore ? 0 : 8;
    const payload = useStore ? raw : deflated;
    const nameBuf = Buffer.from(file.rel, 'utf8');

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuffer = Buffer.concat(centralParts);
  const endOfCentral = Buffer.alloc(22);
  endOfCentral.writeUInt32LE(0x06054b50, 0); // signature
  endOfCentral.writeUInt16LE(0, 4); // disk number
  endOfCentral.writeUInt16LE(0, 6); // central dir start disk
  endOfCentral.writeUInt16LE(sortedFiles.length, 8); // entries on disk
  endOfCentral.writeUInt16LE(sortedFiles.length, 10); // total entries
  endOfCentral.writeUInt32LE(centralDirBuffer.length, 12); // central dir size
  endOfCentral.writeUInt32LE(offset, 16); // central dir offset
  endOfCentral.writeUInt16LE(0, 20); // comment len

  const archive = Buffer.concat([...localParts, centralDirBuffer, endOfCentral]);
  fs.mkdirSync(path.dirname(outZipPath), { recursive: true });
  fs.writeFileSync(outZipPath, archive);
  return archive.length;
}

export function verifyExtensionArchive(archivePath, target) {
  if (target !== 'chrome' && target !== 'firefox') {
    throw new Error(`Invalid archive verification target "${target}".`);
  }
  const buf = fs.readFileSync(archivePath);
  if (buf.length < 22) {
    throw new Error(`Archive is too small to be a valid ZIP/XPI: ${archivePath}`);
  }

  // Locate End of Central Directory (EOCD)
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error(`Missing PKZIP End-of-Central-Directory record in ${archivePath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buf.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);

  if (centralDirOffset + centralDirSize > eocdOffset) {
    throw new Error(`Corrupt PKZIP central directory bounds in ${archivePath}`);
  }

  const entries = [];
  let cursor = centralDirOffset;
  let manifestEntry = null;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > eocdOffset || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error(`Invalid central directory entry #${i} in ${archivePath}`);
    }
    const method = buf.readUInt16LE(cursor + 10);
    const expectedCrc = buf.readUInt32LE(cursor + 16);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const name = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    entries.push(name);

    if (name === 'manifest.json') {
      manifestEntry = {
        method,
        expectedCrc,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      };
    }

    cursor += 46 + nameLen + extraLen + commentLen;
  }

  if (!manifestEntry) {
    throw new Error(`Archive ${path.basename(archivePath)} is missing root manifest.json.`);
  }

  const nestedRoot = entries.find(
    (entry) => entry.startsWith('chrome-dist/') || entry.startsWith('firefox-dist/')
  );
  if (nestedRoot) {
    throw new Error(
      `Archive ${path.basename(archivePath)} contains unexpected nested dist folder entry: ${nestedRoot}`
    );
  }

  // Extract and verify root manifest.json payload
  const lh = manifestEntry.localHeaderOffset;
  if (lh + 30 > centralDirOffset || buf.readUInt32LE(lh) !== 0x04034b50) {
    throw new Error(`Invalid local file header for manifest.json in ${archivePath}`);
  }
  const lhNameLen = buf.readUInt16LE(lh + 26);
  const lhExtraLen = buf.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + lhNameLen + lhExtraLen;
  const compressedPayload = buf.subarray(dataStart, dataStart + manifestEntry.compressedSize);

  const rawManifestBuf =
    manifestEntry.method === 0
      ? compressedPayload
      : manifestEntry.method === 8
        ? zlib.inflateRawSync(compressedPayload)
        : null;

  if (!rawManifestBuf) {
    throw new Error(
      `Unsupported compression method ${manifestEntry.method} for manifest.json in ${archivePath}`
    );
  }
  if (rawManifestBuf.length !== manifestEntry.uncompressedSize) {
    throw new Error(`Manifest size mismatch inside ${archivePath}`);
  }
  if (crc32(rawManifestBuf) !== manifestEntry.expectedCrc) {
    throw new Error(`Manifest CRC32 mismatch inside ${archivePath}`);
  }

  const manifest = JSON.parse(rawManifestBuf.toString('utf8'));
  if (target === 'chrome') {
    if (!manifest.background?.service_worker || manifest.browser_specific_settings !== undefined) {
      throw new Error(
        `Archive ${path.basename(archivePath)} does not contain a valid Chrome MV3 manifest.`
      );
    }
  } else {
    if (
      !Array.isArray(manifest.background?.scripts) ||
      !manifest.browser_specific_settings?.gecko?.id ||
      manifest.background?.service_worker !== undefined
    ) {
      throw new Error(
        `Archive ${path.basename(archivePath)} does not contain a valid Firefox MV3 manifest.`
      );
    }
  }

  return { entryCount: entries.length, manifest, entries };
}

function main() {
  const target = process.argv[2];
  if (target !== 'chrome' && target !== 'firefox') {
    console.error('Usage: node scripts/package-extension.mjs <chrome|firefox>');
    process.exit(1);
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const pkgVersion = pkg.version || '1.0.0';

  // Ensure a clean, fresh extension build before packaging
  execFileSync(process.execPath, [path.join(rootDir, 'scripts', 'build-extension.mjs'), target], {
    cwd: rootDir,
    stdio: 'inherit',
  });

  const report = verifyExtensionBuild(target, { rootDir });
  const files = report.files;

  const distDir = path.join(rootDir, 'dist');
  const zipName = `quickflow-${target}-v${pkgVersion}.zip`;
  const zipPath = path.join(distDir, zipName);
  fs.rmSync(zipPath, { force: true });

  const totalBytes = createZipArchive(files, zipPath);
  verifyExtensionArchive(zipPath, target);
  const kb = (totalBytes / 1024).toFixed(1);
  console.log(
    `[QuickFlow] Packaged ${files.length} files from ${TARGET_DIST_DIRS[target]}/ -> dist/${zipName} (${kb} KB)`
  );

  const releaseDir = path.join(rootDir, 'release');
  const releaseZipName = target === 'chrome' ? 'QuickFlow-Chrome.zip' : 'QuickFlow-Firefox.zip';
  const releaseZipPath = path.join(releaseDir, releaseZipName);
  fs.mkdirSync(releaseDir, { recursive: true });
  fs.rmSync(releaseZipPath, { force: true });
  fs.copyFileSync(zipPath, releaseZipPath);
  verifyExtensionArchive(releaseZipPath, target);
  console.log(`[QuickFlow] Packaged release archive -> release/${releaseZipName} (${kb} KB)`);

  if (target === 'firefox') {
    const xpiName = `quickflow-firefox-v${pkgVersion}.xpi`;
    const xpiPath = path.join(distDir, xpiName);
    fs.rmSync(xpiPath, { force: true });
    fs.copyFileSync(zipPath, xpiPath);
    verifyExtensionArchive(xpiPath, 'firefox');
    console.log(`[QuickFlow] Packaged Firefox XPI -> dist/${xpiName} (${kb} KB)`);

    const releaseXpiPath = path.join(releaseDir, 'QuickFlow-Firefox.xpi');
    fs.rmSync(releaseXpiPath, { force: true });
    fs.copyFileSync(zipPath, releaseXpiPath);
    verifyExtensionArchive(releaseXpiPath, 'firefox');
    console.log(`[QuickFlow] Packaged release XPI -> release/QuickFlow-Firefox.xpi (${kb} KB)`);
  }
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  main();
}

