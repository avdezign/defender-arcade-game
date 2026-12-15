(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS;
  const InputMod = Defender.Input;

  function createUIController(opts) {
    const { storage, audio, input, onStartGame, onResumeGame, onRestartGame, onReturnTitle, onToggleFullscreen } = opts;

    const overlays = {
      TITLE: document.getElementById('screen-title'),
      HIGH_SCORES: document.getElementById('screen-highscores'),
      CONTROLS: document.getElementById('screen-controls'),
      SOUND: document.getElementById('screen-sound'),
      PAUSE: document.getElementById('screen-pause'),
      GAME_OVER: document.getElementById('screen-gameover'),
    };

    const scanlineEl = document.getElementById('crt-scanlines');
    const controlStripEl = document.getElementById('control-strip');
    const highScoresBody = document.getElementById('highscores-tbody');
    const controlsGridEl = document.getElementById('controls-grid');
    const gamepadStatusEl = document.getElementById('gamepad-status');

    // Sound controls
    const chkMute = document.getElementById('opt-mute');
    const rngSfx = document.getElementById('opt-sfx-vol');
    const lblSfxVal = document.getElementById('opt-sfx-val');
    const rngMusic = document.getElementById('opt-music-vol');
    const lblMusicVal = document.getElementById('opt-music-val');
    const chkScanlines = document.getElementById('opt-scanlines');

    // Game Over elements
    const goScoreEl = document.getElementById('go-score');
    const goHighScoreEl = document.getElementById('go-highscore');
    const goWavesEl = document.getElementById('go-waves');
    const goRescuedEl = document.getElementById('go-rescued');
    const goDestroyedEl = document.getElementById('go-destroyed');
    const goRecordBox = document.getElementById('go-record-box');
    const goInitialsInput = document.getElementById('go-initials');
    const btnSaveScore = document.getElementById('btn-save-score');
    const goSavedMsg = document.getElementById('go-saved-msg');

    let returnScreen = 'TITLE';
    let lastGameOverStats = null;
    let scoreSubmitted = false;

    function hideAll() {
      Object.keys(overlays).forEach((k) => {
        if (overlays[k]) overlays[k].classList.add('hidden');
      });
    }

    function showScreen(name) {
      hideAll();
      if (name && overlays[name]) {
        overlays[name].classList.remove('hidden');
      }
      input.setGameInputActive(!name);

      if (name === 'HIGH_SCORES') renderHighScores();
      if (name === 'CONTROLS') renderControlsList();
      if (name === 'SOUND') syncSoundForm();
    }

    function applySettingsToDomAndAudio() {
      const s = storage.getSettings();
      if (audio) audio.setSettings(s);
      if (scanlineEl) {
        scanlineEl.classList.toggle('hidden', !s.scanlines);
      }
    }

    function syncSoundForm() {
      const s = storage.getSettings();
      chkMute.checked = Boolean(s.muted);
      rngSfx.value = String(Math.round(s.sfxVolume * 100));
      lblSfxVal.textContent = `${rngSfx.value}%`;
      rngMusic.value = String(Math.round(s.musicVolume * 100));
      lblMusicVal.textContent = `${rngMusic.value}%`;
      chkScanlines.checked = Boolean(s.scanlines);
    }

    function renderHighScores() {
      const scores = storage.getHighScores();
      highScoresBody.innerHTML = '';
      scores.forEach((entry, idx) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>#${idx + 1}</td>
          <td class="col-initials">${entry.initials}</td>
          <td class="col-score">${String(entry.score).padStart(7, '0')}</td>
          <td>W${entry.wave}</td>
          <td>${entry.rescued}</td>
        `;
        highScoresBody.appendChild(tr);
      });
    }

    function updateControlStrip() {
      if (!controlStripEl) return;
      const b = input.getBindings();
      const fmt = InputMod.formatKeyCode;
      controlStripEl.innerHTML = `
        <span><b>${fmt(b.UP)}/${fmt(b.DOWN)}</b> Move</span>
        <span><b>${fmt(b.LEFT)}/${fmt(b.RIGHT)}</b> Turn &amp; Thrust</span>
        <span><b>${fmt(b.THRUST)}</b> Thrust</span>
        <span><b>${fmt(b.REVERSE)}</b> Reverse</span>
        <span><b>${fmt(b.FIRE)}</b> Laser</span>
        <span><b>${fmt(b.SMART_BOMB)}</b> Smart Bomb</span>
        <span><b>${fmt(b.HYPERSPACE)}</b> Hyperspace</span>
        <span><b>${fmt(b.PAUSE)}</b> Pause</span>
        <span><b>${fmt(b.FULLSCREEN)}</b> Fullscreen</span>
        <span><b>${fmt(b.MUTE)}</b> Mute</span>
      `;
    }

    function renderControlsList() {
      const bindings = input.getBindings();
      controlsGridEl.innerHTML = '';

      Object.keys(C.ACTION_LABELS).forEach((action) => {
        const row = document.createElement('div');
        row.className = 'control-row';

        const label = document.createElement('span');
        label.className = 'control-label';
        label.textContent = C.ACTION_LABELS[action];

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'arcade-btn arcade-btn-sm key-bind-btn';
        btn.textContent = InputMod.formatKeyCode(bindings[action]);

        btn.addEventListener('click', () => {
          audio.unlock();
          audio.playUiSelect();
          document.querySelectorAll('.key-bind-btn').forEach((el) => el.classList.remove('listening'));
          btn.classList.add('listening');
          btn.textContent = 'PRESS KEY...';
          input.captureNextKey((newCode) => {
            btn.classList.remove('listening');
            if (newCode) {
              const updated = { ...input.getBindings(), [action]: newCode };
              input.setBindings(updated);
              storage.saveKeybindings(updated);
              updateControlStrip();
              audio.playUiConfirm();
            }
            renderControlsList();
          });
        });

        row.appendChild(label);
        row.appendChild(btn);
        controlsGridEl.appendChild(row);
      });

      updateGamepadIndicator();
    }

    function updateGamepadIndicator() {
      if (!gamepadStatusEl) return;
      gamepadStatusEl.textContent = input.isGamepadConnected()
        ? 'GAMEPAD DETECTED (Stick/D-Pad + Face Buttons + Triggers Active)'
        : 'NO GAMEPAD DETECTED (Connect a controller and press any button)';
    }

    function showGameOver(stats) {
      lastGameOverStats = stats;
      scoreSubmitted = false;
      const topScore = Math.max(stats.highScore, storage.getTopScore());

      goScoreEl.textContent = String(stats.score).padStart(7, '0');
      goHighScoreEl.textContent = String(topScore).padStart(7, '0');
      goWavesEl.textContent = String(stats.wavesCompleted);
      goRescuedEl.textContent = String(stats.humanoidsRescued);
      goDestroyedEl.textContent = String(stats.enemiesDestroyed);

      const qualifies = storage.qualifiesForHighScore(stats.score);
      goRecordBox.classList.toggle('hidden', !qualifies);
      goSavedMsg.classList.add('hidden');
      btnSaveScore.disabled = false;
      goInitialsInput.value = '';

      showScreen('GAME_OVER');
      if (qualifies) {
        setTimeout(() => goInitialsInput.focus(), 60);
      }
    }

    function bindEvents() {
      // Title buttons
      document.getElementById('btn-start').addEventListener('click', () => {
        audio.unlock();
        audio.playUiConfirm();
        hideAll();
        input.setGameInputActive(true);
        onStartGame();
      });

      document.getElementById('btn-highscores').addEventListener('click', () => {
        audio.unlock();
        audio.playUiSelect();
        returnScreen = 'TITLE';
        showScreen('HIGH_SCORES');
      });

      document.getElementById('btn-controls').addEventListener('click', () => {
        audio.unlock();
        audio.playUiSelect();
        returnScreen = 'TITLE';
        showScreen('CONTROLS');
      });

      document.getElementById('btn-sound').addEventListener('click', () => {
        audio.unlock();
        audio.playUiSelect();
        returnScreen = 'TITLE';
        showScreen('SOUND');
      });

      document.getElementById('btn-title-fullscreen').addEventListener('click', () => {
        audio.unlock();
        audio.playUiSelect();
        onToggleFullscreen();
      });

      // High Scores buttons
      document.getElementById('btn-hs-back').addEventListener('click', () => {
        audio.playUiSelect();
        showScreen(returnScreen);
      });

      document.getElementById('btn-hs-reset').addEventListener('click', () => {
        audio.playUiSelect();
        storage.resetHighScores();
        renderHighScores();
      });

      // Controls buttons
      document.getElementById('btn-ctrl-back').addEventListener('click', () => {
        input.cancelCapture();
        audio.playUiSelect();
        showScreen(returnScreen);
      });

      document.getElementById('btn-ctrl-reset').addEventListener('click', () => {
        input.cancelCapture();
        audio.playUiConfirm();
        const defaults = storage.resetKeybindings();
        input.setBindings(defaults);
        updateControlStrip();
        renderControlsList();
      });

      // Sound Settings controls
      chkMute.addEventListener('change', () => {
        storage.saveSettings({ muted: chkMute.checked });
        applySettingsToDomAndAudio();
      });

      rngSfx.addEventListener('input', () => {
        const val = Number(rngSfx.value) / 100;
        lblSfxVal.textContent = `${rngSfx.value}%`;
        storage.saveSettings({ sfxVolume: val });
        applySettingsToDomAndAudio();
      });

      rngMusic.addEventListener('input', () => {
        const val = Number(rngMusic.value) / 100;
        lblMusicVal.textContent = `${rngMusic.value}%`;
        storage.saveSettings({ musicVolume: val });
        applySettingsToDomAndAudio();
      });

      chkScanlines.addEventListener('change', () => {
        storage.saveSettings({ scanlines: chkScanlines.checked });
        applySettingsToDomAndAudio();
      });

      document.getElementById('btn-test-sfx').addEventListener('click', () => {
        audio.unlock();
        audio.playLaser();
      });

      document.getElementById('btn-sound-back').addEventListener('click', () => {
        audio.playUiSelect();
        showScreen(returnScreen);
      });

      // Pause buttons
      document.getElementById('btn-pause-resume').addEventListener('click', () => {
        audio.playUiConfirm();
        hideAll();
        input.setGameInputActive(true);
        onResumeGame();
      });

      document.getElementById('btn-pause-restart').addEventListener('click', () => {
        audio.playUiConfirm();
        hideAll();
        input.setGameInputActive(true);
        onRestartGame();
      });

      document.getElementById('btn-pause-sound').addEventListener('click', () => {
        audio.playUiSelect();
        returnScreen = 'PAUSE';
        showScreen('SOUND');
      });

      document.getElementById('btn-pause-controls').addEventListener('click', () => {
        audio.playUiSelect();
        returnScreen = 'PAUSE';
        showScreen('CONTROLS');
      });

      document.getElementById('btn-pause-title').addEventListener('click', () => {
        audio.playUiSelect();
        onReturnTitle();
        showScreen('TITLE');
      });

      // Game Over buttons
      btnSaveScore.addEventListener('click', () => {
        if (scoreSubmitted || !lastGameOverStats) return;
        const initials = (goInitialsInput.value || 'AAA').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'AAA';
        const updated = storage.addHighScore({
          initials,
          score: lastGameOverStats.score,
          wave: lastGameOverStats.wavesCompleted + 1,
          rescued: lastGameOverStats.humanoidsRescued,
        });
        scoreSubmitted = true;
        btnSaveScore.disabled = true;
        goSavedMsg.classList.remove('hidden');
        if (updated.length > 0) {
          goHighScoreEl.textContent = String(updated[0].score).padStart(7, '0');
        }
        audio.playUiConfirm();
      });

      document.getElementById('btn-go-play-again').addEventListener('click', () => {
        audio.unlock();
        audio.playUiConfirm();
        hideAll();
        input.setGameInputActive(true);
        onRestartGame();
      });

      document.getElementById('btn-go-title').addEventListener('click', () => {
        audio.playUiSelect();
        onReturnTitle();
        showScreen('TITLE');
      });

      // Quick bezel buttons
      const bezelFs = document.getElementById('btn-bezel-fullscreen');
      if (bezelFs) {
        bezelFs.addEventListener('click', () => {
          audio.unlock();
          onToggleFullscreen();
        });
      }
      const bezelPause = document.getElementById('btn-bezel-pause');
      if (bezelPause) {
        bezelPause.addEventListener('click', () => {
          audio.unlock();
          if (opts.onBezelPause) opts.onBezelPause();
        });
      }
      const bezelMute = document.getElementById('btn-bezel-mute');
      if (bezelMute) {
        bezelMute.addEventListener('click', () => {
          audio.unlock();
          const cur = storage.getSettings();
          storage.saveSettings({ muted: !cur.muted });
          applySettingsToDomAndAudio();
          bezelMute.textContent = !cur.muted ? 'UNMUTE' : 'MUTE';
        });
      }
    }

    bindEvents();
    applySettingsToDomAndAudio();
    updateControlStrip();

    return {
      showScreen,
      hideAll,
      showGameOver,
      applySettingsToDomAndAudio,
      updateControlStrip,
      updateGamepadIndicator,
    };
  }

  Defender.UI = {
    createUIController,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
