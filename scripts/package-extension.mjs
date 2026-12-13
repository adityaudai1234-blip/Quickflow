import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import zlib from 'node:zlib';

import { TARGET_DIST_DIRS } from './clean-builds.mjs';
import { verifyExtensionBuild } from './verify-builds.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const target = process.argv[2];
if (target !== 'chrome' && target !== 'firefox') {
  console.error('Usage: node scripts/package-extension.mjs <chrome|firefox>');
  process.exit(1);
}

// Compute standard IEEE 802.3 CRC32
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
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

function toDosTimeDate(date) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

function createZipArchive(files, outZipPath) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const raw = fs.readFileSync(file.abs);
    const stat = fs.statSync(file.abs);
    const { dosTime, dosDate } = toDosTimeDate(stat.mtime);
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
  endOfCentral.writeUInt16LE(files.length, 8); // entries on disk
  endOfCentral.writeUInt16LE(files.length, 10); // total entries
  endOfCentral.writeUInt32LE(centralDirBuffer.length, 12); // central dir size
  endOfCentral.writeUInt32LE(offset, 16); // central dir offset
  endOfCentral.writeUInt16LE(0, 20); // comment len

  const archive = Buffer.concat([...localParts, centralDirBuffer, endOfCentral]);
  fs.mkdirSync(path.dirname(outZipPath), { recursive: true });
  fs.writeFileSync(outZipPath, archive);
  return archive.length;
}

function main() {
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
  console.log(`[QuickFlow] Packaged release archive -> release/${releaseZipName} (${kb} KB)`);

  if (target === 'firefox') {
    const xpiName = `quickflow-firefox-v${pkgVersion}.xpi`;
    const xpiPath = path.join(distDir, xpiName);
    fs.copyFileSync(zipPath, xpiPath);
    console.log(`[QuickFlow] Packaged Firefox XPI -> dist/${xpiName} (${kb} KB)`);
  }
}

main();
