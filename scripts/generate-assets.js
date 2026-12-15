#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT_DIR = path.resolve(__dirname, '..');
const SPRITES_OUT = path.join(ROOT_DIR, 'assets', 'sprites');
const AUDIO_OUT = path.join(ROOT_DIR, 'assets', 'audio');

const SpritesData = require(path.join(ROOT_DIR, 'src', 'sprites-data.js'));

fs.mkdirSync(SPRITES_OUT, { recursive: true });
fs.mkdirSync(AUDIO_OUT, { recursive: true });

// ---- Pure-Node PNG Encoder ----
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
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw);

  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hexToRgba(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
    255,
  ];
}

function renderSpritePixels(def, scaleOverride) {
  const palette = SpritesData.PALETTES[def.palette] || {};
  const grid = def.grid;
  const scale = scaleOverride || def.scale || 2;
  const rows = grid.length;
  const cols = grid[0].length;
  const w = cols * scale;
  const h = rows * scale;
  const rgba = Buffer.alloc(w * h * 4);

  for (let r = 0; r < rows; r++) {
    const line = grid[r];
    for (let c = 0; c < cols; c++) {
      const ch = line[c];
      if (ch === '.' || ch === ' ' || !palette[ch]) continue;
      const [cr, cg, cb, ca] = hexToRgba(palette[ch]);
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const px = c * scale + sx;
          const py = r * scale + sy;
          const idx = (py * w + px) * 4;
          rgba[idx] = cr;
          rgba[idx + 1] = cg;
          rgba[idx + 2] = cb;
          rgba[idx + 3] = ca;
        }
      }
    }
  }
  return { w, h, rgba };
}

function generateSpriteAssets() {
  const groups = {
    player: ['player_0', 'player_1'],
    humanoid: ['humanoid_0', 'humanoid_1', 'humanoid_fall'],
    lander: ['lander_0', 'lander_1'],
    mutant: ['mutant_0', 'mutant_1'],
    baiter: ['baiter_0', 'baiter_1'],
    bomber: ['bomber_0', 'bomber_1'],
    mine: ['mine_0', 'mine_1'],
    pod: ['pod_0', 'pod_1'],
    swarmer: ['swarmer_0', 'swarmer_1'],
  };

  const sheetRows = [];
  let maxRowW = 0;
  let totalH = 4;

  Object.keys(groups).forEach((name) => {
    const keys = groups[name];
    const frames = keys.map((k) => renderSpritePixels(SpritesData.SPRITES[k], 4));
    const pad = 4;
    const w = frames.reduce((acc, f) => acc + f.w + pad, pad);
    const h = Math.max(...frames.map((f) => f.h)) + pad * 2;
    const buf = Buffer.alloc(w * h * 4);

    let cx = pad;
    frames.forEach((f) => {
      for (let y = 0; y < f.h; y++) {
        f.rgba.copy(buf, ((pad + y) * w + cx) * 4, y * f.w * 4, (y + 1) * f.w * 4);
      }
      cx += f.w + pad;
    });

    fs.writeFileSync(path.join(SPRITES_OUT, `${name}.png`), encodePNG(w, h, buf));
    sheetRows.push({ w, h, buf });
    if (w > maxRowW) maxRowW = w;
    totalH += h + 2;
  });

  // Combined spritesheet.png
  const sheetBuf = Buffer.alloc(maxRowW * totalH * 4);
  let cy = 2;
  sheetRows.forEach((row) => {
    for (let y = 0; y < row.h; y++) {
      row.buf.copy(sheetBuf, ((cy + y) * maxRowW + 2) * 4, y * row.w * 4, (y + 1) * row.w * 4);
    }
    cy += row.h + 2;
  });
  fs.writeFileSync(path.join(SPRITES_OUT, 'spritesheet.png'), encodePNG(maxRowW, totalH, sheetBuf));
}

// ---- Pure-Node 16-bit PCM WAV Synthesizer ----
const SAMPLE_RATE = 22050;

function writeWav(filename, samples) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM fmt chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(AUDIO_OUT, filename), buf);
}

function synthSweep(duration, fStart, fEnd, waveFn, amp) {
  const n = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const freq = fStart * Math.pow(fEnd / fStart, t);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.min(1, i / (SAMPLE_RATE * 0.008)) * (1 - t);
    out[i] = waveFn(phase) * env * (amp || 0.4);
  }
  return out;
}

const saw = (p) => ((p / Math.PI) % 2) - 1;
const sq = (p) => (Math.sin(p) >= 0 ? 1 : -1);
const sine = (p) => Math.sin(p);
const tri = (p) => 2 * Math.abs(((p / Math.PI) % 2) - 1) - 1;

function synthNoise(duration, cutoffDecay, amp) {
  const n = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const alpha = Math.max(0.03, cutoffDecay * (1 - t * 0.85));
    const white = Math.random() * 2 - 1;
    lp += alpha * (white - lp);
    out[i] = lp * (1 - t) * (amp || 0.5);
  }
  return out;
}

function synthNotes(notes, noteDur, waveFn, amp) {
  const stepN = Math.floor(SAMPLE_RATE * noteDur);
  const out = new Float32Array(notes.length * stepN);
  notes.forEach((freq, idx) => {
    let phase = 0;
    for (let i = 0; i < stepN; i++) {
      const t = i / stepN;
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const env = Math.min(1, i / 120) * (1 - t * 0.8);
      out[idx * stepN + i] = waveFn(phase) * env * (amp || 0.35);
    }
  });
  return out;
}

function generateAudioAssets() {
  writeWav('laser.wav', synthSweep(0.12, 1420, 210, saw, 0.35));
  writeWav('thrust.wav', synthNoise(0.6, 0.14, 0.45));
  writeWav('player_explosion.wav', synthNoise(0.8, 0.25, 0.65));
  writeWav('alien_explosion.wav', synthNoise(0.28, 0.32, 0.5));
  writeWav('humanoid_rescue.wav', synthNotes([523.25, 659.25, 783.99, 1046.5], 0.085, tri, 0.4));
  writeWav('humanoid_abduction.wav', synthNotes([380, 760, 420, 880], 0.09, sq, 0.3));
  writeWav('smart_bomb.wav', synthNoise(0.9, 0.45, 0.7));
  writeWav('hyperspace.wav', synthSweep(0.24, 180, 1480, sine, 0.4));
  writeWav('wave_complete.wav', synthNotes([392, 493.88, 587.33, 783.99, 987.77, 1174.66], 0.09, tri, 0.4));
  writeWav('game_over.wav', synthNotes([392, 349.23, 311.13, 261.63, 196], 0.2, saw, 0.35));

  // Original 4-bar retro electronic arcade loop
  const bassNotes = [55, 55, 65.41, 55, 73.42, 73.42, 82.41, 73.42, 49, 49, 55, 65.41, 61.74, 55, 49, 65.41];
  const arpNotes = [220, 261.63, 329.63, 440, 293.66, 349.23, 440, 587.33, 196, 246.94, 293.66, 392, 246.94, 329.63, 392, 493.88];
  const stepDur = 60 / 136 / 2;
  const stepN = Math.floor(SAMPLE_RATE * stepDur);
  const track = new Float32Array(bassNotes.length * stepN);

  for (let s = 0; s < bassNotes.length; s++) {
    let bp = 0;
    let ap = 0;
    for (let i = 0; i < stepN; i++) {
      const t = i / stepN;
      bp += (2 * Math.PI * bassNotes[s]) / SAMPLE_RATE;
      ap += (2 * Math.PI * arpNotes[s]) / SAMPLE_RATE;
      const env = 1 - t * 0.7;
      track[s * stepN + i] = (saw(bp) * 0.25 + sq(ap) * 0.12) * env;
    }
  }
  writeWav('soundtrack.wav', track);
}

generateSpriteAssets();
generateAudioAssets();
console.log('Generated sprite PNGs in assets/sprites/ and audio WAVs in assets/audio/.');
