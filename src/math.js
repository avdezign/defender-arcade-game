(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS || (typeof require === 'function' ? require('./constants') : {});
  const WORLD_WIDTH = C.WORLD_WIDTH || 4800;
  const SCREEN_W = C.SCREEN_W || 960;

  function wrapX(x, worldWidth) {
    const w = worldWidth || WORLD_WIDTH;
    const r = x % w;
    return r < 0 ? r + w : r;
  }

  function deltaX(fromX, toX, worldWidth) {
    const w = worldWidth || WORLD_WIDTH;
    const half = w * 0.5;
    let dx = wrapX(toX, w) - wrapX(fromX, w);
    if (dx > half) dx -= w;
    else if (dx < -half) dx += w;
    return dx;
  }

  function worldToScreenX(worldX, cameraX, screenW, worldWidth) {
    const sw = screenW || SCREEN_W;
    return sw * 0.5 + deltaX(cameraX, worldX, worldWidth);
  }

  function isOnScreen(worldX, cameraX, margin, screenW, worldWidth) {
    const sw = screenW || SCREEN_W;
    const m = margin || 0;
    return Math.abs(deltaX(cameraX, worldX, worldWidth)) <= sw * 0.5 + m;
  }

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function rectsOverlapWrap(ax, ay, aw, ah, bx, by, bw, bh, worldWidth) {
    const dx = Math.abs(deltaX(ax, bx, worldWidth));
    const dy = Math.abs(ay - by);
    return dx < (aw + bw) * 0.5 && dy < (ah + bh) * 0.5;
  }

  function createRng(seed) {
    let s = (seed >>> 0) || 1337;
    return function next() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  Defender.Math = {
    wrapX,
    deltaX,
    worldToScreenX,
    isOnScreen,
    clamp,
    lerp,
    rectsOverlapWrap,
    createRng,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Defender.Math;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
