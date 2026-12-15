(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS || (typeof require === 'function' ? require('./constants') : {});
  const M = Defender.Math || (typeof require === 'function' ? require('./math') : {});

  const WORLD_WIDTH = C.WORLD_WIDTH || 4800;
  const PLAYFIELD_BOTTOM = C.PLAYFIELD_BOTTOM || 594;

  function createTerrain(seed) {
    const rng = M.createRng(seed || 1981);
    const phase1 = rng() * Math.PI * 2;
    const phase2 = rng() * Math.PI * 2;
    const phase3 = rng() * Math.PI * 2;
    const phase4 = rng() * Math.PI * 2;

    const SAMPLES = 240;
    const heights = new Float32Array(SAMPLES);
    const step = WORLD_WIDTH / SAMPLES;
    const baseY = PLAYFIELD_BOTTOM - 38;

    for (let i = 0; i < SAMPLES; i++) {
      const t = (i / SAMPLES) * Math.PI * 2;
      const ridge =
        Math.sin(t * 3 + phase1) * 26 +
        Math.sin(t * 7 + phase2) * 18 +
        Math.cos(t * 13 + phase3) * 11 +
        Math.sin(t * 23 + phase4) * 5;
      // Slight retro jagged quantization
      const quantized = Math.round(ridge / 4) * 4;
      heights[i] = M.clamp(baseY - quantized, PLAYFIELD_BOTTOM - 102, PLAYFIELD_BOTTOM - 14);
    }

    let destroyed = false;

    function getHeightAt(worldX) {
      if (destroyed) return PLAYFIELD_BOTTOM + 20;
      const wx = M.wrapX(worldX, WORLD_WIDTH);
      const fIdx = wx / step;
      const i0 = Math.floor(fIdx) % SAMPLES;
      const i1 = (i0 + 1) % SAMPLES;
      const frac = fIdx - Math.floor(fIdx);
      return heights[i0] + (heights[i1] - heights[i0]) * frac;
    }

    function destroyPlanet() {
      destroyed = true;
    }

    function restorePlanet() {
      destroyed = false;
    }

    function isDestroyed() {
      return destroyed;
    }

    return {
      SAMPLES,
      step,
      heights,
      getHeightAt,
      destroyPlanet,
      restorePlanet,
      isDestroyed,
    };
  }

  Defender.Terrain = {
    createTerrain,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Defender.Terrain;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
