(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS || (typeof require === 'function' ? require('./constants') : {});
  const M = Defender.Math || (typeof require === 'function' ? require('./math') : {});
  const TerrainMod = Defender.Terrain || (typeof require === 'function' ? require('./terrain') : {});
  const ParticlesMod = Defender.Particles || (typeof require === 'function' ? require('./particles') : {});
  const E = Defender.Entities || (typeof require === 'function' ? require('./entities') : {});
  const AI = Defender.AI || (typeof require === 'function' ? require('./ai') : {});

  const WORLD_WIDTH = C.WORLD_WIDTH || 4800;
  const SCREEN_W = C.SCREEN_W || 960;
  const PLAYFIELD_TOP = C.PLAYFIELD_TOP || 106;
  const PLAYFIELD_BOTTOM = C.PLAYFIELD_BOTTOM || 594;

  function createGame(deps) {
    const audio = (deps && deps.audio) || null;
    const storage = (deps && deps.storage) || Defender.Storage || null;
    const callbacks = (deps && deps.callbacks) || {};

    const particles = ParticlesMod.createParticleSystem();
    let terrain = TerrainMod.createTerrain(1981);

    const state = {
      phase: 'TITLE', // TITLE | PLAYING | WAVE_CLEAR | PAUSED | GAME_OVER
      time: 0,
      score: 0,
      highScore: storage ? storage.getTopScore() : 0,
      lives: C.PLAYER.STARTING_LIVES,
      smartBombs: C.PLAYER.STARTING_BOMBS,
      hyperspaceCharges: C.PLAYER.HYPERSPACE_CHARGES_PER_WAVE,
      wave: 1,
      wavesCompleted: 0,
      humanoidsRescued: 0,
      enemiesDestroyed: 0,
      nextExtraLifeScore: C.REWARDS.EXTRA_LIFE_INTERVAL,
      nextExtraBombScore: C.REWARDS.EXTRA_BOMB_INTERVAL,
      cameraX: WORLD_WIDTH * 0.5,
      cameraLead: C.PLAYER.CAMERA_LEAD,
      player: E.createPlayer(WORLD_WIDTH * 0.5, 320),
      humanoids: [],
      enemies: [],
      lasers: [],
      enemyBullets: [],
      mines: [],
      warpIns: [],
      terrain,
      particles,
      waveConfig: C.getWaveConfig(1),
      waveElapsed: 0,
      nextBaiterTime: 48,
      waveClearTimer: 0,
      waveBannerTimer: 0,
      baiterAlertTimer: 0,
      planetAlertTimer: 0,
      smartBombFlash: 0,
      pendingWaves: [],
      nextSpawnGroupTimer: 0,
      getLivingHumanoidCount,
      getRemainingWaveEnemiesCount,
    };

    function getLivingHumanoidCount() {
      let count = 0;
      for (let i = 0; i < state.humanoids.length; i++) {
        if (state.humanoids[i].state !== 'DEAD') count++;
      }
      return count;
    }

    function getRemainingWaveEnemiesCount() {
      let count = 0;
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (e.alive && e.type !== 'BAITER') count++;
      }
      for (let i = 0; i < state.warpIns.length; i++) {
        if (state.warpIns[i].type !== 'BAITER') count++;
      }
      for (let i = 0; i < state.pendingWaves.length; i++) {
        count += state.pendingWaves[i].count;
      }
      return count;
    }

    function findHumanoidById(id) {
      if (id === null || id === undefined) return null;
      for (let i = 0; i < state.humanoids.length; i++) {
        if (state.humanoids[i].id === id) return state.humanoids[i];
      }
      return null;
    }

    function setPhase(nextPhase) {
      state.phase = nextPhase;
      if (callbacks.onPhaseChange) callbacks.onPhaseChange(nextPhase, state);
    }

    function addScore(points, worldX, worldY, label) {
      if (points <= 0) return;
      state.score += points;
      if (state.score > state.highScore) {
        state.highScore = state.score;
      }

      if (worldX !== undefined && worldY !== undefined) {
        particles.spawnFloatingText(worldX, worldY, label || `+${points}`, '#ffe600', 0.95);
      }

      // Award extra ship every 2,000 points
      while (state.score >= state.nextExtraLifeScore) {
        state.lives++;
        state.nextExtraLifeScore += C.REWARDS.EXTRA_LIFE_INTERVAL;
        if (audio && audio.playExtraLife) audio.playExtraLife();
        particles.spawnFloatingText(state.player.x, state.player.y - 26, '+1 SHIP!', '#00f6ff', 1.4);
      }

      // Award extra Smart Bomb every 10,000 points
      while (state.score >= state.nextExtraBombScore) {
        state.smartBombs++;
        state.nextExtraBombScore += C.REWARDS.EXTRA_BOMB_INTERVAL;
        particles.spawnFloatingText(state.player.x, state.player.y - 44, '+1 SMART BOMB!', '#ffe600', 1.5);
      }
    }

    function spawnInitialHumanoids() {
      state.humanoids = [];
      const count = C.HUMANOID.COUNT;
      for (let i = 0; i < count; i++) {
        const hx = ((i + 0.5) / count) * WORLD_WIDTH + (Math.random() - 0.5) * 140;
        state.humanoids.push(E.createHumanoid(hx, state.terrain));
      }
    }

    function randomSpawnX(minDistFromPlayer) {
      const minD = minDistFromPlayer || 380;
      for (let attempt = 0; attempt < 12; attempt++) {
        const x = Math.random() * WORLD_WIDTH;
        if (Math.abs(M.deltaX(state.player.x, x, WORLD_WIDTH)) >= minD) {
          return x;
        }
      }
      return M.wrapX(state.player.x + WORLD_WIDTH * 0.5, WORLD_WIDTH);
    }

    function scheduleWaveEntities(waveNum) {
      const cfg = C.getWaveConfig(waveNum);
      state.waveConfig = cfg;
      state.waveElapsed = 0;
      state.nextBaiterTime = cfg.baiterDelay;
      state.waveBannerTimer = 2.4;
      state.enemies = [];
      state.enemyBullets = [];
      state.mines = [];
      state.lasers = [];
      state.warpIns = [];
      state.pendingWaves = [];

      const opts = { speedScale: cfg.speedScale, aggression: cfg.aggression };

      // Immediate initial batch of Landers + Bombers/Pods
      const initialLanders = Math.min(cfg.landers, 6);
      for (let i = 0; i < initialLanders; i++) {
        const x = randomSpawnX(360);
        const y = PLAYFIELD_TOP + 35 + Math.random() * 140;
        state.warpIns.push(E.createWarpIn('LANDER', x, y, 0.5 + i * 0.08, opts));
      }

      for (let i = 0; i < cfg.bombers; i++) {
        const x = randomSpawnX(440);
        const y = PLAYFIELD_TOP + 80 + Math.random() * 200;
        state.warpIns.push(E.createWarpIn('BOMBER', x, y, 0.8 + i * 0.15, opts));
      }

      for (let i = 0; i < cfg.pods; i++) {
        const x = randomSpawnX(480);
        const y = PLAYFIELD_TOP + 70 + Math.random() * 180;
        state.warpIns.push(E.createWarpIn('POD', x, y, 1.0 + i * 0.15, opts));
      }

      for (let i = 0; i < cfg.swarmers; i++) {
        const x = randomSpawnX(420);
        const y = PLAYFIELD_TOP + 60 + Math.random() * 180;
        state.warpIns.push(E.createWarpIn('SWARMER', x, y, 1.1 + i * 0.1, opts));
      }

      // Queue remaining Landers in reinforcing waves
      let remaining = cfg.landers - initialLanders;
      while (remaining > 0) {
        const batch = Math.min(remaining, 4 + Math.floor(waveNum / 2));
        state.pendingWaves.push({ count: batch, type: 'LANDER', opts });
        remaining -= batch;
      }
      state.nextSpawnGroupTimer = cfg.spawnInterval;
    }

    function initAttractMode() {
      state.terrain = TerrainMod.createTerrain(1981);
      terrain = state.terrain;
      particles.clear();
      spawnInitialHumanoids();
      state.enemies = [];
      state.lasers = [];
      state.enemyBullets = [];
      state.mines = [];
      state.warpIns = [];
      state.cameraX = WORLD_WIDTH * 0.5;
      state.player = E.createPlayer(WORLD_WIDTH * 0.5, 300);

      const types = ['LANDER', 'LANDER', 'LANDER', 'BOMBER', 'POD', 'MUTANT', 'BAITER', 'SWARMER'];
      for (let i = 0; i < 18; i++) {
        const type = types[i % types.length];
        state.enemies.push(
          E.createEnemy(type, (i / 18) * WORLD_WIDTH, PLAYFIELD_TOP + 50 + (i % 5) * 65, {
            speedScale: 1,
            aggression: 0.7,
          })
        );
      }
      setPhase('TITLE');
    }

    function startNewGame() {
      state.terrain = TerrainMod.createTerrain(Date.now() & 0xffff);
      terrain = state.terrain;
      particles.clear();

      state.time = 0;
      state.score = 0;
      state.highScore = storage ? storage.getTopScore() : state.highScore;
      state.lives = C.PLAYER.STARTING_LIVES;
      state.smartBombs = C.PLAYER.STARTING_BOMBS;
      state.hyperspaceCharges = C.PLAYER.HYPERSPACE_CHARGES_PER_WAVE;
      state.wave = 1;
      state.wavesCompleted = 0;
      state.humanoidsRescued = 0;
      state.enemiesDestroyed = 0;
      state.nextExtraLifeScore = C.REWARDS.EXTRA_LIFE_INTERVAL;
      state.nextExtraBombScore = C.REWARDS.EXTRA_BOMB_INTERVAL;
      state.smartBombFlash = 0;
      state.baiterAlertTimer = 0;
      state.planetAlertTimer = 0;

      state.player = E.createPlayer(WORLD_WIDTH * 0.5, (PLAYFIELD_TOP + PLAYFIELD_BOTTOM) * 0.45);
      state.cameraLead = C.PLAYER.CAMERA_LEAD;
      state.cameraX = M.wrapX(state.player.x + state.cameraLead, WORLD_WIDTH);

      spawnInitialHumanoids();
      scheduleWaveEntities(1);
      setPhase('PLAYING');

      if (audio) {
        audio.unlock();
        audio.startMusic();
      }
    }

    function pauseGame() {
      if (state.phase !== 'PLAYING') return;
      if (audio) {
        audio.stopThrust();
        audio.pauseMusic();
      }
      setPhase('PAUSED');
    }

    function resumeGame() {
      if (state.phase !== 'PAUSED') return;
      if (audio) audio.resumeMusic();
      setPhase('PLAYING');
    }

    function returnToTitle() {
      if (audio) {
        audio.stopThrust();
        audio.stopMusic();
      }
      initAttractMode();
    }

    function releaseHumanoidFromAbductor(enemy) {
      if (enemy.carryingHumanoidId === null) return;
      const h = findHumanoidById(enemy.carryingHumanoidId);
      enemy.carryingHumanoidId = null;
      if (h && h.state === 'ABDUCTED') {
        h.state = 'FALLING';
        h.abductorId = null;
        h.vy = 0;
        h.fallStartY = h.y;
      }
    }

    function checkPlanetIntegrity() {
      if (state.terrain.isDestroyed()) return;
      if (getLivingHumanoidCount() === 0 && state.phase === 'PLAYING') {
        state.terrain.destroyPlanet();
        state.planetAlertTimer = 3.2;
        state.smartBombFlash = 0.65;
        particles.spawnBurst(state.cameraX, PLAYFIELD_BOTTOM - 30, 50, ['#ff6a00', '#ffe600', '#ff2a85'], 80, 340, 0.4, 1.2, 4);
        if (audio && audio.playMutantTransform) audio.playMutantTransform();

        // Remaining Landers mutate into Mutants!
        const mutantSpec = C.ENEMY_SPECS.MUTANT;
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.alive && e.type === 'LANDER') {
            e.type = 'MUTANT';
            e.width = mutantSpec.width;
            e.height = mutantSpec.height;
            e.score = mutantSpec.score;
            e.color = mutantSpec.color;
            e.state = 'PATROL';
            e.targetHumanoidId = null;
          }
        }
      }
    }

    function destroyEnemy(enemy, fromSmartBomb) {
      if (!enemy.alive) return;
      enemy.alive = false;
      state.enemiesDestroyed++;

      // Release captive humanoid cleanly into falling state
      releaseHumanoidFromAbductor(enemy);

      const colors = [enemy.color, '#ffffff', '#ffe600'];
      particles.spawnBurst(enemy.x, enemy.y, 18, colors, 60, 260, 0.25, 0.65, 3);
      if (audio && audio.playEnemyExplosion) audio.playEnemyExplosion(enemy.type);
      addScore(enemy.score, enemy.x, enemy.y - 10, `+${enemy.score}`);

      // Pods burst into multiple Swarmers when destroyed by laser
      if (enemy.type === 'POD' && !fromSmartBomb) {
        const count = C.ENEMY_SPECS.POD.swarmerCount || 4;
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2;
          const sw = E.createEnemy('SWARMER', enemy.x + Math.cos(angle) * 14, enemy.y + Math.sin(angle) * 14, {
            speedScale: enemy.speedScale,
            aggression: enemy.aggression,
            vx: Math.cos(angle) * 240,
            vy: Math.sin(angle) * 220,
          });
          state.enemies.push(sw);
        }
      }
    }

    function triggerSmartBomb() {
      if (state.smartBombs <= 0 || !state.player.alive) return false;
      state.smartBombs--;
      state.smartBombFlash = 0.75;
      particles.spawnShockwave(state.cameraX, (PLAYFIELD_TOP + PLAYFIELD_BOTTOM) * 0.5, SCREEN_W * 0.62, '#ffffff', 0.45, 4);
      if (audio && audio.playSmartBomb) audio.playSmartBomb();

      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (e.alive && M.isOnScreen(e.x, state.cameraX, 16, SCREEN_W, WORLD_WIDTH)) {
          destroyEnemy(e, true);
        }
      }

      // Clear visible mines & enemy bullets
      for (let i = 0; i < state.mines.length; i++) {
        const m = state.mines[i];
        if (m.alive && M.isOnScreen(m.x, state.cameraX, 16, SCREEN_W, WORLD_WIDTH)) {
          m.alive = false;
          particles.spawnBurst(m.x, m.y, 8, ['#ff3b30', '#ffe600'], 40, 140, 0.2, 0.4, 2);
        }
      }
      for (let i = 0; i < state.enemyBullets.length; i++) {
        const b = state.enemyBullets[i];
        if (b.alive && M.isOnScreen(b.x, state.cameraX, 16, SCREEN_W, WORLD_WIDTH)) {
          b.alive = false;
        }
      }
      return true;
    }

    function triggerHyperspace() {
      const p = state.player;
      if (!p.alive || state.hyperspaceCharges <= 0 || p.hyperspaceCooldown > 0) return false;

      state.hyperspaceCharges--;
      p.hyperspaceCooldown = C.PLAYER.HYPERSPACE_COOLDOWN;
      p.hyperspaceFxTimer = 0.45;
      p.vx = 0;
      p.vy = 0;

      particles.spawnShockwave(p.x, p.y, 55, '#00f6ff', 0.35, 3);
      particles.spawnBurst(p.x, p.y, 18, ['#00f6ff', '#ffffff'], 80, 240, 0.2, 0.45, 3);

      let destX = Math.random() * WORLD_WIDTH;
      let destY = PLAYFIELD_TOP + 36 + Math.random() * (PLAYFIELD_BOTTOM - PLAYFIELD_TOP - 150);

      // Small risk of teleporting near an enemy threat
      if (state.enemies.length > 0 && Math.random() < C.PLAYER.HYPERSPACE_RISK) {
        const threat = state.enemies[Math.floor(Math.random() * state.enemies.length)];
        if (threat && threat.alive) {
          destX = M.wrapX(threat.x + (Math.random() - 0.5) * 44, WORLD_WIDTH);
          destY = M.clamp(threat.y + (Math.random() - 0.5) * 32, PLAYFIELD_TOP + 24, PLAYFIELD_BOTTOM - 90);
        }
      }

      const groundY = state.terrain.getHeightAt(destX);
      if (!state.terrain.isDestroyed()) {
        destY = Math.min(destY, groundY - 40);
      }

      p.x = M.wrapX(destX, WORLD_WIDTH);
      p.y = M.clamp(destY, PLAYFIELD_TOP + 20, PLAYFIELD_BOTTOM - 30);
      state.cameraX = M.wrapX(p.x + state.cameraLead, WORLD_WIDTH);

      particles.spawnShockwave(p.x, p.y, 65, '#39ff14', 0.4, 3);
      particles.spawnBurst(p.x, p.y, 18, ['#00f6ff', '#39ff14', '#ffffff'], 70, 220, 0.2, 0.45, 3);
      if (audio && audio.playHyperspace) audio.playHyperspace();
      return true;
    }

    function killPlayer() {
      const p = state.player;
      if (!p.alive || p.invulnTimer > 0) return;

      p.alive = false;
      p.thrusting = false;
      p.respawnTimer = 1.65;

      // Drop carried humanoid if any
      if (p.carryingHumanoidId !== null) {
        const carried = findHumanoidById(p.carryingHumanoidId);
        p.carryingHumanoidId = null;
        if (carried && carried.state === 'CARRIED') {
          carried.state = 'FALLING';
          carried.vy = 0;
          carried.fallStartY = carried.y;
        }
      }

      particles.spawnBurst(p.x, p.y, 45, ['#00f6ff', '#ffffff', '#ffe600', '#ff2a85'], 80, 340, 0.35, 1.0, 4);
      particles.spawnShockwave(p.x, p.y, 90, '#ff6a00', 0.45, 3);
      if (audio && audio.playPlayerExplosion) audio.playPlayerExplosion();

      state.lives--;
      if (state.lives <= 0) {
        state.lives = 0;
        p.respawnTimer = 0;
        if (audio) audio.playGameOver();
        if (audio) audio.stopMusic();
        setPhase('GAME_OVER');
        if (callbacks.onGameOver) {
          callbacks.onGameOver({
            score: state.score,
            highScore: state.highScore,
            wavesCompleted: state.wavesCompleted,
            humanoidsRescued: state.humanoidsRescued,
            enemiesDestroyed: state.enemiesDestroyed,
          });
        }
      }
    }

    function updatePlayer(dt, input) {
      const p = state.player;
      if (!p.alive) {
        if (state.lives > 0) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            p.alive = true;
            p.vx = 0;
            p.vy = 0;
            p.y = (PLAYFIELD_TOP + PLAYFIELD_BOTTOM) * 0.45;
            p.invulnTimer = C.PLAYER.RESPAWN_INVULN;
          }
        }
        return;
      }

      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - dt);
      if (p.hyperspaceCooldown > 0) p.hyperspaceCooldown = Math.max(0, p.hyperspaceCooldown - dt);
      if (p.hyperspaceFxTimer > 0) p.hyperspaceFxTimer = Math.max(0, p.hyperspaceFxTimer - dt);

      if (input.justPressed('REVERSE')) {
        p.facing *= -1;
      }

      const leftDown = input.isDown('LEFT');
      const rightDown = input.isDown('RIGHT');
      let thrusting = input.isDown('THRUST');

      if (leftDown && !rightDown) {
        p.facing = -1;
        thrusting = true;
      } else if (rightDown && !leftDown) {
        p.facing = 1;
        thrusting = true;
      }

      p.thrusting = thrusting;
      if (thrusting) {
        p.vx += p.facing * C.PLAYER.THRUST_ACCEL * dt;
        p.vx = M.clamp(p.vx, -C.PLAYER.MAX_VX, C.PLAYER.MAX_VX);
        particles.spawnThrustSpark(p.x - p.facing * 20, p.y, p.facing);
      } else {
        p.vx *= Math.pow(C.PLAYER.FRICTION, dt * 60);
        if (Math.abs(p.vx) < 2) p.vx = 0;
      }

      if (audio && audio.updateThrust) audio.updateThrust(thrusting);

      let vy = 0;
      if (input.isDown('UP')) vy -= C.PLAYER.VY_SPEED;
      if (input.isDown('DOWN')) vy += C.PLAYER.VY_SPEED;
      p.vy = vy;

      p.x = M.wrapX(p.x + p.vx * dt, WORLD_WIDTH);
      p.y = M.clamp(p.y + p.vy * dt, PLAYFIELD_TOP + 12, PLAYFIELD_BOTTOM - 16);

      // Camera lead smoothly shifts ahead of ship facing
      const targetLead = p.facing * C.PLAYER.CAMERA_LEAD;
      state.cameraLead += (targetLead - state.cameraLead) * Math.min(1, dt * 4.5);
      state.cameraX = M.wrapX(p.x + state.cameraLead, WORLD_WIDTH);

      // Weapons & Abilities
      if (input.isDown('FIRE') && p.fireCooldown <= 0) {
        p.fireCooldown = C.PLAYER.FIRE_COOLDOWN;
        state.lasers.push(E.createLaser(p.x + p.facing * 22, p.y, p.facing, p.vx));
        if (audio && audio.playLaser) audio.playLaser();
      }

      if (input.justPressed('SMART_BOMB')) {
        triggerSmartBomb();
      }

      if (input.justPressed('HYPERSPACE')) {
        triggerHyperspace();
      }
    }

    function updateHumanoids(dt) {
      const p = state.player;
      for (let i = 0; i < state.humanoids.length; i++) {
        const h = state.humanoids[i];
        if (h.state === 'DEAD') continue;
        h.animTimer += dt;

        if (h.state === 'ABDUCTED') {
          let abductorAlive = false;
          for (let j = 0; j < state.enemies.length; j++) {
            const e = state.enemies[j];
            if (e.alive && e.id === h.abductorId) {
              abductorAlive = true;
              break;
            }
          }
          if (!abductorAlive) {
            h.state = 'FALLING';
            h.abductorId = null;
            h.vy = 0;
            h.fallStartY = h.y;
          }
        } else if (h.state === 'WALKING') {
          if (state.terrain.isDestroyed()) {
            h.state = 'DEAD';
            continue;
          }
          h.x = M.wrapX(h.x + h.walkDir * C.HUMANOID.WALK_SPEED * dt, WORLD_WIDTH);
          h.y = state.terrain.getHeightAt(h.x) - 10;
        } else if (h.state === 'FALLING') {
          h.vy = Math.min(C.HUMANOID.MAX_FALL_SPEED, h.vy + C.HUMANOID.GRAVITY * dt);
          h.y += h.vy * dt;

          // Mid-air catch by player spacecraft
          if (
            p.alive &&
            p.carryingHumanoidId === null &&
            M.rectsOverlapWrap(p.x, p.y, C.PLAYER.WIDTH + 10, C.PLAYER.HEIGHT + 16, h.x, h.y, C.HUMANOID.WIDTH + 8, C.HUMANOID.HEIGHT + 8, WORLD_WIDTH)
          ) {
            h.state = 'CARRIED';
            h.vy = 0;
            p.carryingHumanoidId = h.id;
            particles.spawnFloatingText(h.x, h.y - 16, 'CAUGHT!', '#00f6ff', 0.9);
            if (audio && audio.playUiConfirm) audio.playUiConfirm();
            continue;
          }

          // Ground impact
          const groundY = state.terrain.getHeightAt(h.x) - 10;
          if (!state.terrain.isDestroyed() && h.y >= groundY) {
            const fallDistance = groundY - h.fallStartY;
            if (fallDistance > C.HUMANOID.SAFE_FALL_HEIGHT) {
              h.state = 'DEAD';
              particles.spawnBurst(h.x, groundY, 14, ['#ff3dc8', '#ff3b30', '#ffe600'], 50, 180, 0.25, 0.6, 3);
              particles.spawnFloatingText(h.x, groundY - 14, 'LOST!', '#ff3b30', 1.1);
              if (audio && audio.playHumanoidFallLost) audio.playHumanoidFallLost();
            } else {
              h.state = 'WALKING';
              h.y = groundY;
              h.vy = 0;
              particles.spawnFloatingText(h.x, groundY - 14, 'SAFE!', '#39ff14', 0.8);
            }
          } else if (state.terrain.isDestroyed() && h.y >= PLAYFIELD_BOTTOM) {
            h.state = 'DEAD';
            if (audio && audio.playHumanoidFallLost) audio.playHumanoidFallLost();
          }
        } else if (h.state === 'CARRIED') {
          if (!p.alive || p.carryingHumanoidId !== h.id) {
            h.state = 'FALLING';
            h.vy = 0;
            h.fallStartY = h.y;
          } else {
            h.x = p.x;
            h.y = p.y + 18;
            if (!state.terrain.isDestroyed()) {
              const groundY = state.terrain.getHeightAt(h.x) - 10;
              if (h.y >= groundY - 4) {
                // Safe return to planetary surface!
                h.state = 'WALKING';
                h.y = groundY;
                h.vy = 0;
                p.carryingHumanoidId = null;
                state.humanoidsRescued++;
                addScore(C.SCORE_VALUES.HUMANOID_RESCUE, h.x, h.y - 24, '+500 RESCUED!');
                if (audio && audio.playHumanoidRescue) audio.playHumanoidRescue();
              }
            }
          }
        }
      }

      checkPlanetIntegrity();
    }

    function updateLasersAndCollisions(dt) {
      for (let i = state.lasers.length - 1; i >= 0; i--) {
        const l = state.lasers[i];
        l.x = M.wrapX(l.x + l.vx * dt, WORLD_WIDTH);
        l.life -= dt;
        if (l.life <= 0) {
          state.lasers.splice(i, 1);
          continue;
        }

        const beamCenterX = M.wrapX(l.x - l.dir * l.length * 0.5, WORLD_WIDTH);

        // Hit enemies
        let hit = false;
        for (let j = 0; j < state.enemies.length; j++) {
          const e = state.enemies[j];
          if (!e.alive) continue;
          if (M.rectsOverlapWrap(beamCenterX, l.y, l.length, 10, e.x, e.y, e.width, e.height, WORLD_WIDTH)) {
            destroyEnemy(e, false);
            hit = true;
            break;
          }
        }

        // Hit mines
        if (!hit) {
          for (let j = 0; j < state.mines.length; j++) {
            const m = state.mines[j];
            if (!m.alive) continue;
            if (M.rectsOverlapWrap(beamCenterX, l.y, l.length, 10, m.x, m.y, m.width + 4, m.height + 4, WORLD_WIDTH)) {
              m.alive = false;
              hit = true;
              particles.spawnBurst(m.x, m.y, 10, ['#ff3b30', '#ffe600'], 50, 170, 0.2, 0.45, 2);
              addScore(50, m.x, m.y - 10, '+50');
              break;
            }
          }
        }

        if (hit) {
          state.lasers.splice(i, 1);
        }
      }
    }

    function updateEnemiesAndHazards(dt) {
      const aiEvents = {
        onAbduction: (enemy, h) => {
          particles.spawnFloatingText(h.x, h.y - 20, 'ABDUCTED!', '#ff2a85', 1.1);
          if (audio && audio.playHumanoidAbduction) audio.playHumanoidAbduction();
        },
        onMutantTransform: (enemy) => {
          particles.spawnBurst(enemy.x, enemy.y, 20, ['#ff2a85', '#ffe600', '#39ff14'], 70, 240, 0.25, 0.6, 3);
          particles.spawnFloatingText(enemy.x, enemy.y - 16, 'MUTANT!', '#ff2a85', 1.2);
          if (audio && audio.playMutantTransform) audio.playMutantTransform();
        },
        onEnemyShot: () => {
          if (audio && audio.playEnemyShot) audio.playEnemyShot();
        },
      };

      const worldView = {
        player: state.player,
        humanoids: state.humanoids,
        terrain: state.terrain,
        enemies: state.enemies,
        enemyBullets: state.enemyBullets,
        mines: state.mines,
      };

      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (!e.alive) continue;
        AI.updateEnemy(e, dt, worldView, aiEvents);

        if (
          state.player.alive &&
          state.player.invulnTimer <= 0 &&
          M.rectsOverlapWrap(state.player.x, state.player.y, C.PLAYER.WIDTH - 6, C.PLAYER.HEIGHT - 4, e.x, e.y, e.width - 4, e.height - 4, WORLD_WIDTH)
        ) {
          destroyEnemy(e, true);
          killPlayer();
        }
      }

      // Clean dead enemies
      for (let i = state.enemies.length - 1; i >= 0; i--) {
        if (!state.enemies[i].alive) state.enemies.splice(i, 1);
      }

      // Enemy bullets
      for (let i = state.enemyBullets.length - 1; i >= 0; i--) {
        const b = state.enemyBullets[i];
        b.x = M.wrapX(b.x + b.vx * dt, WORLD_WIDTH);
        b.y += b.vy * dt;
        b.life -= dt;
        if (b.life <= 0 || b.y < PLAYFIELD_TOP || b.y > PLAYFIELD_BOTTOM) {
          state.enemyBullets.splice(i, 1);
          continue;
        }
        if (
          state.player.alive &&
          state.player.invulnTimer <= 0 &&
          M.rectsOverlapWrap(state.player.x, state.player.y, C.PLAYER.WIDTH - 6, C.PLAYER.HEIGHT - 4, b.x, b.y, 6, 6, WORLD_WIDTH)
        ) {
          state.enemyBullets.splice(i, 1);
          killPlayer();
        }
      }

      // Bomber mines
      for (let i = state.mines.length - 1; i >= 0; i--) {
        const m = state.mines[i];
        m.animTimer += dt;
        m.life -= dt;
        if (!m.alive || m.life <= 0) {
          state.mines.splice(i, 1);
          continue;
        }
        if (
          state.player.alive &&
          state.player.invulnTimer <= 0 &&
          M.rectsOverlapWrap(state.player.x, state.player.y, C.PLAYER.WIDTH - 6, C.PLAYER.HEIGHT - 4, m.x, m.y, m.width, m.height, WORLD_WIDTH)
        ) {
          m.alive = false;
          particles.spawnBurst(m.x, m.y, 14, ['#ff3b30', '#ffe600'], 60, 200, 0.2, 0.5, 3);
          state.mines.splice(i, 1);
          killPlayer();
        }
      }
    }

    function updateWaveSpawns(dt) {
      // Materialize warp-ins
      for (let i = state.warpIns.length - 1; i >= 0; i--) {
        const w = state.warpIns[i];
        w.timer -= dt;
        if (w.timer <= 0) {
          const e = E.createEnemy(w.type, w.x, w.y, w.options);
          // If planet already destroyed, Landers arrive as Mutants
          if (e.type === 'LANDER' && state.terrain.isDestroyed()) {
            const ms = C.ENEMY_SPECS.MUTANT;
            e.type = 'MUTANT';
            e.width = ms.width;
            e.height = ms.height;
            e.score = ms.score;
            e.color = ms.color;
          }
          state.enemies.push(e);
          particles.spawnBurst(w.x, w.y, 8, [e.color, '#ffffff'], 40, 140, 0.15, 0.35, 2);
          state.warpIns.splice(i, 1);
        }
      }

      // Reinforcing groups
      if (state.pendingWaves.length > 0) {
        state.nextSpawnGroupTimer -= dt;
        if (state.nextSpawnGroupTimer <= 0) {
          const group = state.pendingWaves.shift();
          for (let i = 0; i < group.count; i++) {
            const x = randomSpawnX(360);
            const y = PLAYFIELD_TOP + 35 + Math.random() * 140;
            state.warpIns.push(E.createWarpIn(group.type, x, y, 0.55 + i * 0.12, group.opts));
          }
          state.nextSpawnGroupTimer = state.waveConfig.spawnInterval;
        }
      }

      // Baiter pressure if wave drags on while primary wave enemies remain
      state.waveElapsed += dt;
      if (getRemainingWaveEnemiesCount() > 0 && state.waveElapsed >= state.nextBaiterTime) {
        state.nextBaiterTime += Math.max(9, 16 - state.wave);
        const bx = randomSpawnX(420);
        const by = PLAYFIELD_TOP + 45 + Math.random() * 120;
        state.warpIns.push(
          E.createWarpIn('BAITER', bx, by, 0.65, {
            speedScale: state.waveConfig.speedScale,
            aggression: state.waveConfig.aggression,
          })
        );
        state.baiterAlertTimer = 2.5;
        if (audio && audio.playBaiterAlert) audio.playBaiterAlert();
      }
    }

    function hasPendingHumanoidRescue() {
      for (let i = 0; i < state.humanoids.length; i++) {
        const s = state.humanoids[i].state;
        if (s === 'FALLING' || s === 'CARRIED') return true;
      }
      return false;
    }

    function updateWaveCompletion(dt) {
      if (state.phase === 'PLAYING') {
        if (getRemainingWaveEnemiesCount() === 0 && !hasPendingHumanoidRescue()) {
          state.enemies = [];
          state.warpIns = [];
          state.enemyBullets = [];
          state.mines = [];
          state.wavesCompleted++;
          const alive = getLivingHumanoidCount();
          const bonusEach = C.getSurvivalBonusPerHumanoid(state.wave);
          addScore(alive * bonusEach);
          state.waveClearTimer = 3.0;
          if (audio) {
            audio.stopThrust();
            if (audio.playWaveComplete) audio.playWaveComplete();
          }
          setPhase('WAVE_CLEAR');
        }
      } else if (state.phase === 'WAVE_CLEAR') {
        state.waveClearTimer -= dt;
        if (state.waveClearTimer <= 0) {
          state.wave++;
          state.hyperspaceCharges = C.PLAYER.HYPERSPACE_CHARGES_PER_WAVE;

          // Classic Defender: restore planet & 10 humanoids every 5th wave if destroyed
          if (state.terrain.isDestroyed() && state.wave % 5 === 0) {
            state.terrain.restorePlanet();
            spawnInitialHumanoids();
            particles.spawnFloatingText(state.player.x, 180, 'PLANET RESTORED!', '#39ff14', 2.0);
          }

          scheduleWaveEntities(state.wave);
          setPhase('PLAYING');
        }
      }
    }

    function stepAttractMode(dt) {
      state.time += dt;
      state.cameraX = M.wrapX(state.cameraX + 120 * dt, WORLD_WIDTH);
      for (let i = 0; i < state.humanoids.length; i++) {
        const h = state.humanoids[i];
        h.animTimer += dt;
        h.x = M.wrapX(h.x + h.walkDir * 16 * dt, WORLD_WIDTH);
        h.y = state.terrain.getHeightAt(h.x) - 10;
      }
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        e.animTimer += dt * 6;
        e.phase += dt * 2;
        e.x = M.wrapX(e.x + e.vx * dt, WORLD_WIDTH);
        e.y = M.clamp(e.y + Math.sin(e.phase) * 30 * dt, PLAYFIELD_TOP + 24, PLAYFIELD_BOTTOM - 95);
      }
      particles.update(dt);
    }

    function step(dt, input) {
      if (state.phase === 'TITLE') {
        stepAttractMode(dt);
        return;
      }

      if (state.phase === 'PAUSED' || state.phase === 'GAME_OVER') {
        return;
      }

      state.time += dt;
      if (state.smartBombFlash > 0) state.smartBombFlash = Math.max(0, state.smartBombFlash - dt * 1.6);
      if (state.waveBannerTimer > 0) state.waveBannerTimer = Math.max(0, state.waveBannerTimer - dt);
      if (state.baiterAlertTimer > 0) state.baiterAlertTimer = Math.max(0, state.baiterAlertTimer - dt);
      if (state.planetAlertTimer > 0) state.planetAlertTimer = Math.max(0, state.planetAlertTimer - dt);

      if (state.phase === 'PLAYING') {
        updatePlayer(dt, input);
        updateHumanoids(dt);
        updateLasersAndCollisions(dt);
        updateEnemiesAndHazards(dt);
        updateWaveSpawns(dt);
        particles.update(dt);
        updateWaveCompletion(dt);
      } else if (state.phase === 'WAVE_CLEAR') {
        particles.update(dt);
        updateWaveCompletion(dt);
      }
    }

    initAttractMode();

    return {
      state,
      startNewGame,
      pauseGame,
      resumeGame,
      returnToTitle,
      initAttractMode,
      step,
      triggerSmartBomb,
      triggerHyperspace,
      addScore,
      destroyEnemy,
      killPlayer,
      getLivingHumanoidCount,
    };
  }

  Defender.Game = {
    createGame,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Defender.Game;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
