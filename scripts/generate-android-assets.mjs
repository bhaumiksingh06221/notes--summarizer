import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const RES_DIR = path.resolve(import.meta.dirname, '..', 'android', 'app', 'src', 'main', 'res');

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
  ihdr[8] = 8;
  ihdr[9] = 6;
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

function blendPixel(buf, idx, r, g, b, alpha, preserveAlpha = false) {
  const a = Math.max(0, Math.min(1, alpha));
  const inv = 1 - a;
  if (preserveAlpha) {
    const prevA = buf[idx + 3] / 255;
    const outA = a + prevA * inv;
    if (outA <= 0) return;
    buf[idx] = Math.round((r * a + buf[idx] * prevA * inv) / outA);
    buf[idx + 1] = Math.round((g * a + buf[idx + 1] * prevA * inv) / outA);
    buf[idx + 2] = Math.round((b * a + buf[idx + 2] * prevA * inv) / outA);
    buf[idx + 3] = Math.round(outA * 255);
    return;
  }
  buf[idx] = Math.round(buf[idx] * inv + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * a);
  buf[idx + 3] = 255;
}

function drawEmblemPixel(buf, idx, nx, ny, size, alpha, preserveAlpha = false) {
  const strokeW = 0.088;
  const dx = nx - 0.5;
  const dy = ny - 0.5;
  const r = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const arcDist = Math.abs(r - 0.28);
  const inC = Math.abs(angle) > 0.55;

  const d1 = distToSegment(nx, ny, 0.5, 0.2, 0.5, 0.8);
  const d2 = distToSegment(nx, ny, 0.5, 0.5, 0.74, 0.34);
  const d3 = distToSegment(nx, ny, 0.5, 0.5, 0.74, 0.66);

  const minD = Math.min(inC ? arcDist : 99, d1 * 1.15, d2 * 1.2, d3 * 1.2);
  if (minD < strokeW * 0.65) {
    const edge = Math.max(0, Math.min(1, (strokeW * 0.65 - minD) * size * 0.35));
    const gR = Math.round(56 + Math.max(0, Math.min(1, ny)) * 112);
    const gG = Math.round(189 - Math.max(0, Math.min(1, ny)) * 100);
    const gB = 248;
    blendPixel(buf, idx, gR, gG, gB, edge * alpha, preserveAlpha);
  }

  const dotDist = Math.hypot(nx - 0.76, ny - 0.33);
  if (dotDist < 0.068) {
    const edge = Math.max(0, Math.min(1, (0.068 - dotDist) * size * 0.4));
    blendPixel(buf, idx, 56, 189, 248, edge * alpha, preserveAlpha);
  }
}

function renderLauncherIcon(size, mode = 'rounded') {
  const buf = Buffer.alloc(size * size * 4);
  const isForeground = mode === 'foreground';
  const scale = isForeground ? 0.58 : 0.82;
  const offset = (1 - scale) * 0.5;
  const cornerRadius = mode === 'rounded' ? size * 0.22 : 0;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const nx = (x / size - offset) / scale;
      const ny = (y / size - offset) / scale;

      if (isForeground) {
        drawEmblemPixel(buf, idx, nx, ny, size, 1, true);
        continue;
      }

      let alpha = 1;
      if (mode === 'round') {
        const dist = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2);
        const maxR = size * 0.49;
        if (dist > maxR) alpha = Math.max(0, 1 - (dist - maxR));
      } else if (cornerRadius > 0) {
        const rx = Math.max(cornerRadius - x, 0, x - (size - 1 - cornerRadius));
        const ry = Math.max(cornerRadius - y, 0, y - (size - 1 - cornerRadius));
        const cornerDist = Math.hypot(rx, ry);
        if (cornerDist > cornerRadius) alpha = Math.max(0, 1 - (cornerDist - cornerRadius));
      }

      if (alpha <= 0) continue;

      const t = (x + y) / (2 * size);
      buf[idx] = Math.round(9 + t * 18);
      buf[idx + 1] = Math.round(9 + t * 14);
      buf[idx + 2] = Math.round(18 + t * 38);
      buf[idx + 3] = Math.round(alpha * 255);

      const glow = Math.max(0, 1 - Math.hypot(x / size - 0.5, y / size - 0.5) * 2.1);
      if (glow > 0) {
        blendPixel(buf, idx, 99, 102, 241, glow * 0.24 * alpha);
      }

      drawEmblemPixel(buf, idx, nx, ny, size, alpha, false);
    }
  }

  return encodePng(size, size, buf);
}

function renderSplash(width, height) {
  const buf = Buffer.alloc(width * height * 4);
  const emblemSize = Math.round(Math.min(width, height) * 0.28);
  const startX = (width - emblemSize) / 2;
  const startY = (height - emblemSize) / 2;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      buf[idx] = 9;
      buf[idx + 1] = 9;
      buf[idx + 2] = 14;
      buf[idx + 3] = 255;

      const distCenter = Math.hypot(x - width / 2, y - height / 2) / Math.max(1, emblemSize * 1.4);
      const glow = Math.max(0, 1 - distCenter);
      if (glow > 0) {
        blendPixel(buf, idx, 79, 70, 229, glow * 0.22);
      }

      const nx = (x - startX) / emblemSize;
      const ny = (y - startY) / emblemSize;
      if (nx >= -0.05 && nx <= 1.05 && ny >= -0.05 && ny <= 1.05) {
        drawEmblemPixel(buf, idx, nx, ny, emblemSize, 1, false);
      }
    }
  }

  return encodePng(width, height, buf);
}

const mipmaps = [
  { dir: 'mipmap-mdpi', icon: 48, fg: 108 },
  { dir: 'mipmap-hdpi', icon: 72, fg: 162 },
  { dir: 'mipmap-xhdpi', icon: 96, fg: 216 },
  { dir: 'mipmap-xxhdpi', icon: 144, fg: 324 },
  { dir: 'mipmap-xxxhdpi', icon: 192, fg: 432 },
];

for (const m of mipmaps) {
  const outDir = path.join(RES_DIR, m.dir);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'ic_launcher.png'), renderLauncherIcon(m.icon, 'rounded'));
  fs.writeFileSync(path.join(outDir, 'ic_launcher_round.png'), renderLauncherIcon(m.icon, 'round'));
  fs.writeFileSync(path.join(outDir, 'ic_launcher_foreground.png'), renderLauncherIcon(m.fg, 'foreground'));
  console.log(`Updated ${m.dir} icons (${m.icon}px / fg ${m.fg}px)`);
}

const splashes = [
  { dir: 'drawable', w: 480, h: 480 },
  { dir: 'drawable-port-mdpi', w: 320, h: 480 },
  { dir: 'drawable-port-hdpi', w: 480, h: 800 },
  { dir: 'drawable-port-xhdpi', w: 720, h: 1280 },
  { dir: 'drawable-port-xxhdpi', w: 960, h: 1600 },
  { dir: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
  { dir: 'drawable-land-mdpi', w: 480, h: 320 },
  { dir: 'drawable-land-hdpi', w: 800, h: 480 },
  { dir: 'drawable-land-xhdpi', w: 1280, h: 720 },
  { dir: 'drawable-land-xxhdpi', w: 1600, h: 960 },
  { dir: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
];

for (const s of splashes) {
  const outDir = path.join(RES_DIR, s.dir);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'splash.png'), renderSplash(s.w, s.h));
  console.log(`Updated ${s.dir}/splash.png (${s.w}x${s.h})`);
}
