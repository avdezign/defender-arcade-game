(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});

  function createAudioEngine() {
    let ctx = null;
    let sfxGain = null;
    let musicGain = null;
    let noiseBuffer = null;

    let settings = {
      muted: false,
      sfxVolume: 0.75,
      musicVolume: 0.45,
    };

    // Thrust loop nodes
    let thrustActive = false;
    let thrustGainNode = null;
    let thrustSource = null;
    let thrustHum = null;

    // Sequencer state
    let musicPlaying = false;
    let musicPaused = false;
    let musicTimer = null;
    let nextNoteTime = 0;
    let stepIndex = 0;

    // Original 1980s minor-key arcade synth progression (136 BPM, 16th-note steps)
    const STEP_DUR = 60 / 136 / 4;
    const BASS_SEQ = [
      55, 0, 55, 55, 65.41, 0, 55, 0,
      73.42, 0, 73.42, 65.41, 82.41, 0, 73.42, 0,
      49, 0, 49, 49, 55, 0, 65.41, 0,
      61.74, 0, 55, 0, 49, 61.74, 65.41, 0,
    ];
    const ARP_SEQ = [
      220, 261.63, 329.63, 440, 329.63, 261.63, 220, 329.63,
      293.66, 349.23, 440, 587.33, 440, 349.23, 293.66, 440,
      196, 246.94, 293.66, 392, 293.66, 246.94, 196, 293.66,
      246.94, 329.63, 392, 493.88, 392, 329.63, 246.94, 329.63,
    ];

    function ensureContext() {
      if (ctx) {
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          ctx.resume().catch(() => {});
        }
        return true;
      }
      const AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return false;
      try {
        ctx = new AudioCtx();
        sfxGain = ctx.createGain();
        musicGain = ctx.createGain();
        sfxGain.connect(ctx.destination);
        musicGain.connect(ctx.destination);
        applyVolumes();

        // Pre-build 1.5s white noise buffer
        const len = Math.floor(ctx.sampleRate * 1.5);
        noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        return true;
      } catch (_) {
        ctx = null;
        return false;
      }
    }

    function applyVolumes() {
      if (!ctx) return;
      const now = ctx.currentTime;
      const sfxLevel = settings.muted ? 0 : Math.max(0, Math.min(1, settings.sfxVolume));
      const musLevel = settings.muted ? 0 : Math.max(0, Math.min(1, settings.musicVolume));
      if (sfxGain) sfxGain.gain.setTargetAtTime(sfxLevel, now, 0.015);
      if (musicGain) musicGain.gain.setTargetAtTime(musLevel, now, 0.02);
    }

    function setSettings(next) {
      settings = { ...settings, ...next };
      applyVolumes();
    }

    function unlock() {
      ensureContext();
    }

    function playTone(type, freqStart, freqEnd, duration, volume, delay) {
      if (!ensureContext() || settings.muted) return;
      const now = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.01, duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(sfxGain);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    function playNoiseBurst(duration, filterFreqStart, filterFreqEnd, volume, filterType) {
      if (!ensureContext() || !noiseBuffer || settings.muted) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType || 'bandpass';
      filter.frequency.setValueAtTime(filterFreqStart, now);
      if (filterFreqEnd) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreqEnd), now + duration);
      }
      filter.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(sfxGain);
      src.start(now);
      src.stop(now + duration + 0.02);
    }

    function playLaser() {
      playTone('sawtooth', 1420, 210, 0.11, 0.16);
      playTone('square', 960, 180, 0.08, 0.08);
    }

    function playEnemyShot() {
      playTone('triangle', 640, 220, 0.09, 0.08);
    }

    function startThrust() {
      if (thrustActive) return;
      if (!ensureContext() || !noiseBuffer) return;
      const now = ctx.currentTime;

      thrustSource = ctx.createBufferSource();
      thrustSource.buffer = noiseBuffer;
      thrustSource.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);

      thrustHum = ctx.createOscillator();
      thrustHum.type = 'sawtooth';
      thrustHum.frequency.setValueAtTime(62, now);

      const humGain = ctx.createGain();
      humGain.gain.setValueAtTime(0.25, now);

      thrustGainNode = ctx.createGain();
      thrustGainNode.gain.setValueAtTime(0.0001, now);
      thrustGainNode.gain.linearRampToValueAtTime(0.14, now + 0.05);

      thrustSource.connect(filter);
      filter.connect(thrustGainNode);
      thrustHum.connect(humGain);
      humGain.connect(thrustGainNode);
      thrustGainNode.connect(sfxGain);

      thrustSource.start(now);
      thrustHum.start(now);
      thrustActive = true;
    }

    function stopThrust() {
      if (!thrustActive || !ctx) {
        thrustActive = false;
        return;
      }
      const now = ctx.currentTime;
      const g = thrustGainNode;
      const src = thrustSource;
      const hum = thrustHum;
      thrustActive = false;
      thrustGainNode = null;
      thrustSource = null;
      thrustHum = null;

      try {
        if (g) {
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(g.gain.value, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        }
        if (src) src.stop(now + 0.07);
        if (hum) hum.stop(now + 0.07);
      } catch (_) {
        // Ignore already stopped nodes
      }
    }

    function updateThrust(isThrusting) {
      if (isThrusting && !settings.muted) {
        startThrust();
      } else {
        stopThrust();
      }
    }

    function playEnemyExplosion(type) {
      const pitch = type === 'POD' ? 140 : type === 'SWARMER' ? 520 : 280;
      playNoiseBurst(0.24, 980, 90, 0.22, 'lowpass');
      playTone('sawtooth', pitch, 55, 0.22, 0.16);
    }

    function playPlayerExplosion() {
      stopThrust();
      playNoiseBurst(0.75, 1100, 48, 0.42, 'lowpass');
      playTone('sawtooth', 240, 34, 0.72, 0.28);
      playTone('square', 135, 28, 0.65, 0.2, 0.05);
    }

    function playSmartBomb() {
      playNoiseBurst(0.85, 2400, 55, 0.45, 'lowpass');
      playTone('sawtooth', 90, 28, 0.8, 0.35);
      playTone('square', 680, 110, 0.35, 0.18);
    }

    function playHyperspace() {
      playTone('sine', 180, 1480, 0.18, 0.2);
      playTone('square', 1320, 240, 0.22, 0.12, 0.08);
    }

    function playHumanoidAbduction() {
      playTone('square', 380, 760, 0.12, 0.14);
      playTone('square', 760, 420, 0.12, 0.14, 0.12);
      playTone('square', 420, 880, 0.14, 0.14, 0.24);
    }

    function playHumanoidRescue() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        playTone('triangle', f, f * 1.01, 0.11, 0.18, idx * 0.07);
      });
    }

    function playHumanoidFallLost() {
      playTone('sawtooth', 420, 95, 0.28, 0.16);
    }

    function playMutantTransform() {
      playTone('sawtooth', 160, 940, 0.16, 0.18);
      playTone('square', 940, 220, 0.2, 0.16, 0.14);
    }

    function playBaiterAlert() {
      playTone('square', 880, 1320, 0.09, 0.14);
      playTone('square', 880, 1320, 0.09, 0.14, 0.13);
    }

    function playExtraLife() {
      const notes = [440, 554.37, 659.25, 880, 1108.73];
      notes.forEach((f, idx) => {
        playTone('square', f, f, 0.1, 0.14, idx * 0.065);
      });
    }

    function playWaveComplete() {
      const notes = [392, 493.88, 587.33, 783.99, 987.77, 1174.66];
      notes.forEach((f, idx) => {
        playTone('triangle', f, f, 0.14, 0.18, idx * 0.08);
      });
    }

    function playGameOver() {
      stopThrust();
      const notes = [392, 349.23, 311.13, 261.63, 196];
      notes.forEach((f, idx) => {
        playTone('sawtooth', f, f * 0.94, 0.24, 0.2, idx * 0.18);
      });
    }

    function playUiSelect() {
      playTone('square', 520, 680, 0.05, 0.08);
    }

    function playUiConfirm() {
      playTone('square', 660, 990, 0.09, 0.12);
    }

    function scheduleMusicStep(step, time) {
      if (!ctx || !musicGain || settings.muted) return;

      const bassFreq = BASS_SEQ[step % BASS_SEQ.length];
      if (bassFreq > 0) {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(bassFreq, time);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(520, time);
        filter.frequency.exponentialRampToValueAtTime(160, time + STEP_DUR * 0.9);

        gain.gain.setValueAtTime(0.24, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + STEP_DUR * 0.95);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(musicGain);
        osc.start(time);
        osc.stop(time + STEP_DUR);
      }

      if (step % 2 === 0) {
        const arpFreq = ARP_SEQ[(step >> 1) % ARP_SEQ.length];
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(arpFreq, time);
        gain.gain.setValueAtTime(0.075, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + STEP_DUR * 1.6);
        osc.connect(gain);
        gain.connect(musicGain);
        osc.start(time);
        osc.stop(time + STEP_DUR * 1.7);
      }

      // Retro kick on beat
      if (step % 4 === 0) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(125, time);
        osc.frequency.exponentialRampToValueAtTime(38, time + 0.09);
        gain.gain.setValueAtTime(0.26, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
        osc.connect(gain);
        gain.connect(musicGain);
        osc.start(time);
        osc.stop(time + 0.11);
      } else if (step % 4 === 2 && noiseBuffer) {
        // Crisp synth hat
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 5500;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.055, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
        src.connect(hp);
        hp.connect(gain);
        gain.connect(musicGain);
        src.start(time);
        src.stop(time + 0.045);
      }
    }

    function schedulerTick() {
      if (!musicPlaying || musicPaused || !ctx) return;
      const horizon = ctx.currentTime + 0.12;
      while (nextNoteTime < horizon) {
        scheduleMusicStep(stepIndex, nextNoteTime);
        nextNoteTime += STEP_DUR;
        stepIndex = (stepIndex + 1) % 64;
      }
    }

    function startMusic() {
      if (!ensureContext()) return;
      if (musicPlaying) {
        musicPaused = false;
        return;
      }
      musicPlaying = true;
      musicPaused = false;
      nextNoteTime = ctx.currentTime + 0.05;
      stepIndex = 0;
      if (musicTimer) clearInterval(musicTimer);
      musicTimer = setInterval(schedulerTick, 35);
    }

    function pauseMusic() {
      musicPaused = true;
    }

    function resumeMusic() {
      if (!musicPlaying) return;
      if (ctx) nextNoteTime = ctx.currentTime + 0.05;
      musicPaused = false;
    }

    function stopMusic() {
      musicPlaying = false;
      musicPaused = false;
      if (musicTimer) {
        clearInterval(musicTimer);
        musicTimer = null;
      }
    }

    return {
      unlock,
      setSettings,
      playLaser,
      playEnemyShot,
      updateThrust,
      stopThrust,
      playEnemyExplosion,
      playPlayerExplosion,
      playSmartBomb,
      playHyperspace,
      playHumanoidAbduction,
      playHumanoidRescue,
      playHumanoidFallLost,
      playMutantTransform,
      playBaiterAlert,
      playExtraLife,
      playWaveComplete,
      playGameOver,
      playUiSelect,
      playUiConfirm,
      startMusic,
      pauseMusic,
      resumeMusic,
      stopMusic,
    };
  }

  Defender.Audio = {
    createAudioEngine,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
