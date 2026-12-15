(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS || (typeof require === 'function' ? require('./constants') : {});
  const M = Defender.Math || (typeof require === 'function' ? require('./math') : {});

  const SCREEN_W = C.SCREEN_W || 960;
  const RADAR_TOP = C.RADAR_TOP || 34;
  const RADAR_HEIGHT = C.RADAR_HEIGHT || 70;
  const PLAYFIELD_TOP = C.PLAYFIELD_TOP || 106;
  const PLAYFIELD_BOTTOM = C.PLAYFIELD_BOTTOM || 594;
  const WORLD_WIDTH = C.WORLD_WIDTH || 4800;

  // Map world coordinates to radar coordinates centered on cameraX
  function worldToRadar(worldX, worldY, cameraX) {
    const dx = M.deltaX(cameraX, worldX, WORLD_WIDTH);
    const rx = SCREEN_W * 0.5 + (dx / WORLD_WIDTH) * SCREEN_W;
    const ny = M.clamp((worldY - PLAYFIELD_TOP) / (PLAYFIELD_BOTTOM - PLAYFIELD_TOP), 0, 1);
    const ry = RADAR_TOP + 5 + ny * (RADAR_HEIGHT - 10);
    return { x: rx, y: ry };
  }

  function renderRadar(ctx, state) {
    const { cameraX, player, terrain, humanoids, enemies, mines, warpIns, time } = state;

    // Scanner background
    ctx.fillStyle = '#040814';
    ctx.fillRect(0, RADAR_TOP, SCREEN_W, RADAR_HEIGHT);

    // Subtle horizontal scanner lines
    ctx.strokeStyle = 'rgba(0, 246, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, RADAR_TOP + RADAR_HEIGHT * 0.5);
    ctx.lineTo(SCREEN_W, RADAR_TOP + RADAR_HEIGHT * 0.5);
    ctx.stroke();

    // Miniature terrain contour across entire wrapped world
    if (terrain && !terrain.isDestroyed()) {
      ctx.strokeStyle = '#ff6a00';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const samples = 160;
      for (let i = 0; i <= samples; i++) {
        const rx = (i / samples) * SCREEN_W;
        const wx = M.wrapX(cameraX + ((i / samples) - 0.5) * WORLD_WIDTH, WORLD_WIDTH);
        const wy = terrain.getHeightAt(wx);
        const pt = worldToRadar(wx, wy, cameraX);
        if (i === 0) ctx.moveTo(rx, pt.y);
        else ctx.lineTo(rx, pt.y);
      }
      ctx.stroke();
    }

    // Center viewport bracket representing visible gameplay area
    const viewW = (SCREEN_W / WORLD_WIDTH) * SCREEN_W;
    const viewLeft = (SCREEN_W - viewW) * 0.5;
    const viewRight = viewLeft + viewW;
    ctx.fillStyle = 'rgba(0, 246, 255, 0.06)';
    ctx.fillRect(viewLeft, RADAR_TOP + 2, viewW, RADAR_HEIGHT - 4);

    ctx.strokeStyle = '#00f6ff';
    ctx.lineWidth = 1.5;
    const bLen = 10;
    ctx.beginPath();
    // Top-left bracket
    ctx.moveTo(viewLeft, RADAR_TOP + 2 + bLen);
    ctx.lineTo(viewLeft, RADAR_TOP + 2);
    ctx.lineTo(viewLeft + bLen, RADAR_TOP + 2);
    // Top-right bracket
    ctx.moveTo(viewRight - bLen, RADAR_TOP + 2);
    ctx.lineTo(viewRight, RADAR_TOP + 2);
    ctx.lineTo(viewRight, RADAR_TOP + 2 + bLen);
    // Bottom-left bracket
    ctx.moveTo(viewLeft, RADAR_TOP + RADAR_HEIGHT - 2 - bLen);
    ctx.lineTo(viewLeft, RADAR_TOP + RADAR_HEIGHT - 2);
    ctx.lineTo(viewLeft + bLen, RADAR_TOP + RADAR_HEIGHT - 2);
    // Bottom-right bracket
    ctx.moveTo(viewRight - bLen, RADAR_TOP + RADAR_HEIGHT - 2);
    ctx.lineTo(viewRight, RADAR_TOP + RADAR_HEIGHT - 2);
    ctx.lineTo(viewRight, RADAR_TOP + RADAR_HEIGHT - 2 - bLen);
    ctx.stroke();

    const blink = Math.floor(time * 10) % 2 === 0;

    // Incoming warp-in formations
    if (warpIns) {
      for (let i = 0; i < warpIns.length; i++) {
        const w = warpIns[i];
        const pt = worldToRadar(w.x, w.y, cameraX);
        ctx.strokeStyle = blink ? '#ffffff' : '#00f6ff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pt.x, RADAR_TOP + 4);
        ctx.lineTo(pt.x, RADAR_TOP + RADAR_HEIGHT - 4);
        ctx.stroke();
      }
    }

    // Mines
    if (mines) {
      ctx.fillStyle = '#ff6b6b';
      for (let i = 0; i < mines.length; i++) {
        const m = mines[i];
        if (!m.alive) continue;
        const pt = worldToRadar(m.x, m.y, cameraX);
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), 2, 2);
      }
    }

    // Living Humanoids
    for (let i = 0; i < humanoids.length; i++) {
      const h = humanoids[i];
      if (h.state === 'DEAD') continue;
      const pt = worldToRadar(h.x, h.y, cameraX);
      if (h.state === 'ABDUCTED' || h.state === 'FALLING') {
        ctx.fillStyle = blink ? '#ffe600' : '#ff2a85';
        ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 3), 3, 6);
      } else {
        ctx.fillStyle = h.state === 'CARRIED' ? '#00f6ff' : '#ff3dc8';
        ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 2), 2, 4);
      }
    }

    // Enemy spacecraft
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive) continue;
      const pt = worldToRadar(e.x, e.y, cameraX);
      const spec = C.ENEMY_SPECS[e.type];
      ctx.fillStyle = spec ? spec.radarColor : '#ffffff';

      if (e.type === 'LANDER') {
        ctx.fillRect(Math.round(pt.x - 2), Math.round(pt.y - 2), 4, 4);
        // Highlight Landers carrying kidnapped humanoids
        if (e.carryingHumanoidId !== null) {
          ctx.strokeStyle = blink ? '#ffe600' : '#ff2a85';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(Math.round(pt.x - 4), Math.round(pt.y - 4), 8, 9);
        }
      } else if (e.type === 'MUTANT') {
        ctx.fillRect(Math.round(pt.x - 2), Math.round(pt.y - 2), 5, 5);
      } else if (e.type === 'BAITER') {
        ctx.fillRect(Math.round(pt.x - 4), Math.round(pt.y - 1), 8, 3);
      } else if (e.type === 'POD') {
        ctx.fillRect(Math.round(pt.x - 3), Math.round(pt.y - 3), 6, 6);
      } else if (e.type === 'BOMBER') {
        ctx.fillRect(Math.round(pt.x - 2), Math.round(pt.y - 2), 5, 5);
      } else {
        // Swarmer
        ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 1), 3, 3);
      }
    }

    // Player spacecraft
    if (player && player.alive) {
      const pt = worldToRadar(player.x, player.y, cameraX);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(pt.x - 3), Math.round(pt.y - 2), 7, 4);
      ctx.fillStyle = '#00f6ff';
      ctx.fillRect(Math.round(pt.x + player.facing * 2), Math.round(pt.y - 1), 3, 2);
    }

    // Scanner borders
    ctx.strokeStyle = '#2d7dff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, RADAR_TOP);
    ctx.lineTo(SCREEN_W, RADAR_TOP);
    ctx.moveTo(0, RADAR_TOP + RADAR_HEIGHT);
    ctx.lineTo(SCREEN_W, RADAR_TOP + RADAR_HEIGHT);
    ctx.stroke();
  }

  Defender.Radar = {
    worldToRadar,
    renderRadar,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Defender.Radar;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
