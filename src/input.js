(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS || {};

  function formatKeyCode(code) {
    if (!code) return '---';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    const map = {
      ArrowUp: 'UP',
      ArrowDown: 'DOWN',
      ArrowLeft: 'LEFT',
      ArrowRight: 'RIGHT',
      ShiftLeft: 'L-SHIFT',
      ShiftRight: 'R-SHIFT',
      ControlLeft: 'L-CTRL',
      ControlRight: 'R-CTRL',
      AltLeft: 'L-ALT',
      AltRight: 'R-ALT',
      Space: 'SPACE',
      Enter: 'ENTER',
      Escape: 'ESC',
      Tab: 'TAB',
    };
    return map[code] || code.toUpperCase();
  }

  function createInputManager(initialBindings) {
    let bindings = { ...(C.DEFAULT_KEYBINDINGS || {}), ...(initialBindings || {}) };
    const heldCodes = new Set();
    const pendingPresses = new Set();
    const tickJustPressed = new Set();
    const tickHeld = new Set();

    let capturingCallback = null;
    let gameInputActive = false;
    let gamepadConnected = false;
    let prevGamepadButtons = [];

    function isTextInputFocused() {
      if (typeof document === 'undefined') return false;
      const el = document.activeElement;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
    }

    function setBindings(next) {
      bindings = { ...(C.DEFAULT_KEYBINDINGS || {}), ...next };
    }

    function getBindings() {
      return { ...bindings };
    }

    function setGameInputActive(active) {
      gameInputActive = Boolean(active);
    }

    function captureNextKey(cb) {
      capturingCallback = cb;
    }

    function cancelCapture() {
      capturingCallback = null;
    }

    function onKeyDown(e) {
      if (capturingCallback) {
        e.preventDefault();
        e.stopPropagation();
        const cb = capturingCallback;
        capturingCallback = null;
        if (e.code !== 'Escape') {
          cb(e.code);
        } else {
          cb(null);
        }
        return;
      }

      if (isTextInputFocused()) return;

      const code = e.code;
      const boundCodes = new Set(Object.values(bindings));
      if (
        gameInputActive &&
        (boundCodes.has(code) ||
          code === 'Space' ||
          code === 'ArrowUp' ||
          code === 'ArrowDown' ||
          code === 'ArrowLeft' ||
          code === 'ArrowRight')
      ) {
        e.preventDefault();
      }

      if (!heldCodes.has(code)) {
        pendingPresses.add(code);
      }
      heldCodes.add(code);
    }

    function onKeyUp(e) {
      heldCodes.delete(e.code);
    }

    function clearAll() {
      heldCodes.clear();
      pendingPresses.clear();
      tickJustPressed.clear();
      tickHeld.clear();
    }

    function pollGamepad() {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
        gamepadConnected = false;
        return;
      }
      const pads = navigator.getGamepads();
      let pad = null;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) {
          pad = pads[i];
          break;
        }
      }
      if (!pad) {
        gamepadConnected = false;
        prevGamepadButtons = [];
        return;
      }
      gamepadConnected = true;

      const buttons = pad.buttons || [];
      const btnPressed = (idx) => Boolean(buttons[idx] && buttons[idx].pressed);
      const btnJust = (idx) => btnPressed(idx) && !prevGamepadButtons[idx];

      const axX = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;
      const axY = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;

      if (axY < -0.38 || btnPressed(12)) tickHeld.add('UP');
      if (axY > 0.38 || btnPressed(13)) tickHeld.add('DOWN');
      if (axX < -0.38 || btnPressed(14)) tickHeld.add('LEFT');
      if (axX > 0.38 || btnPressed(15)) tickHeld.add('RIGHT');

      // Right trigger / A / X for Thrust & Fire
      if (btnPressed(7) || (buttons[7] && buttons[7].value > 0.25)) tickHeld.add('THRUST');
      if (btnPressed(0) || btnPressed(2) || btnPressed(5)) tickHeld.add('FIRE');
      if (btnJust(1) || btnJust(6)) tickJustPressed.add('SMART_BOMB');
      if (btnJust(3)) tickJustPressed.add('HYPERSPACE');
      if (btnJust(4)) tickJustPressed.add('REVERSE');
      if (btnJust(9)) tickJustPressed.add('PAUSE');

      prevGamepadButtons = buttons.map((b) => Boolean(b && b.pressed));
    }

    // Call once at the start of every fixed simulation tick
    function beginTick() {
      tickJustPressed.clear();
      tickHeld.clear();

      const actions = Object.keys(bindings);
      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        const code = bindings[action];
        if (heldCodes.has(code)) {
          tickHeld.add(action);
        }
        if (pendingPresses.has(code)) {
          tickJustPressed.add(action);
        }
      }
      pendingPresses.clear();
      pollGamepad();
    }

    function isDown(action) {
      return tickHeld.has(action);
    }

    function justPressed(action) {
      return tickJustPressed.has(action);
    }

    function isGamepadConnected() {
      return gamepadConnected;
    }

    function attach() {
      if (typeof window === 'undefined') return;
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', clearAll);
    }

    function detach() {
      if (typeof window === 'undefined') return;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAll);
    }

    return {
      attach,
      detach,
      beginTick,
      isDown,
      justPressed,
      setBindings,
      getBindings,
      setGameInputActive,
      captureNextKey,
      cancelCapture,
      clearAll,
      isGamepadConnected,
    };
  }

  Defender.Input = {
    createInputManager,
    formatKeyCode,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
