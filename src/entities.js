(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS || (typeof require === 'function' ? require('./constants') : {});
  const M = Defender.Math || (typeof require === 'function' ? require('./math') : {});

  const WORLD_WIDTH = C.WORLD_WIDTH || 4800;
  const PLAYFIELD_TOP = C.PLAYFIELD_TOP || 106;
  const PLAYFIELD_BOTTOM = C.PLAYFIELD_BOTTOM || 594;

  let nextId = 1;
  function genId() {
    return nextId++;
  }

  function createPlayer(x, y) {
    return {
      x: M.wrapX(x !== undefined ? x : WORLD_WIDTH * 0.5, WORLD_WIDTH),
      y: y !== undefined ? y : (PLAYFIELD_TOP + PLAYFIELD_BOTTOM) * 0.45,
      vx: 0,
      vy: 0,
      facing: 1, // 1 right, -1 left
      thrusting: false,
      fireCooldown: 0,
      invulnTimer: C.PLAYER.RESPAWN_INVULN,
      hyperspaceCooldown: 0,
      hyperspaceFxTimer: 0,
      carryingHumanoidId: null,
      alive: true,
      respawnTimer: 0,
    };
  }

  function createHumanoid(x, terrain) {
    const wx = M.wrapX(x, WORLD_WIDTH);
    const groundY = terrain.getHeightAt(wx);
    return {
      id: genId(),
      x: wx,
      y: groundY - 10,
      vy: 0,
      walkDir: Math.random() > 0.5 ? 1 : -1,
      state: 'WALKING', // WALKING | ABDUCTED | FALLING | CARRIED | DEAD
      abductorId: null,
      fallStartY: 0,
      animTimer: Math.random() * 2,
    };
  }

  function createEnemy(type, x, y, options) {
    const spec = C.ENEMY_SPECS[type];
    const opts = options || {};
    const speedScale = opts.speedScale || 1;
    const aggression = opts.aggression || 1;

    const dir = Math.random() > 0.5 ? 1 : -1;
    return {
      id: genId(),
      type,
      x: M.wrapX(x, WORLD_WIDTH),
      y,
      vx: opts.vx !== undefined ? opts.vx : dir * (spec.patrolSpeed || spec.speedX || 120) * speedScale,
      vy: opts.vy !== undefined ? opts.vy : (Math.random() - 0.5) * 60,
      width: spec.width,
      height: spec.height,
      score: spec.score,
      color: spec.color,
      speedScale,
      aggression,
      state: 'PATROL', // PATROL | DESCENDING | ASCENDING
      targetHumanoidId: null,
      carryingHumanoidId: null,
      fireTimer: (1.0 + Math.random() * 2.2) / aggression,
      mineTimer: type === 'BOMBER' ? 1.4 + Math.random() * 1.5 : 0,
      phase: Math.random() * Math.PI * 2,
      animTimer: Math.random() * 2,
      alive: true,
    };
  }

  function createLaser(x, y, dir, vxInherit) {
    const colors = ['#00f6ff', '#ffffff', '#ff2a85', '#ffe600', '#39ff14'];
    return {
      id: genId(),
      x: M.wrapX(x, WORLD_WIDTH),
      y,
      dir,
      vx: dir * C.PLAYER.LASER_SPEED + (vxInherit || 0) * 0.25,
      length: C.PLAYER.LASER_LENGTH,
      life: C.PLAYER.LASER_LIFE,
      maxLife: C.PLAYER.LASER_LIFE,
      color: colors[Math.floor(Math.random() * colors.length)],
      alive: true,
    };
  }

  function createEnemyBullet(x, y, vx, vy, color) {
    return {
      id: genId(),
      x: M.wrapX(x, WORLD_WIDTH),
      y,
      vx,
      vy,
      life: 2.3,
      color: color || '#ffffff',
      alive: true,
    };
  }

  function createMine(x, y) {
    return {
      id: genId(),
      x: M.wrapX(x, WORLD_WIDTH),
      y,
      life: 12.0,
      maxLife: 12.0,
      width: 14,
      height: 14,
      animTimer: Math.random() * 2,
      alive: true,
    };
  }

  function createWarpIn(type, x, y, delay, options) {
    return {
      id: genId(),
      type,
      x: M.wrapX(x, WORLD_WIDTH),
      y,
      timer: delay || 0.75,
      maxTimer: delay || 0.75,
      options: options || {},
    };
  }

  Defender.Entities = {
    createPlayer,
    createHumanoid,
    createEnemy,
    createLaser,
    createEnemyBullet,
    createMine,
    createWarpIn,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Defender.Entities;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
