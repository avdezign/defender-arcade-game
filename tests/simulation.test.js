#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');

// Load core game modules into globalThis.Defender
const C = require(path.join(ROOT_DIR, 'src', 'constants.js'));
const M = require(path.join(ROOT_DIR, 'src', 'math.js'));
const Storage = require(path.join(ROOT_DIR, 'src', 'storage.js'));
const TerrainMod = require(path.join(ROOT_DIR, 'src', 'terrain.js'));
const ParticlesMod = require(path.join(ROOT_DIR, 'src', 'particles.js'));
const E = require(path.join(ROOT_DIR, 'src', 'entities.js'));
const AI = require(path.join(ROOT_DIR, 'src', 'ai.js'));
const Radar = require(path.join(ROOT_DIR, 'src', 'radar.js'));
const GameMod = require(path.join(ROOT_DIR, 'src', 'game.js'));

function makeMockInput() {
  const held = new Set();
  const just = new Set();
  return {
    press(action) {
      just.add(action);
      held.add(action);
    },
    hold(action) {
      held.add(action);
    },
    release(action) {
      held.delete(action);
    },
    clear() {
      held.clear();
      just.clear();
    },
    clearJust() {
      just.clear();
    },
    isDown(action) {
      return held.has(action);
    },
    justPressed(action) {
      return just.has(action);
    },
  };
}

function stepTicks(game, input, ticks) {
  for (let i = 0; i < ticks; i++) {
    game.step(C.FIXED_DT, input);
    input.clearJust();
  }
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

// 1. Movement, inertia, reverse 180, world wrapping
test('Player thrust, momentum decay, reverse 180, and world wrapping', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();

  assert.strictEqual(game.state.lives, 10, 'Starts with 10 lives');
  assert.strictEqual(game.state.humanoids.length, 10, 'Starts with 10 humanoids');

  // Thrust right
  input.hold('THRUST');
  stepTicks(game, input, 30);
  const vxAfterThrust = game.state.player.vx;
  assert(vxAfterThrust > 200, 'Thrust accelerates ship rightward');

  // Release thrust -> momentum persists and gradually decays
  input.release('THRUST');
  stepTicks(game, input, 10);
  assert(game.state.player.vx > 0 && game.state.player.vx < vxAfterThrust, 'Momentum decays gradually via friction');

  // Reverse 180
  const prevFacing = game.state.player.facing;
  input.press('REVERSE');
  stepTicks(game, input, 1);
  assert.strictEqual(game.state.player.facing, -prevFacing, 'Reverse flips facing 180 degrees');

  // World wrap around 0 <-> WORLD_WIDTH
  game.state.player.x = C.WORLD_WIDTH - 5;
  game.state.player.facing = 1;
  game.state.player.vx = 600;
  stepTicks(game, input, 3);
  assert(game.state.player.x >= 0 && game.state.player.x < 100, 'Ship wraps seamlessly past WORLD_WIDTH');
});

// 2. Radar coordinate mapping across wrap seam
test('Radar maps wrapped objects symmetrically around cameraX', () => {
  const ptRight = Radar.worldToRadar(50, 300, C.WORLD_WIDTH - 50);
  const ptLeft = Radar.worldToRadar(C.WORLD_WIDTH - 150, 300, C.WORLD_WIDTH - 50);
  assert(Math.abs((ptRight.x - C.SCREEN_W * 0.5) - -(ptLeft.x - C.SCREEN_W * 0.5)) < 0.01, 'Radar wraps across seam');
});

// 3. Laser destroys all 6 enemy types with exact scoring + Pod spawns Swarmers
test('Lasers destroy all 6 enemy types with accurate scoring and Pod releases Swarmers', () => {
  const expected = [
    ['LANDER', 150],
    ['MUTANT', 150],
    ['BAITER', 200],
    ['BOMBER', 250],
    ['POD', 1000],
    ['SWARMER', 150],
  ];

  for (const [type, pts] of expected) {
    const game = GameMod.createGame({ storage: Storage });
    const input = makeMockInput();
    game.startNewGame();
    game.state.enemies = [];
    game.state.warpIns = [];
    game.state.pendingWaves = [];

    const p = game.state.player;
    p.facing = 1;
    p.x = 1000;
    p.y = 260;

    const enemy = E.createEnemy(type, 1080, 260, { vx: 0, vy: 0 });
    const keeper = E.createEnemy('POD', 3800, 260, { vx: 0, vy: 0 });
    game.state.enemies.push(enemy, keeper);

    // Warm up 1 tick and align ship vertically with the target
    stepTicks(game, input, 1);
    p.y = enemy.y;

    input.press('FIRE');
    stepTicks(game, input, 1);
    input.release('FIRE');
    stepTicks(game, input, 6);
    input.clear();

    assert.strictEqual(enemy.alive, false, `${type} destroyed by laser`);
    assert.strictEqual(game.state.score, pts, `${type} awards ${pts} points`);
    if (type === 'POD') {
      const swarmers = game.state.enemies.filter((e) => e.alive && e.type === 'SWARMER');
      assert(swarmers.length >= 4, 'Destroying Pod releases Swarmers');
    }
  }
});

// 4. Bomber drops stationary mines
test('Bomber drops hazardous mines', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();
  game.state.enemies = [];
  game.state.warpIns = [];
  game.state.pendingWaves = [];

  const bomber = E.createEnemy('BOMBER', 1500, 260, { vx: 120 });
  bomber.mineTimer = 0.05;
  game.state.enemies.push(bomber);
  stepTicks(game, input, 10);
  assert(game.state.mines.length >= 1, 'Bomber drops mines');
});

// 5. Lander abduction -> ascent -> Mutant transformation
test('Lander abducts humanoid and transforms into Mutant at top of playfield', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();
  game.state.enemies = [];
  game.state.warpIns = [];
  game.state.pendingWaves = [];

  const h = game.state.humanoids[0];
  h.x = 2000;
  h.y = game.state.terrain.getHeightAt(2000) - 10;

  const lander = E.createEnemy('LANDER', 2000, h.y - 18, { vx: 0, vy: 0 });
  lander.state = 'DESCENDING';
  lander.targetHumanoidId = h.id;
  game.state.enemies.push(lander);

  // Step until captured and carried to top
  stepTicks(game, input, 600);
  assert.strictEqual(h.state, 'DEAD', 'Humanoid absorbed at top of screen');
  assert.strictEqual(lander.type, 'MUTANT', 'Lander transforms into Mutant');
});

// 6. Humanoid fall lethality & mid-air catch + surface return (+500)
test('Destroying abducting Lander drops humanoid; mid-air catch + return awards 500 pts', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();
  game.state.enemies = [];
  game.state.warpIns = [];
  game.state.pendingWaves = [];

  const h = game.state.humanoids[0];
  h.x = 2200;
  h.y = 220;
  h.state = 'ABDUCTED';

  const lander = E.createEnemy('LANDER', 2200, 202, { vx: 0, vy: 0 });
  const keeper = E.createEnemy('POD', 4000, 220, { vx: 0, vy: 0 });
  lander.state = 'ASCENDING';
  lander.carryingHumanoidId = h.id;
  h.abductorId = lander.id;
  game.state.enemies.push(lander, keeper);

  // Destroy Lander -> humanoid falls
  game.destroyEnemy(lander, false);
  assert.strictEqual(h.state, 'FALLING', 'Humanoid enters FALLING state when Lander is destroyed');

  // Position player beneath falling humanoid to catch it
  const p = game.state.player;
  p.x = h.x;
  p.y = h.y + 12;
  p.vx = 0;
  stepTicks(game, input, 10);
  assert.strictEqual(h.state, 'CARRIED', 'Player catches falling humanoid mid-air');
  assert.strictEqual(p.carryingHumanoidId, h.id, 'Player tracks carried humanoid');

  // Fly down to surface to safely drop off humanoid
  const groundY = game.state.terrain.getHeightAt(p.x);
  p.y = groundY - 24;
  stepTicks(game, input, 2);
  assert.strictEqual(h.state, 'WALKING', 'Humanoid safely returned to walking state');
  assert.strictEqual(p.carryingHumanoidId, null, 'Player releases humanoid upon landing');
  assert.strictEqual(game.state.humanoidsRescued, 1, 'Rescued count incremented');
  assert.strictEqual(game.state.score, 150 + 500, 'Awards 150 for Lander + 500 for Rescue');

  // Also test high fall without catch kills humanoid
  const h2 = game.state.humanoids[1];
  h2.x = 2600;
  h2.y = 140;
  h2.fallStartY = 140;
  h2.state = 'FALLING';
  stepTicks(game, input, 220);
  assert.strictEqual(h2.state, 'DEAD', 'High fall without catch kills humanoid');
});

// 7. Smart Bomb destroys visible enemies only and releases captives
test('Smart Bomb destroys only on-screen enemies and releases abducted humanoids', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();
  game.state.enemies = [];
  game.state.warpIns = [];
  game.state.pendingWaves = [];

  const h = game.state.humanoids[0];
  h.x = game.state.cameraX + 80;
  h.y = 220;
  h.state = 'ABDUCTED';

  const visibleLander = E.createEnemy('LANDER', game.state.cameraX + 80, 202, { vx: 0 });
  visibleLander.state = 'ASCENDING';
  visibleLander.carryingHumanoidId = h.id;

  const offscreenPod = E.createEnemy('POD', M.wrapX(game.state.cameraX + 1400, C.WORLD_WIDTH), 250, { vx: 0 });
  game.state.enemies.push(visibleLander, offscreenPod);

  const bombsBefore = game.state.smartBombs;
  input.press('SMART_BOMB');
  stepTicks(game, input, 2);

  assert.strictEqual(game.state.smartBombs, bombsBefore - 1, 'Consumes 1 Smart Bomb');
  assert.strictEqual(visibleLander.alive, false, 'Visible enemy destroyed by Smart Bomb');
  assert.strictEqual(offscreenPod.alive, true, 'Off-screen enemy preserved');
  assert.strictEqual(h.state, 'FALLING', 'Abducted humanoid safely released to fall');
});

// 8. Hyperspace works and consumes charges
test('Hyperspace teleports player and consumes charge', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();
  const prevX = game.state.player.x;
  const prevCharges = game.state.hyperspaceCharges;

  input.press('HYPERSPACE');
  stepTicks(game, input, 1);

  assert.strictEqual(game.state.hyperspaceCharges, prevCharges - 1, 'Consumes 1 Hyperspace charge');
  assert.notStrictEqual(game.state.player.x, prevX, 'Player position changed');
});

// 9. Baiter appears if player takes too long, and wave progression works
test('Baiter spawns on timeout and wave progression awards survival bonus', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();
  game.state.enemies = [];
  game.state.warpIns = [];
  game.state.pendingWaves = [];

  // Keep one enemy alive so wave doesn't end while waiting for Baiter
  const pod = E.createEnemy('POD', 3500, 200, { vx: 0 });
  game.state.enemies.push(pod);
  game.state.nextBaiterTime = 0.1;

  stepTicks(game, input, 60);
  const hasBaiter = game.state.enemies.some((e) => e.type === 'BAITER') || game.state.warpIns.some((w) => w.type === 'BAITER');
  assert(hasBaiter, 'Baiter spawns when wave time exceeds threshold');

  // Clear all enemies to complete Wave 1
  game.state.enemies = [];
  game.state.warpIns = [];
  game.state.pendingWaves = [];
  const scoreBeforeClear = game.state.score;
  stepTicks(game, input, 2);

  assert.strictEqual(game.state.phase, 'WAVE_CLEAR', 'Transitions to WAVE_CLEAR');
  assert.strictEqual(game.state.wavesCompleted, 1, 'Waves completed incremented');
  assert.strictEqual(game.state.score, scoreBeforeClear + 10 * 100, 'Wave 1 awards 100 per surviving humanoid');

  // Advance through WAVE_CLEAR timer to start Wave 2
  stepTicks(game, input, 200);
  assert.strictEqual(game.state.phase, 'PLAYING', 'Wave 2 starts after celebration');
  assert.strictEqual(game.state.wave, 2, 'Wave number advances to 2');
});

// 10. Extra life every 2,000 pts and extra Smart Bomb every 10,000 pts
test('Extra lives awarded every 2,000 pts and Smart Bombs every 10,000 pts', () => {
  const game = GameMod.createGame({ storage: Storage });
  game.startNewGame();
  assert.strictEqual(game.state.lives, 10);
  assert.strictEqual(game.state.smartBombs, 3);

  game.addScore(10000);
  assert.strictEqual(game.state.lives, 15, '10,000 pts awards +5 extra lives (one per 2,000 pts)');
  assert.strictEqual(game.state.smartBombs, 4, '10,000 pts awards +1 Smart Bomb');
});

// 11. Game Over & Restart
test('Losing all lives triggers GAME_OVER and Restart resets state cleanly', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();

  for (let i = 0; i < 10; i++) {
    game.state.player.alive = true;
    game.state.player.invulnTimer = 0;
    game.killPlayer();
  }

  assert.strictEqual(game.state.lives, 0, 'Lives reach 0');
  assert.strictEqual(game.state.phase, 'GAME_OVER', 'Transitions to GAME_OVER');

  game.startNewGame();
  assert.strictEqual(game.state.phase, 'PLAYING', 'Restart enters PLAYING');
  assert.strictEqual(game.state.lives, 10, 'Lives reset to 10');
  assert.strictEqual(game.state.score, 0, 'Score reset to 0');
  assert.strictEqual(game.state.wave, 1, 'Wave reset to 1');
});

// 12. Verify generated PNG, WAV, and standalone HTML artifacts
test('Asset files have valid PNG/WAV headers and standalone HTML has no external script/css refs', () => {
  const png = fs.readFileSync(path.join(ROOT_DIR, 'assets', 'sprites', 'spritesheet.png'));
  assert.deepStrictEqual(png.slice(0, 4), Buffer.from([137, 80, 78, 71]), 'Valid PNG magic bytes');

  const wav = fs.readFileSync(path.join(ROOT_DIR, 'assets', 'audio', 'laser.wav'));
  assert.strictEqual(wav.slice(0, 4).toString('ascii'), 'RIFF', 'Valid WAV RIFF header');
  assert.strictEqual(wav.slice(8, 12).toString('ascii'), 'WAVE', 'Valid WAV WAVE header');

  const standalone = fs.readFileSync(path.join(ROOT_DIR, 'defender-standalone.html'), 'utf8');
  assert(!/<script\s+src=/i.test(standalone), 'Standalone HTML has no external <script src=...>');
  assert(!/<link\s+rel="stylesheet"/i.test(standalone), 'Standalone HTML has no external stylesheet link');
});

// 13. Regression: Lander descending toward distant humanoid stays above ground and abducts cleanly
test('Lander descending toward distant humanoid stays clamped above floor and captures', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();
  game.state.enemies = [];
  game.state.warpIns = [];
  game.state.pendingWaves = [];

  const h = game.state.humanoids[0];
  h.x = 2000;
  h.y = game.state.terrain.getHeightAt(2000) - 10;
  h.walkDir = 0; // keep stationary for deterministic test

  const lander = E.createEnemy('LANDER', 1700, 480, { vx: 0, vy: 0 });
  lander.state = 'DESCENDING';
  lander.targetHumanoidId = h.id;
  const keeper = E.createEnemy('POD', 4000, 220, { vx: 0, vy: 0 });
  game.state.enemies.push(lander, keeper);

  for (let i = 0; i < 360; i++) {
    stepTicks(game, input, 1);
    assert(lander.y < C.PLAYFIELD_BOTTOM, 'Lander never sinks below playfield bottom');
  }

  assert.strictEqual(h.state, 'ABDUCTED', 'Lander reaches and abducts distant humanoid');
  assert.strictEqual(lander.state, 'ASCENDING', 'Lander transitions to ASCENDING after capture');
});

// 14. Regression: Wave completes when primary wave foes are cleared even if Baiter & mines remain
test('Clearing primary wave enemies completes wave even if Baiter and mines remain', () => {
  const game = GameMod.createGame({ storage: Storage });
  const input = makeMockInput();
  game.startNewGame();
  game.state.enemies = [];
  game.state.warpIns = [];
  game.state.pendingWaves = [];

  const baiter = E.createEnemy('BAITER', 1200, 220, { vx: 0, vy: 0 });
  const lander = E.createEnemy('LANDER', 2400, 220, { vx: 0, vy: 0 });
  game.state.enemies.push(baiter, lander);
  game.state.mines.push(E.createMine(1300, 260));

  assert.strictEqual(game.state.getRemainingWaveEnemiesCount(), 1, 'Baiter not counted in wave foe count');

  // Destroy the last primary Lander while Baiter + mine are still alive
  game.destroyEnemy(lander, false);
  stepTicks(game, input, 2);

  assert.strictEqual(game.state.phase, 'WAVE_CLEAR', 'Wave completes even though Baiter was alive');
  assert.strictEqual(game.state.enemies.length, 0, 'Remaining Baiters cleared on WAVE_CLEAR');
  assert.strictEqual(game.state.mines.length, 0, 'Remaining mines cleared on WAVE_CLEAR');
});

console.log(`\nAll ${passed} automated tests passed!`);
