(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const Data = Defender.SpritesData || {};

  const cache = new Map();

  function buildSpriteCanvas(def, flipX) {
    if (typeof document === 'undefined') return null;
    const palette = (Data.PALETTES && Data.PALETTES[def.palette]) || {};
    const grid = def.grid;
    const scale = def.scale || 2;
    const rows = grid.length;
    const cols = grid[0].length;

    const canvas = document.createElement('canvas');
    canvas.width = cols * scale;
    canvas.height = rows * scale;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    for (let r = 0; r < rows; r++) {
      const line = grid[r];
      for (let c = 0; c < cols; c++) {
        const ch = line[c];
        if (ch === '.' || ch === ' ') continue;
        const color = palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        const drawCol = flipX ? cols - 1 - c : c;
        ctx.fillRect(drawCol * scale, r * scale, scale, scale);
      }
    }
    return canvas;
  }

  function getSprite(key, flipX) {
    const def = Data.SPRITES && Data.SPRITES[key];
    if (!def) return null;
    const cacheKey = `${key}:${flipX ? 'L' : 'R'}`;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const canvas = buildSpriteCanvas(def, !!flipX);
    cache.set(cacheKey, canvas);
    return canvas;
  }

  function drawSprite(ctx, key, centerX, centerY, flipX) {
    const img = getSprite(key, flipX);
    if (!img) return;
    ctx.drawImage(
      img,
      Math.round(centerX - img.width * 0.5),
      Math.round(centerY - img.height * 0.5)
    );
  }

  function drawPixelText(ctx, text, x, y, scale, color, align) {
    const glyphs = Data.FONT_5X7;
    if (!glyphs) return;
    const str = String(text);
    const s = scale || 2;
    const charW = 5 * s;
    const spacing = 1 * s;
    const totalW = str.length > 0 ? str.length * (charW + spacing) - spacing : 0;

    let startX = x;
    if (align === 'center') startX = x - totalW * 0.5;
    else if (align === 'right') startX = x - totalW;

    ctx.fillStyle = color || '#ffffff';
    let cursorX = Math.round(startX);
    const baseY = Math.round(y);

    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const glyph = glyphs[ch] || glyphs[ch.toUpperCase()] || glyphs[' '];
      if (glyph) {
        for (let r = 0; r < 7; r++) {
          const row = glyph[r];
          for (let c = 0; c < 5; c++) {
            if (row[c] === '1') {
              ctx.fillRect(cursorX + c * s, baseY + r * s, s, s);
            }
          }
        }
      }
      cursorX += charW + spacing;
    }
  }

  Defender.Sprites = {
    getSprite,
    drawSprite,
    drawPixelText,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
