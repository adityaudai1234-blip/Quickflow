import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.resolve(__dirname, '../extension/icons');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function renderIconPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // PNG filter type 0

    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const nx = x / size;
      const ny = y / size;

      // Rounded square mask
      const margin = 0.06;
      const radius = 0.22;
      const dx = Math.max(margin + radius - nx, 0, nx - (1 - margin - radius));
      const dy = Math.max(margin + radius - ny, 0, ny - (1 - margin - radius));
      const inside = dx * dx + dy * dy <= radius * radius;

      if (!inside) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Indigo -> Violet diagonal gradient
      const t = (nx + (1 - ny)) * 0.5;
      let r = Math.round(79 + (124 - 79) * t);   // #4f46e5 -> #7c3aed
      let g = Math.round(70 + (58 - 70) * t);
      let b = Math.round(229 + (237 - 229) * t);

      // Crisp white lightning bolt silhouette in normalized coordinates
      const inUpperBolt =
        ny >= 0.2 &&
        ny <= 0.54 &&
        nx >= 0.52 - (ny - 0.2) * 0.65 &&
        nx <= 0.62 - (ny - 0.2) * 0.25;

      const inLowerBolt =
        ny >= 0.46 &&
        ny <= 0.8 &&
        nx >= 0.42 + (0.8 - ny) * 0.15 - (0.8 - ny) * 0.25 &&
        nx <= 0.48 + (0.8 - ny) * 0.65;

      const inMidBar = ny >= 0.45 && ny <= 0.55 && nx >= 0.34 && nx <= 0.68;

      if (inUpperBolt || inLowerBolt || inMidBar) {
        r = 255;
        g = 255;
        b = 255;
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(iconsDir, { recursive: true });

for (const size of [16, 48, 128]) {
  const outPath = path.join(iconsDir, `icon-${size}.png`);
  fs.writeFileSync(outPath, renderIconPng(size));
  console.log(`Generated ${outPath}`);
}
