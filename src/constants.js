(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});

  const SCREEN_W = 960;
  const SCREEN_H = 600;
  const HUD_HEIGHT = 34;
  const RADAR_TOP = 34;
  const RADAR_HEIGHT = 70;
  const PLAYFIELD_TOP = RADAR_TOP + RADAR_HEIGHT + 2; // 106
  const PLAYFIELD_BOTTOM = SCREEN_H - 6; // 594
  const WORLD_WIDTH = 4800; // 5x screen width

  const FIXED_DT = 1 / 60;

  const PLAYER_CONSTANTS = {
    THRUST_ACCEL: 1500,
    MAX_VX: 680,
    FRICTION: 0.975, // per 60Hz tick
    VY_SPEED: 320,
    STARTING_LIVES: 10,
    STARTING_BOMBS: 3,
    HYPERSPACE_CHARGES_PER_WAVE: 3,
    HYPERSPACE_COOLDOWN: 2.0,
    HYPERSPACE_RISK: 0.1,
    RESPAWN_INVULN: 2.2,
    FIRE_COOLDOWN: 0.13,
    LASER_SPEED: 1550,
    LASER_LIFE: 0.52,
    LASER_LENGTH: 72,
    WIDTH: 38,
    HEIGHT: 18,
    CAMERA_LEAD: 180,
  };

  const HUMANOID_CONSTANTS = {
    COUNT: 10,
    WALK_SPEED: 18,
    GRAVITY: 230,
    MAX_FALL_SPEED: 290,
    SAFE_FALL_HEIGHT: 115,
    WIDTH: 12,
    HEIGHT: 22,
  };

  const SCORE_VALUES = {
    LANDER: 150,
    MUTANT: 150,
    BAITER: 200,
    BOMBER: 250,
    POD: 1000,
    SWARMER: 150,
    HUMANOID_RESCUE: 500,
  };

  function getSurvivalBonusPerHumanoid(wave) {
    return Math.min(500, Math.max(1, wave) * 100);
  }

  const REWARDS = {
    EXTRA_LIFE_INTERVAL: 2000,
    EXTRA_BOMB_INTERVAL: 10000,
  };

  const ENEMY_SPECS = {
    LANDER: {
      width: 26,
      height: 22,
      score: SCORE_VALUES.LANDER,
      color: '#39ff14',
      radarColor: '#39ff14',
      abductSpeed: 54,
      patrolSpeed: 95,
    },
    MUTANT: {
      width: 26,
      height: 24,
      score: SCORE_VALUES.MUTANT,
      color: '#ff2a85',
      radarColor: '#ff2a85',
      speedX: 250,
      speedY: 220,
    },
    BAITER: {
      width: 34,
      height: 16,
      score: SCORE_VALUES.BAITER,
      color: '#00f6ff',
      radarColor: '#00f6ff',
      speedX: 430,
      speedY: 270,
    },
    BOMBER: {
      width: 24,
      height: 24,
      score: SCORE_VALUES.BOMBER,
      color: '#b44cff',
      radarColor: '#c96eff',
      speedX: 135,
    },
    POD: {
      width: 28,
      height: 28,
      score: SCORE_VALUES.POD,
      color: '#ff9d00',
      radarColor: '#ffb300',
      speedX: 60,
      swarmerCount: 4,
    },
    SWARMER: {
      width: 16,
      height: 14,
      score: SCORE_VALUES.SWARMER,
      color: '#ff3b30',
      radarColor: '#ff5252',
      speedX: 330,
      speedY: 260,
    },
  };

  const DEFAULT_KEYBINDINGS = {
    UP: 'ArrowUp',
    DOWN: 'ArrowDown',
    LEFT: 'ArrowLeft',
    RIGHT: 'ArrowRight',
    THRUST: 'ShiftLeft',
    REVERSE: 'KeyR',
    FIRE: 'Space',
    SMART_BOMB: 'KeyB',
    HYPERSPACE: 'KeyH',
    PAUSE: 'KeyP',
    FULLSCREEN: 'KeyF',
    MUTE: 'KeyM',
  };

  const ACTION_LABELS = {
    UP: 'Move Up',
    DOWN: 'Move Down',
    LEFT: 'Turn & Thrust Left',
    RIGHT: 'Turn & Thrust Right',
    THRUST: 'Thrust (Facing)',
    REVERSE: 'Reverse 180°',
    FIRE: 'Fire Laser',
    SMART_BOMB: 'Smart Bomb',
    HYPERSPACE: 'Hyperspace',
    PAUSE: 'Pause / Menu',
    FULLSCREEN: 'Fullscreen',
    MUTE: 'Toggle Mute',
  };

  function getWaveConfig(wave) {
    const w = Math.max(1, wave);
    const landers = Math.min(26, 7 + w * 2);
    const bombers = w >= 2 ? Math.min(8, 1 + Math.floor(w * 0.8)) : 1;
    const pods = w >= 2 ? Math.min(5, Math.floor((w + 1) / 2)) : 0;
    const swarmers = w >= 3 ? Math.min(6, w - 2) : 0;
    const speedScale = Math.min(1.85, 1 + (w - 1) * 0.08);
    const aggression = Math.min(2.2, 1 + (w - 1) * 0.12);
    const baiterDelay = Math.max(22, 48 - (w - 1) * 3);
    const spawnInterval = Math.max(2.6, 5.2 - (w - 1) * 0.25);

    return {
      wave: w,
      landers,
      bombers,
      pods,
      swarmers,
      speedScale,
      aggression,
      baiterDelay,
      spawnInterval,
    };
  }

  Defender.CONSTANTS = {
    SCREEN_W,
    SCREEN_H,
    HUD_HEIGHT,
    RADAR_TOP,
    RADAR_HEIGHT,
    PLAYFIELD_TOP,
    PLAYFIELD_BOTTOM,
    WORLD_WIDTH,
    FIXED_DT,
    PLAYER: PLAYER_CONSTANTS,
    HUMANOID: HUMANOID_CONSTANTS,
    SCORE_VALUES,
    getSurvivalBonusPerHumanoid,
    REWARDS,
    ENEMY_SPECS,
    DEFAULT_KEYBINDINGS,
    ACTION_LABELS,
    getWaveConfig,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Defender.CONSTANTS;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
