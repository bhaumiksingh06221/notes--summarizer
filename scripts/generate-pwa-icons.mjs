import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ICONS_DIR = path.resolve(import.meta.dirname, '..', 'frontend', 'icons');
fs.mkdirSync(ICONS_DIR, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  const inv = 1 - a;
  buf[idx] = Math.round(buf[idx] * inv + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * a);
  buf[idx + 3] = 255;
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.68 : 0.84;
  const offset = (1 - scale) * 0.5;
  const radius = maskable ? 0 : size * 0.22;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const t = (x + y) / (2 * size);
      // Obsidian-indigo gradient background
      const bgR = Math.round(9 + t * 18);
      const bgG = Math.round(9 + t * 14);
      const bgB = Math.round(18 + t * 38);

      let alpha = 1;
      if (radius > 0) {
        const rx = Math.max(radius - x, 0, x - (size - 1 - radius));
        const ry = Math.max(radius - y, 0, y - (size - 1 - radius));
        const cornerDist = Math.hypot(rx, ry);
        if (cornerDist > radius) {
          alpha = Math.max(0, 1 - (cornerDist - radius));
        }
      }

      buf[idx] = bgR;
      buf[idx + 1] = bgG;
      buf[idx + 2] = bgB;
      buf[idx + 3] = Math.round(alpha * 255);

      if (alpha <= 0) continue;

      // Subtle inner glow
      const cx = (x / size - 0.5);
      const cy = (y / size - 0.5);
      const glow = Math.max(0, 1 - Math.hypot(cx, cy) * 2.1);
      if (glow > 0) {
        blendPixel(buf, idx, 99, 102, 241, glow * 0.24 * alpha);
      }

      // Normalized coordinates inside emblem box
      const nx = (x / size - offset) / scale;
      const ny = (y / size - offset) / scale;

      const strokeW = 0.085;
      // Draw stylized 'C' + spark/node emblem (CogniStudy AI)
      const dx = nx - 0.5;
      const dy = ny - 0.5;
      const r = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const arcDist = Math.abs(r - 0.28);
      const inC = Math.abs(angle) > 0.55;

      // Center vertical neural bar + branches
      const d1 = distToSegment(nx, ny, 0.5, 0.2, 0.5, 0.8);
      const d2 = distToSegment(nx, ny, 0.5, 0.5, 0.74, 0.34);
      const d3 = distToSegment(nx, ny, 0.5, 0.5, 0.74, 0.66);

      const minD = Math.min(inC ? arcDist : 99, d1 * 1.15, d2 * 1.2, d3 * 1.2);
      if (minD < strokeW * 0.65) {
        const edge = Math.max(0, Math.min(1, (strokeW * 0.65 - minD) * size * 0.35));
        const gR = Math.round(56 + ny * 112); // cyan -> purple
        const gG = Math.round(189 - ny * 100);
        const gB = Math.round(248);
        blendPixel(buf, idx, gR, gG, gB, edge * alpha);
      }

      // Accent node dot
      const dotDist = Math.hypot(nx - 0.76, ny - 0.33);
      if (dotDist < 0.065) {
        const edge = Math.max(0, Math.min(1, (0.065 - dotDist) * size * 0.4));
        blendPixel(buf, idx, 56, 189, 248, edge * alpha);
      }
    }
  }
  return encodePng(size, size, buf);
}

const targets = [
  { name: 'icon-192.png', size: 192, maskable: false },
  { name: 'icon-512.png', size: 512, maskable: false },
  { name: 'icon-maskable-512.png', size: 512, maskable: true },
  { name: 'apple-touch-icon.png', size: 180, maskable: false },
];

for (const target of targets) {
  const png = renderIcon(target.size, target.maskable);
  const outPath = path.join(ICONS_DIR, target.name);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${png.length} bytes)`);
}
