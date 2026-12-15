(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS || (typeof require === 'function' ? require('./constants') : {});
  const M = Defender.Math || (typeof require === 'function' ? require('./math') : {});
  const E = Defender.Entities || (typeof require === 'function' ? require('./entities') : {});

  const WORLD_WIDTH = C.WORLD_WIDTH || 4800;
  const PLAYFIELD_TOP = C.PLAYFIELD_TOP || 106;
  const PLAYFIELD_BOTTOM = C.PLAYFIELD_BOTTOM || 594;

  function findById(list, id) {
    if (id === null || id === undefined) return null;
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function fireAimedShot(enemy, player, speed, color, enemyBullets, events) {
    if (!player || !player.alive) return;
    const dx = M.deltaX(enemy.x, player.x, WORLD_WIDTH);
    const dy = player.y - enemy.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 10 || dist > 680) return;
    const vx = (dx / dist) * speed;
    const vy = (dy / dist) * speed;
    enemyBullets.push(E.createEnemyBullet(enemy.x, enemy.y, vx, vy, color));
    if (events && events.onEnemyShot) events.onEnemyShot(enemy);
  }

  function updateLander(enemy, dt, world, events) {
    const { player, humanoids, terrain, enemyBullets } = world;
    const spec = C.ENEMY_SPECS.LANDER;
    const groundY = terrain.getHeightAt(enemy.x);

    // Count currently descending/ascending landers to keep pressure balanced
    if (enemy.state === 'PATROL') {
      enemy.phase += dt * 1.8;
      enemy.x = M.wrapX(enemy.x + enemy.vx * dt, WORLD_WIDTH);
      const hoverY = Math.min(groundY - 75, PLAYFIELD_TOP + 130 + Math.sin(enemy.phase) * 55);
      enemy.y += (hoverY - enemy.y) * Math.min(1, dt * 2.2);

      // Search for nearby unclaimed walking humanoid
      if (!terrain.isDestroyed()) {
        let best = null;
        let bestDist = 360;
        for (let i = 0; i < humanoids.length; i++) {
          const h = humanoids[i];
          if (h.state !== 'WALKING') continue;
          // Ensure no other lander already locked onto this humanoid
          let claimed = false;
          for (let j = 0; j < world.enemies.length; j++) {
            const other = world.enemies[j];
            if (other !== enemy && other.alive && other.targetHumanoidId === h.id) {
              claimed = true;
              break;
            }
          }
          if (claimed) continue;
          const dist = Math.abs(M.deltaX(enemy.x, h.x, WORLD_WIDTH));
          if (dist < bestDist) {
            bestDist = dist;
            best = h;
          }
        }
        if (best && Math.random() < dt * 0.75 * enemy.aggression) {
          enemy.state = 'DESCENDING';
          enemy.targetHumanoidId = best.id;
        }
      }
    } else if (enemy.state === 'DESCENDING') {
      const target = findById(humanoids, enemy.targetHumanoidId);
      if (!target || target.state !== 'WALKING' || terrain.isDestroyed()) {
        enemy.state = 'PATROL';
        enemy.targetHumanoidId = null;
      } else {
        const dx = M.deltaX(enemy.x, target.x, WORLD_WIDTH);
        const stepX = M.clamp(dx * 2.5, -130 * enemy.speedScale, 130 * enemy.speedScale);
        enemy.x = M.wrapX(enemy.x + stepX * dt, WORLD_WIDTH);

        const desiredY = target.y - 14;
        const dy = desiredY - enemy.y;
        const stepY = M.clamp(dy * 2.5, -95 * enemy.speedScale, 95 * enemy.speedScale);
        enemy.y += stepY * dt;

        if (Math.abs(dx) < 16 && Math.abs(enemy.y - desiredY) < 14) {
          // Captured humanoid!
          target.state = 'ABDUCTED';
          target.abductorId = enemy.id;
          enemy.carryingHumanoidId = target.id;
          enemy.targetHumanoidId = null;
          enemy.state = 'ASCENDING';
          if (events && events.onAbduction) events.onAbduction(enemy, target);
        }
      }
    } else if (enemy.state === 'ASCENDING') {
      const captive = findById(humanoids, enemy.carryingHumanoidId);
      if (!captive || captive.state !== 'ABDUCTED') {
        enemy.carryingHumanoidId = null;
        enemy.state = 'PATROL';
      } else {
        const climbSpeed = spec.abductSpeed * enemy.speedScale;
        enemy.y -= climbSpeed * dt;
        captive.x = enemy.x;
        captive.y = enemy.y + 18;

        // Reached top of playfield -> absorb humanoid & mutate!
        if (enemy.y <= PLAYFIELD_TOP + 14) {
          captive.state = 'DEAD';
          captive.abductorId = null;
          enemy.carryingHumanoidId = null;

          // Transform Lander into Mutant in place
          const mutantSpec = C.ENEMY_SPECS.MUTANT;
          enemy.type = 'MUTANT';
          enemy.width = mutantSpec.width;
          enemy.height = mutantSpec.height;
          enemy.score = mutantSpec.score;
          enemy.color = mutantSpec.color;
          enemy.state = 'PATROL';
          enemy.fireTimer = 0.6;
          if (events && events.onMutantTransform) events.onMutantTransform(enemy);
          return;
        }
      }
    }

    const maxLanderY = terrain.isDestroyed() ? PLAYFIELD_BOTTOM - 20 : Math.min(groundY - 12, PLAYFIELD_BOTTOM - 20);
    enemy.y = M.clamp(enemy.y, PLAYFIELD_TOP + 12, maxLanderY);

    // Periodic aimed fire when near screen
    enemy.fireTimer -= dt;
    if (enemy.fireTimer <= 0) {
      enemy.fireTimer = (1.9 + Math.random() * 1.8) / enemy.aggression;
      fireAimedShot(enemy, player, 230 * enemy.speedScale, '#9dff6b', enemyBullets, events);
    }
  }

  function updateMutant(enemy, dt, world, events) {
    const { player, enemyBullets } = world;
    const spec = C.ENEMY_SPECS.MUTANT;
    enemy.phase += dt * 7.5;

    if (player && player.alive) {
      const dx = M.deltaX(enemy.x, player.x, WORLD_WIDTH);
      const dirX = dx >= 0 ? 1 : -1;
      const targetVx = dirX * spec.speedX * enemy.speedScale;
      enemy.vx += (targetVx - enemy.vx) * Math.min(1, dt * 4.5);

      const jitterY = Math.sin(enemy.phase) * 140;
      const dy = player.y - enemy.y;
      const targetVy = M.clamp(dy * 2.6 + jitterY, -spec.speedY * enemy.speedScale, spec.speedY * enemy.speedScale);
      enemy.vy += (targetVy - enemy.vy) * Math.min(1, dt * 5.0);
    }

    enemy.x = M.wrapX(enemy.x + enemy.vx * dt, WORLD_WIDTH);
    enemy.y = M.clamp(enemy.y + enemy.vy * dt, PLAYFIELD_TOP + 14, PLAYFIELD_BOTTOM - 22);

    enemy.fireTimer -= dt;
    if (enemy.fireTimer <= 0) {
      enemy.fireTimer = (1.05 + Math.random() * 0.9) / enemy.aggression;
      fireAimedShot(enemy, player, 310 * enemy.speedScale, '#ff2a85', enemyBullets, events);
    }
  }

  function updateBaiter(enemy, dt, world, events) {
    const { player, enemyBullets } = world;
    const spec = C.ENEMY_SPECS.BAITER;
    enemy.phase += dt * 5.0;

    if (player && player.alive) {
      const dx = M.deltaX(enemy.x, player.x, WORLD_WIDTH);
      const targetVx = M.clamp(dx * 2.8, -spec.speedX * enemy.speedScale, spec.speedX * enemy.speedScale);
      enemy.vx += (targetVx - enemy.vx) * Math.min(1, dt * 4.2);

      const dy = player.y - enemy.y + Math.sin(enemy.phase) * 28;
      const targetVy = M.clamp(dy * 3.0, -spec.speedY * enemy.speedScale, spec.speedY * enemy.speedScale);
      enemy.vy += (targetVy - enemy.vy) * Math.min(1, dt * 4.2);
    }

    enemy.x = M.wrapX(enemy.x + enemy.vx * dt, WORLD_WIDTH);
    enemy.y = M.clamp(enemy.y + enemy.vy * dt, PLAYFIELD_TOP + 14, PLAYFIELD_BOTTOM - 26);

    enemy.fireTimer -= dt;
    if (enemy.fireTimer <= 0) {
      enemy.fireTimer = (0.75 + Math.random() * 0.65) / enemy.aggression;
      fireAimedShot(enemy, player, 410 * enemy.speedScale, '#00f6ff', enemyBullets, events);
    }
  }

  function updateBomber(enemy, dt, world) {
    const spec = C.ENEMY_SPECS.BOMBER;
    enemy.phase += dt * 1.4;
    const dir = enemy.vx >= 0 ? 1 : -1;
    enemy.vx = dir * spec.speedX * enemy.speedScale;
    enemy.x = M.wrapX(enemy.x + enemy.vx * dt, WORLD_WIDTH);

    const midY = (PLAYFIELD_TOP + PLAYFIELD_BOTTOM) * 0.45;
    enemy.y = M.clamp(midY + Math.sin(enemy.phase) * 145, PLAYFIELD_TOP + 22, PLAYFIELD_BOTTOM - 95);

    enemy.mineTimer -= dt;
    if (enemy.mineTimer <= 0) {
      enemy.mineTimer = Math.max(0.95, (2.2 - enemy.aggression * 0.3) + Math.random() * 1.1);
      world.mines.push(E.createMine(enemy.x, enemy.y));
    }
  }

  function updatePod(enemy, dt) {
    const spec = C.ENEMY_SPECS.POD;
    enemy.phase += dt * 1.1;
    const dir = enemy.vx >= 0 ? 1 : -1;
    enemy.vx = dir * spec.speedX * enemy.speedScale;
    enemy.x = M.wrapX(enemy.x + enemy.vx * dt, WORLD_WIDTH);
    enemy.y = M.clamp(enemy.y + Math.sin(enemy.phase) * 28 * dt, PLAYFIELD_TOP + 26, PLAYFIELD_BOTTOM - 110);
  }

  function updateSwarmer(enemy, dt, world, events) {
    const { player, enemyBullets } = world;
    const spec = C.ENEMY_SPECS.SWARMER;
    enemy.phase += dt * 8.0;

    if (player && player.alive) {
      const dx = M.deltaX(enemy.x, player.x, WORLD_WIDTH);
      const swoopX = Math.cos(enemy.phase * 0.7) * 80;
      const targetVx = M.clamp(dx * 2.2 + swoopX, -spec.speedX * enemy.speedScale, spec.speedX * enemy.speedScale);
      enemy.vx += (targetVx - enemy.vx) * Math.min(1, dt * 3.6);

      const swoopY = Math.sin(enemy.phase) * 110;
      const dy = player.y - enemy.y;
      const targetVy = M.clamp(dy * 2.3 + swoopY, -spec.speedY * enemy.speedScale, spec.speedY * enemy.speedScale);
      enemy.vy += (targetVy - enemy.vy) * Math.min(1, dt * 3.6);
    }

    enemy.x = M.wrapX(enemy.x + enemy.vx * dt, WORLD_WIDTH);
    enemy.y = M.clamp(enemy.y + enemy.vy * dt, PLAYFIELD_TOP + 12, PLAYFIELD_BOTTOM - 22);

    enemy.fireTimer -= dt;
    if (enemy.fireTimer <= 0) {
      enemy.fireTimer = (1.35 + Math.random() * 1.1) / enemy.aggression;
      fireAimedShot(enemy, player, 320 * enemy.speedScale, '#ff5252', enemyBullets, events);
    }
  }

  function updateEnemy(enemy, dt, world, events) {
    if (!enemy.alive) return;
    enemy.animTimer += dt * 7;

    switch (enemy.type) {
      case 'LANDER':
        updateLander(enemy, dt, world, events);
        break;
      case 'MUTANT':
        updateMutant(enemy, dt, world, events);
        break;
      case 'BAITER':
        updateBaiter(enemy, dt, world, events);
        break;
      case 'BOMBER':
        updateBomber(enemy, dt, world);
        break;
      case 'POD':
        updatePod(enemy, dt);
        break;
      case 'SWARMER':
        updateSwarmer(enemy, dt, world, events);
        break;
      default:
        break;
    }
  }

  Defender.AI = {
    updateEnemy,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Defender.AI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
