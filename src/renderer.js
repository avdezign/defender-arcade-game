(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS;
  const M = Defender.Math;
  const Sprites = Defender.Sprites;
  const Radar = Defender.Radar;

  const SCREEN_W = C.SCREEN_W;
  const SCREEN_H = C.SCREEN_H;
  const PLAYFIELD_TOP = C.PLAYFIELD_TOP;
  const PLAYFIELD_BOTTOM = C.PLAYFIELD_BOTTOM;
  const WORLD_WIDTH = C.WORLD_WIDTH;

  function createRenderer() {
    // Deterministic multi-layer parallax stars
    const rng = M.createRng(198102);
    const stars = [];
    const starColors = ['#ffffff', '#9ad9ff', '#ff99cc', '#ffe680', '#9dffb0'];
    for (let i = 0; i < 110; i++) {
      stars.push({
        x: rng() * WORLD_WIDTH,
        y: PLAYFIELD_TOP + 8 + rng() * (PLAYFIELD_BOTTOM - PLAYFIELD_TOP - 95),
        depth: 0.15 + rng() * 0.45,
        size: rng() > 0.8 ? 2 : 1.5,
        phase: rng() * Math.PI * 2,
        color: starColors[i % starColors.length],
      });
    }

    function renderStars(ctx, cameraX, time) {
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const parallaxCam = M.wrapX(cameraX * s.depth, WORLD_WIDTH);
        const sx = M.worldToScreenX(s.x, parallaxCam, SCREEN_W, WORLD_WIDTH);
        if (sx < -4 || sx > SCREEN_W + 4) continue;
        const twinkle = 0.45 + 0.55 * Math.sin(time * 3.2 + s.phase);
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = s.color;
        ctx.fillRect(Math.round(sx), Math.round(s.y), s.size, s.size);
      }
      ctx.globalAlpha = 1;
    }

    function renderTerrain(ctx, terrain, cameraX) {
      if (!terrain || terrain.isDestroyed()) return;

      const step = 12;
      ctx.save();

      // Dark filled ground with subtle retro grid glow
      ctx.beginPath();
      for (let sx = 0; sx <= SCREEN_W; sx += step) {
        const wx = M.wrapX(cameraX + (sx - SCREEN_W * 0.5), WORLD_WIDTH);
        const wy = terrain.getHeightAt(wx);
        if (sx === 0) ctx.moveTo(sx, wy);
        else ctx.lineTo(sx, wy);
      }
      ctx.lineTo(SCREEN_W, SCREEN_H);
      ctx.lineTo(0, SCREEN_H);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, PLAYFIELD_BOTTOM - 105, 0, SCREEN_H);
      grad.addColorStop(0, 'rgba(255, 106, 0, 0.18)');
      grad.addColorStop(1, 'rgba(25, 8, 2, 0.92)');
      ctx.fillStyle = grad;
      ctx.fill();

      // Bright neon planetary ridge
      ctx.strokeStyle = '#ff7b00';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let sx = 0; sx <= SCREEN_W; sx += step) {
        const wx = M.wrapX(cameraX + (sx - SCREEN_W * 0.5), WORLD_WIDTH);
        const wy = terrain.getHeightAt(wx);
        if (sx === 0) ctx.moveTo(sx, wy);
        else ctx.lineTo(sx, wy);
      }
      ctx.stroke();

      // Subtle vertical surface struts
      ctx.strokeStyle = 'rgba(255, 123, 0, 0.16)';
      ctx.lineWidth = 1;
      const offset = M.wrapX(cameraX, 120);
      for (let sx = -offset; sx <= SCREEN_W; sx += 120) {
        const wx = M.wrapX(cameraX + (sx - SCREEN_W * 0.5), WORLD_WIDTH);
        const wy = terrain.getHeightAt(wx);
        ctx.beginPath();
        ctx.moveTo(sx, wy + 2);
        ctx.lineTo(sx - 18, SCREEN_H);
        ctx.stroke();
      }

      ctx.restore();
    }

    function renderWarpIns(ctx, warpIns, cameraX) {
      for (let i = 0; i < warpIns.length; i++) {
        const w = warpIns[i];
        if (!M.isOnScreen(w.x, cameraX, 40)) continue;
        const sx = M.worldToScreenX(w.x, cameraX);
        const t = 1 - w.timer / w.maxTimer;
        const spread = (1 - t) * 42;
        const spec = C.ENEMY_SPECS[w.type];
        const color = spec ? spec.color : '#00f6ff';

        ctx.save();
        ctx.globalAlpha = 0.35 + t * 0.65;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx - spread, PLAYFIELD_TOP);
        ctx.lineTo(sx, w.y);
        ctx.moveTo(sx + spread, PLAYFIELD_TOP);
        ctx.lineTo(sx, w.y);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(sx - 2), Math.round(w.y - 2), 4, 4);
        ctx.restore();
      }
    }

    function renderHumanoids(ctx, humanoids, cameraX, time) {
      for (let i = 0; i < humanoids.length; i++) {
        const h = humanoids[i];
        if (h.state === 'DEAD') continue;
        if (!M.isOnScreen(h.x, cameraX, 30)) continue;
        const sx = M.worldToScreenX(h.x, cameraX);

        let key = 'humanoid_0';
        if (h.state === 'FALLING' || h.state === 'ABDUCTED') {
          key = Math.floor(time * 12) % 2 === 0 ? 'humanoid_fall' : 'humanoid_0';
        } else {
          key = Math.floor(h.animTimer * 4) % 2 === 0 ? 'humanoid_0' : 'humanoid_1';
        }
        Sprites.drawSprite(ctx, key, sx, h.y, h.walkDir < 0);

        if (h.state === 'ABDUCTED') {
          ctx.strokeStyle = Math.floor(time * 10) % 2 === 0 ? '#ffe600' : '#ff2a85';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, h.y - 12);
          ctx.lineTo(sx, h.y - 20);
          ctx.stroke();
        }
      }
    }

    function renderEnemies(ctx, enemies, cameraX) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.alive) continue;
        if (!M.isOnScreen(e.x, cameraX, 40)) continue;
        const sx = M.worldToScreenX(e.x, cameraX);
        const frame = Math.floor(e.animTimer) % 2;
        const prefix = e.type.toLowerCase();
        const key = `${prefix}_${frame}`;
        Sprites.drawSprite(ctx, key, sx, e.y, e.vx < 0);
      }
    }

    function renderMines(ctx, mines, cameraX) {
      for (let i = 0; i < mines.length; i++) {
        const m = mines[i];
        if (!m.alive) continue;
        if (!M.isOnScreen(m.x, cameraX, 24)) continue;
        const sx = M.worldToScreenX(m.x, cameraX);
        const frame = Math.floor(m.animTimer * 6) % 2;
        Sprites.drawSprite(ctx, `mine_${frame}`, sx, m.y, false);
      }
    }

    function renderPlayer(ctx, player, cameraX, time) {
      if (!player || !player.alive) return;
      if (player.invulnTimer > 0 && Math.floor(time * 20) % 2 === 0) return;

      const sx = M.worldToScreenX(player.x, cameraX);
      const key = player.thrusting ? 'player_1' : 'player_0';
      const flip = player.facing < 0;

      // Hyperspace arrival / departure glow
      if (player.hyperspaceFxTimer > 0) {
        const ratio = player.hyperspaceFxTimer / 0.45;
        ctx.save();
        ctx.strokeStyle = '#00f6ff';
        ctx.lineWidth = 2;
        ctx.globalAlpha = ratio;
        ctx.beginPath();
        ctx.arc(sx, player.y, (1 - ratio) * 48 + 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      Sprites.drawSprite(ctx, key, sx, player.y, flip);

      // Animated engine plume
      if (player.thrusting) {
        const tailX = sx - player.facing * 20;
        const flameLen = 10 + Math.random() * 14;
        ctx.fillStyle = Math.random() > 0.4 ? '#ffe600' : '#ff6a00';
        ctx.beginPath();
        ctx.moveTo(tailX, player.y - 4);
        ctx.lineTo(tailX - player.facing * flameLen, player.y);
        ctx.lineTo(tailX, player.y + 4);
        ctx.closePath();
        ctx.fill();
      }
    }

    function renderLasers(ctx, lasers, cameraX) {
      for (let i = 0; i < lasers.length; i++) {
        const l = lasers[i];
        if (!l.alive) continue;
        if (!M.isOnScreen(l.x, cameraX, 110)) continue;
        const sx = M.worldToScreenX(l.x, cameraX);
        const tailX = sx - l.dir * l.length;

        // Multi-segment classic Defender rainbow-neon streak
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(Math.min(sx, tailX + l.dir * l.length * 0.45)), Math.round(l.y - 1.5), Math.round(l.length * 0.55), 3);

        ctx.fillStyle = l.color;
        ctx.fillRect(Math.round(Math.min(sx, tailX)), Math.round(l.y - 1), Math.round(l.length), 2);
      }
    }

    function renderEnemyBullets(ctx, bullets, cameraX) {
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (!b.alive) continue;
        if (!M.isOnScreen(b.x, cameraX, 20)) continue;
        const sx = M.worldToScreenX(b.x, cameraX);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(sx - 2), Math.round(b.y - 2), 4, 4);
        ctx.fillStyle = b.color;
        ctx.fillRect(Math.round(sx - 3), Math.round(b.y - 1), 6, 2);
      }
    }

    function renderParticles(ctx, particleSys, cameraX) {
      const { particles, shockwaves, floatingTexts } = particleSys;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!M.isOnScreen(p.x, cameraX, 20)) continue;
        const sx = M.worldToScreenX(p.x, cameraX);
        ctx.globalAlpha = M.clamp(p.life / p.maxLife, 0, 1);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(sx - p.size * 0.5), Math.round(p.y - p.size * 0.5), p.size, p.size);
      }
      ctx.globalAlpha = 1;

      for (let i = 0; i < shockwaves.length; i++) {
        const s = shockwaves[i];
        if (!M.isOnScreen(s.x, cameraX, s.maxRadius)) continue;
        const sx = M.worldToScreenX(s.x, cameraX);
        ctx.save();
        ctx.globalAlpha = M.clamp(s.life / s.maxLife, 0, 1);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.lineWidth;
        ctx.beginPath();
        ctx.arc(sx, s.y, s.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = 0; i < floatingTexts.length; i++) {
        const f = floatingTexts[i];
        if (!M.isOnScreen(f.x, cameraX, 80)) continue;
        const sx = M.worldToScreenX(f.x, cameraX);
        ctx.save();
        ctx.globalAlpha = M.clamp(f.life / f.maxLife + 0.15, 0, 1);
        Sprites.drawPixelText(ctx, f.text, sx, f.y, 2, f.color, 'center');
        ctx.restore();
      }
    }

    function renderHud(ctx, state) {
      // Top telemetry bar background
      ctx.fillStyle = '#050916';
      ctx.fillRect(0, 0, SCREEN_W, C.HUD_HEIGHT);

      // Score (left)
      Sprites.drawPixelText(ctx, 'SCORE', 14, 5, 1.5, '#7c93c3', 'left');
      Sprites.drawPixelText(ctx, String(state.score).padStart(7, '0'), 14, 16, 2, '#00f6ff', 'left');

      // Lives icons
      const maxLifeIcons = Math.min(state.lives, 10);
      for (let i = 0; i < maxLifeIcons; i++) {
        Sprites.drawSprite(ctx, 'hud_life', 146 + i * 16, 17, false);
      }
      if (state.lives > 10) {
        Sprites.drawPixelText(ctx, `+${state.lives - 10}`, 146 + 10 * 16, 12, 1.5, '#00f6ff', 'left');
      }

      // Smart Bombs
      Sprites.drawPixelText(ctx, 'BOMBS', 354, 5, 1.5, '#7c93c3', 'left');
      const shownBombs = Math.min(state.smartBombs, 5);
      for (let i = 0; i < shownBombs; i++) {
        Sprites.drawSprite(ctx, 'hud_bomb', 362 + i * 16, 23, false);
      }
      if (state.smartBombs > 5) {
        Sprites.drawPixelText(ctx, `x${state.smartBombs}`, 446, 16, 2, '#ffe600', 'left');
      } else if (state.smartBombs === 0) {
        Sprites.drawPixelText(ctx, 'NONE', 354, 17, 1.5, '#ff3b30', 'left');
      }

      // Hyperspace charges
      Sprites.drawPixelText(ctx, 'HYPER', 476, 5, 1.5, '#7c93c3', 'left');
      const hyperColor = state.hyperspaceCharges > 0 ? '#39ff14' : '#ff3b30';
      Sprites.drawPixelText(ctx, `${state.hyperspaceCharges}`, 492, 17, 2, hyperColor, 'center');

      // Humanoids alive
      const aliveHums = state.getLivingHumanoidCount();
      Sprites.drawPixelText(ctx, 'HUMANS', 546, 5, 1.5, '#7c93c3', 'left');
      Sprites.drawPixelText(ctx, `${aliveHums}/10`, 546, 17, 2, aliveHums > 0 ? '#ff3dc8' : '#ff3b30', 'left');

      // Wave
      Sprites.drawPixelText(ctx, 'WAVE', 666, 5, 1.5, '#7c93c3', 'left');
      Sprites.drawPixelText(ctx, String(state.wave).padStart(2, '0'), 666, 17, 2, '#ffe600', 'left');

      // Remaining wave foes
      const remainingFoes = state.getRemainingWaveEnemiesCount ? state.getRemainingWaveEnemiesCount() : 0;
      Sprites.drawPixelText(ctx, 'FOES', 740, 5, 1.5, '#7c93c3', 'left');
      Sprites.drawPixelText(ctx, String(remainingFoes).padStart(2, '0'), 740, 17, 2, remainingFoes > 0 ? '#39ff14' : '#00f6ff', 'left');

      // High Score (right)
      Sprites.drawPixelText(ctx, 'HIGH SCORE', SCREEN_W - 14, 5, 1.5, '#7c93c3', 'right');
      Sprites.drawPixelText(ctx, String(state.highScore).padStart(7, '0'), SCREEN_W - 14, 16, 2, '#ff2a85', 'right');
    }

    function renderWaveClearOverlay(ctx, state) {
      if (state.phase !== 'WAVE_CLEAR') return;
      const alive = state.getLivingHumanoidCount();
      const bonusEach = C.getSurvivalBonusPerHumanoid(state.wave);
      const totalBonus = alive * bonusEach;

      ctx.save();
      ctx.fillStyle = 'rgba(4, 8, 22, 0.84)';
      ctx.fillRect(SCREEN_W * 0.5 - 230, 175, 460, 220);
      ctx.strokeStyle = '#00f6ff';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(SCREEN_W * 0.5 - 230, 175, 460, 220);

      Sprites.drawPixelText(ctx, `ATTACK WAVE ${state.wave} COMPLETED`, SCREEN_W * 0.5, 200, 2.5, '#ffe600', 'center');
      Sprites.drawPixelText(ctx, `SURVIVING HUMANOIDS: ${alive}`, SCREEN_W * 0.5, 248, 2, '#ff3dc8', 'center');

      // Draw surviving humanoid icons
      const rowWidth = Math.max(0, (alive - 1) * 24);
      const startX = SCREEN_W * 0.5 - rowWidth * 0.5;
      for (let i = 0; i < alive; i++) {
        Sprites.drawSprite(ctx, 'humanoid_0', startX + i * 24, 290, false);
      }

      Sprites.drawPixelText(ctx, `BONUS: ${alive} x ${bonusEach} = ${totalBonus}`, SCREEN_W * 0.5, 326, 2, '#39ff14', 'center');
      Sprites.drawPixelText(ctx, `PREPARE FOR WAVE ${state.wave + 1}`, SCREEN_W * 0.5, 362, 2, '#00f6ff', 'center');
      ctx.restore();
    }

    function render(ctx, state) {
      // Pure black space background
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

      // Smart Bomb screen flash
      if (state.smartBombFlash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${M.clamp(state.smartBombFlash * 0.85, 0, 0.85)})`;
        ctx.fillRect(0, PLAYFIELD_TOP, SCREEN_W, PLAYFIELD_BOTTOM - PLAYFIELD_TOP);
      }

      // Clip gameplay rendering below radar
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, PLAYFIELD_TOP, SCREEN_W, SCREEN_H - PLAYFIELD_TOP);
      ctx.clip();

      renderStars(ctx, state.cameraX, state.time);
      renderTerrain(ctx, state.terrain, state.cameraX);
      renderWarpIns(ctx, state.warpIns, state.cameraX);
      renderMines(ctx, state.mines, state.cameraX);
      renderHumanoids(ctx, state.humanoids, state.cameraX, state.time);
      renderEnemies(ctx, state.enemies, state.cameraX);
      renderLasers(ctx, state.lasers, state.cameraX);
      renderEnemyBullets(ctx, state.enemyBullets, state.cameraX);
      if (state.phase !== 'TITLE') {
        renderPlayer(ctx, state.player, state.cameraX, state.time);
      }
      renderParticles(ctx, state.particles, state.cameraX);

      // Planet destroyed alert banner
      if (state.planetAlertTimer > 0) {
        Sprites.drawPixelText(ctx, 'PLANET DESTROYED! MUTANT SWARM!', SCREEN_W * 0.5, 132, 2.5, '#ff3b30', 'center');
      } else if (
        state.phase === 'PLAYING' &&
        state.getRemainingWaveEnemiesCount &&
        state.getRemainingWaveEnemiesCount() === 0 &&
        state.player &&
        state.player.carryingHumanoidId !== null
      ) {
        Sprites.drawPixelText(ctx, 'LAND HUMANOID TO CLEAR WAVE!', SCREEN_W * 0.5, 132, 2, '#39ff14', 'center');
      } else if (state.baiterAlertTimer > 0) {
        Sprites.drawPixelText(ctx, 'WARNING: BAITER APPROACHING!', SCREEN_W * 0.5, 132, 2, '#00f6ff', 'center');
      } else if (state.waveBannerTimer > 0 && state.phase === 'PLAYING') {
        Sprites.drawPixelText(ctx, `WAVE ${state.wave}`, SCREEN_W * 0.5, 136, 3, '#ffe600', 'center');
      }

      renderWaveClearOverlay(ctx, state);
      ctx.restore();

      // Top HUD & full-width radar
      renderHud(ctx, state);
      Radar.renderRadar(ctx, state);
    }

    return {
      render,
    };
  }

  Defender.Renderer = {
    createRenderer,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
