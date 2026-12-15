(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS || (typeof require === 'function' ? require('./constants') : {});

  const STORAGE_KEYS = {
    HIGH_SCORES: 'defender_arcade_highscores_v1',
    SETTINGS: 'defender_arcade_settings_v1',
    KEYBINDINGS: 'defender_arcade_keybindings_v1',
  };

  const memoryFallback = {};

  const DEFAULT_HIGH_SCORES = [
    { initials: 'EUG', score: 25000, wave: 8, rescued: 14, date: '1981-02-01' },
    { initials: 'LAR', score: 18500, wave: 6, rescued: 11, date: '1981-02-01' },
    { initials: 'WIL', score: 14200, wave: 5, rescued: 9, date: '1981-02-01' },
    { initials: 'ARC', score: 10800, wave: 4, rescued: 7, date: '1981-02-01' },
    { initials: 'DEF', score: 7500, wave: 3, rescued: 5, date: '1981-02-01' },
    { initials: 'NEO', score: 5200, wave: 2, rescued: 4, date: '1981-02-01' },
    { initials: 'PLS', score: 3400, wave: 2, rescued: 2, date: '1981-02-01' },
    { initials: 'LND', score: 2000, wave: 1, rescued: 1, date: '1981-02-01' },
  ];

  const DEFAULT_SETTINGS = {
    muted: false,
    sfxVolume: 0.75,
    musicVolume: 0.45,
    scanlines: true,
  };

  function readRaw(key) {
    try {
      if (
        root.__DEFENDER_NATIVE_STORAGE__ &&
        Object.prototype.hasOwnProperty.call(root.__DEFENDER_NATIVE_STORAGE__, key)
      ) {
        return root.__DEFENDER_NATIVE_STORAGE__[key];
      }
      if (typeof root.localStorage !== 'undefined') {
        return root.localStorage.getItem(key);
      }
    } catch (_) {
      // Ignore storage access errors in restricted modes
    }
    return Object.prototype.hasOwnProperty.call(memoryFallback, key) ? memoryFallback[key] : null;
  }

  function writeRaw(key, value) {
    memoryFallback[key] = value;
    try {
      if (root.__DEFENDER_NATIVE_STORAGE__) {
        root.__DEFENDER_NATIVE_STORAGE__[key] = value;
      }
      if (
        root.webkit &&
        root.webkit.messageHandlers &&
        root.webkit.messageHandlers.defenderStorage
      ) {
        root.webkit.messageHandlers.defenderStorage.postMessage({ key, value });
      }
      if (typeof root.localStorage !== 'undefined') {
        root.localStorage.setItem(key, value);
      }
    } catch (_) {
      // Ignore quota / restricted storage errors
    }
  }

  function getHighScores() {
    const raw = readRaw(STORAGE_KEYS.HIGH_SCORES);
    if (!raw) return DEFAULT_HIGH_SCORES.map((entry) => ({ ...entry }));
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.slice(0, 10);
      }
    } catch (_) {
      // Fallback to defaults
    }
    return DEFAULT_HIGH_SCORES.map((entry) => ({ ...entry }));
  }

  function getTopScore() {
    const list = getHighScores();
    return list.length > 0 ? list[0].score : 0;
  }

  function qualifiesForHighScore(score) {
    if (score <= 0) return false;
    const list = getHighScores();
    if (list.length < 10) return true;
    return score > list[list.length - 1].score;
  }

  function addHighScore(entry) {
    const list = getHighScores();
    const cleanInitials = String(entry.initials || 'AAA')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3)
      .padEnd(3, 'A');
    const record = {
      initials: cleanInitials,
      score: Math.max(0, Math.floor(entry.score || 0)),
      wave: Math.max(1, Math.floor(entry.wave || 1)),
      rescued: Math.max(0, Math.floor(entry.rescued || 0)),
      date: new Date().toISOString().slice(0, 10),
    };
    list.push(record);
    list.sort((a, b) => b.score - a.score);
    const trimmed = list.slice(0, 10);
    writeRaw(STORAGE_KEYS.HIGH_SCORES, JSON.stringify(trimmed));
    return trimmed;
  }

  function resetHighScores() {
    const defaults = DEFAULT_HIGH_SCORES.map((entry) => ({ ...entry }));
    writeRaw(STORAGE_KEYS.HIGH_SCORES, JSON.stringify(defaults));
    return defaults;
  }

  function getSettings() {
    const raw = readRaw(STORAGE_KEYS.SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        muted: Boolean(parsed.muted),
        sfxVolume: typeof parsed.sfxVolume === 'number' ? parsed.sfxVolume : DEFAULT_SETTINGS.sfxVolume,
        musicVolume: typeof parsed.musicVolume === 'number' ? parsed.musicVolume : DEFAULT_SETTINGS.musicVolume,
        scanlines: typeof parsed.scanlines === 'boolean' ? parsed.scanlines : DEFAULT_SETTINGS.scanlines,
      };
    } catch (_) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(settings) {
    const merged = { ...getSettings(), ...settings };
    writeRaw(STORAGE_KEYS.SETTINGS, JSON.stringify(merged));
    return merged;
  }

  function getKeybindings() {
    const defaults = { ...(C.DEFAULT_KEYBINDINGS || {}) };
    const raw = readRaw(STORAGE_KEYS.KEYBINDINGS);
    if (!raw) return defaults;
    try {
      const parsed = JSON.parse(raw);
      return { ...defaults, ...parsed };
    } catch (_) {
      return defaults;
    }
  }

  function saveKeybindings(bindings) {
    const defaults = { ...(C.DEFAULT_KEYBINDINGS || {}) };
    const merged = { ...defaults, ...bindings };
    writeRaw(STORAGE_KEYS.KEYBINDINGS, JSON.stringify(merged));
    return merged;
  }

  function resetKeybindings() {
    const defaults = { ...(C.DEFAULT_KEYBINDINGS || {}) };
    writeRaw(STORAGE_KEYS.KEYBINDINGS, JSON.stringify(defaults));
    return defaults;
  }

  Defender.Storage = {
    getHighScores,
    getTopScore,
    qualifiesForHighScore,
    addHighScore,
    resetHighScores,
    getSettings,
    saveSettings,
    getKeybindings,
    saveKeybindings,
    resetKeybindings,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Defender.Storage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
