#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT_DIR = path.resolve(__dirname, '..');
const SpritesData = require(path.join(ROOT_DIR, 'src', 'sprites-data.js'));

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const combined = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hexToRgba(hex) {
  const c = hex.replace('#', '');
  return [
    parseInt(c.slice(0, 2), 16),
    parseInt(c.slice(2, 4), 16),
    parseInt(c.slice(4, 6), 16),
    255,
  ];
}

function renderBaseIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const pad = size * 0.08;
  const inner = size - pad * 2;
  const radius = inner * 0.22;

  function insideRoundedRect(x, y, inset) {
    const min = pad + inset;
    const max = size - pad - inset;
    const r = Math.max(2, radius - inset);
    if (x < min || x > max || y < min || y > max) return false;
    const cx = x < min + r ? min + r : x > max - r ? max - r : x;
    const cy = y < min + r ? min + r : y > max - r ? max - r : y;
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= r * r;
  }

  function setPx(x, y, r, g, b, a) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= size || iy < 0 || iy >= size) return;
    if (!insideRoundedRect(ix, iy, 0)) return;
    const idx = (iy * size + ix) * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  }

  function fillRect(x, y, w, h, color) {
    const [r, g, b, a] = hexToRgba(color);
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.ceil(x + w);
    const y1 = Math.ceil(y + h);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        setPx(px, py, r, g, b, a);
      }
    }
  }

  // Background + subtle neon cyan/blue rim
  const borderWidth = Math.max(2, Math.round(size * 0.025));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!insideRoundedRect(x, y, 0)) continue;
      if (!insideRoundedRect(x, y, borderWidth)) {
        setPx(x, y, 0, 220, 255, 255);
      } else {
        const ny = (y - pad) / inner;
        const bgB = Math.round(18 + ny * 18);
        setPx(x, y, 3, 7, bgB, 255);
      }
    }
  }

  // Stars
  const starCoords = [
    [0.2, 0.22], [0.35, 0.17], [0.64, 0.18], [0.78, 0.27],
    [0.24, 0.42], [0.55, 0.34], [0.81, 0.48], [0.18, 0.62],
  ];
  const starSize = Math.max(1, Math.round(size * 0.014));
  starCoords.forEach(([sx, sy], idx) => {
    fillRect(sx * size, sy * size, starSize, starSize, idx % 2 === 0 ? '#ffffff' : '#9ad9ff');
  });

  // Neon planetary mountain ridge
  for (let x = Math.floor(pad); x <= Math.ceil(size - pad); x++) {
    const nx = (x - pad) / inner;
    const ridgeY =
      size * 0.74 -
      Math.sin(nx * Math.PI * 2.4) * (size * 0.055) -
      Math.cos(nx * Math.PI * 5.2) * (size * 0.024);
    for (let y = Math.floor(ridgeY); y < size - pad; y++) {
      if (y - ridgeY < Math.max(2, size * 0.018)) {
        setPx(x, y, 255, 130, 0, 255);
      } else {
        setPx(x, y, 42, 14, 4, 255);
      }
    }
  }

  // Helper to stamp a sprite from sprites-data.js
  function stampSprite(key, centerX, centerY, pixelScale) {
    const def = SpritesData.SPRITES[key];
    const palette = SpritesData.PALETTES[def.palette];
    const rows = def.grid.length;
    const cols = def.grid[0].length;
    const startX = centerX - (cols * pixelScale) / 2;
    const startY = centerY - (rows * pixelScale) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch = def.grid[r][c];
        if (ch === '.' || ch === ' ' || !palette[ch]) continue;
        fillRect(startX + c * pixelScale, startY + r * pixelScale, pixelScale, pixelScale, palette[ch]);
      }
    }
  }

  // Laser beam
  fillRect(size * 0.56, size * 0.455, size * 0.25, Math.max(2, size * 0.022), '#00f6ff');
  fillRect(size * 0.62, size * 0.46, size * 0.19, Math.max(1, size * 0.012), '#ffffff');

  // Player spacecraft (scaled cleanly)
  const shipScale = Math.max(1, size / 44);
  stampSprite('player_1', size * 0.36, size * 0.46, shipScale);

  // Green Lander on upper-right
  const landerScale = Math.max(1, size / 68);
  stampSprite('lander_0', size * 0.72, size * 0.31, landerScale);

  return buf;
}

function buildIcnsBuffer(entries) {
  // Each entry is { ostype: 4-char string, png: Buffer }
  const chunks = entries.map(({ ostype, png }) => {
    const header = Buffer.alloc(8);
    header.write(ostype, 0, 4, 'ascii');
    header.writeUInt32BE(8 + png.length, 4);
    return Buffer.concat([header, png]);
  });
  const body = Buffer.concat(chunks);
  const fileHeader = Buffer.alloc(8);
  fileHeader.write('icns', 0, 4, 'ascii');
  fileHeader.writeUInt32BE(8 + body.length, 4);
  return Buffer.concat([fileHeader, body]);
}

function main() {
  const outArg = process.argv[2] || path.join(ROOT_DIR, 'macos', 'AppIcon.icns');

  // Standard Apple ICNS PNG OSTypes covering 16x16 through 1024x1024 (512x512@2x)
  const icnsSpecs = [
    ['icp4', 16],
    ['icp5', 32],
    ['ic11', 32],
    ['icp6', 64],
    ['ic12', 64],
    ['ic07', 128],
    ['ic13', 256],
    ['ic08', 256],
    ['ic14', 512],
    ['ic09', 512],
    ['ic10', 1024],
  ];

  const pngCache = new Map();
  function getPng(size) {
    if (!pngCache.has(size)) {
      const rgba = renderBaseIcon(size);
      pngCache.set(size, encodePNG(size, size, rgba));
    }
    return pngCache.get(size);
  }

  if (outArg.endsWith('.icns')) {
    fs.mkdirSync(path.dirname(outArg), { recursive: true });
    const entries = icnsSpecs.map(([ostype, size]) => ({ ostype, png: getPng(size) }));
    fs.writeFileSync(outArg, buildIcnsBuffer(entries));
    console.log(`Generated macOS AppIcon.icns at ${outArg}`);
    return;
  }

  fs.mkdirSync(outArg, { recursive: true });
  const specs = [
    ['icon_16x16.png', 16],
    ['icon_16x16@2x.png', 32],
    ['icon_32x32.png', 32],
    ['icon_32x32@2x.png', 64],
    ['icon_128x128.png', 128],
    ['icon_128x128@2x.png', 256],
    ['icon_256x256.png', 256],
    ['icon_256x256@2x.png', 512],
    ['icon_512x512.png', 512],
    ['icon_512x512@2x.png', 1024],
  ];
  for (const [filename, size] of specs) {
    fs.writeFileSync(path.join(outArg, filename), getPng(size));
  }
  console.log(`Generated macOS iconset PNGs in ${outArg}`);
}

main();
