(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS;
  const Storage = Defender.Storage;
  const AudioMod = Defender.Audio;
  const InputMod = Defender.Input;
  const RendererMod = Defender.Renderer;
  const GameMod = Defender.Game;
  const UIMod = Defender.UI;

  function boot() {
    const canvas = document.getElementById('game-canvas');
    const cabinet = document.getElementById('arcade-cabinet');
    if (!canvas) return;

    canvas.width = C.SCREEN_W;
    canvas.height = C.SCREEN_H;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    const audio = AudioMod.createAudioEngine();
    const input = InputMod.createInputManager(Storage.getKeybindings());
    input.attach();

    const renderer = RendererMod.createRenderer();

    let ui = null;

    const game = GameMod.createGame({
      audio,
      storage: Storage,
      callbacks: {
        onGameOver: (stats) => {
          if (ui) ui.showGameOver(stats);
        },
      },
    });

    function toggleFullscreen() {
      if (
        root.webkit &&
        root.webkit.messageHandlers &&
        root.webkit.messageHandlers.defenderNative
      ) {
        root.webkit.messageHandlers.defenderNative.postMessage({ action: 'toggleFullscreen' });
        return;
      }
      const target = cabinet || document.documentElement;
      if (!document.fullscreenElement) {
        if (target.requestFullscreen) {
          target.requestFullscreen().catch(() => {});
        }
      } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    function toggleMute() {
      const cur = Storage.getSettings();
      const nextMuted = !cur.muted;
      Storage.saveSettings({ muted: nextMuted });
      if (ui) ui.applySettingsToDomAndAudio();
      const bezelMute = document.getElementById('btn-bezel-mute');
      if (bezelMute) bezelMute.textContent = nextMuted ? 'UNMUTE' : 'MUTE';
    }

    function startNewGameFromMenu() {
      audio.unlock();
      if (ui) ui.hideAll();
      input.setGameInputActive(true);
      game.startNewGame();
    }

    function handlePauseToggle() {
      if (game.state.phase === 'PLAYING' || game.state.phase === 'WAVE_CLEAR') {
        if (game.state.phase === 'PLAYING') {
          game.pauseGame();
          if (ui) ui.showScreen('PAUSE');
        }
      } else if (game.state.phase === 'PAUSED') {
        game.resumeGame();
        if (ui) ui.hideAll();
      }
    }

    ui = UIMod.createUIController({
      storage: Storage,
      audio,
      input,
      onStartGame: () => {
        game.startNewGame();
      },
      onResumeGame: () => {
        game.resumeGame();
      },
      onRestartGame: () => {
        game.startNewGame();
      },
      onReturnTitle: () => {
        game.returnToTitle();
      },
      onToggleFullscreen: toggleFullscreen,
      onBezelPause: handlePauseToggle,
    });

    ui.showScreen('TITLE');

    // Auto-pause when tab loses visibility during active gameplay
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && game.state.phase === 'PLAYING') {
        game.pauseGame();
        ui.showScreen('PAUSE');
      }
    });

    // Fixed physics timestep accumulator + independent rAF rendering
    let lastTime = performance.now();
    let accumulator = 0;
    const FIXED_DT = C.FIXED_DT;

    function frame(now) {
      const frameDt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      accumulator += frameDt;

      while (accumulator >= FIXED_DT) {
        input.beginTick();

        if (input.justPressed('FULLSCREEN')) {
          toggleFullscreen();
        }
        if (input.justPressed('MUTE')) {
          toggleMute();
        }
        if (input.justPressed('PAUSE')) {
          handlePauseToggle();
        }

        game.step(FIXED_DT, input);
        accumulator -= FIXED_DT;
      }

      renderer.render(ctx, game.state);
      requestAnimationFrame(frame);
    }

    const bezelMute = document.getElementById('btn-bezel-mute');
    if (bezelMute) {
      bezelMute.textContent = Storage.getSettings().muted ? 'UNMUTE' : 'MUTE';
    }

    requestAnimationFrame(frame);

    // Expose debug/test hook and native menu bridge cleanly
    Defender._instance = {
      game,
      ui,
      input,
      audio,
      startNewGame: startNewGameFromMenu,
      togglePause: handlePauseToggle,
      toggleMute,
    };
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
