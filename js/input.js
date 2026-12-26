/* ══════════════════════════════════════════════════════════════
   input.js — keyboard + mouse state, per-frame "just pressed"
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  const keys = new Set();
  const pressed = new Set();
  const mouse = {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    left: false,
    right: false,
    middle: false,
    leftPressed: false,
    rightPressed: false,
    middlePressed: false,
    // Free-view drag and zoom, consumed each frame by the 3D camera.
    dx: 0,
    dy: 0,
    wheel: 0,
  };

  const PREVENT = new Set([
    'Space', 'Tab', 'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyJ', 'KeyK', 'KeyM', 'KeyZ',
    'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyX', 'KeyN', 'KeyL', 'KeyB', 'KeyC', 'KeyV',
    'AltLeft', 'AltRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  ]);

  window.addEventListener('keydown', (e) => {
    if (PREVENT.has(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
  }, { passive: false });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    mouse.left = false;
    mouse.right = false;
    mouse.middle = false;
  });

  document.addEventListener('mousemove', (e) => {
    // Always accumulate movement: the 3D orbit camera consumes it only
    // while middle-dragging, while the look modes use it every frame.
    mouse.dx += e.movementX || 0;
    mouse.dy += e.movementY || 0;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });

  document.addEventListener('mousedown', (e) => {
    if (e.button === 0) { mouse.left = true; mouse.leftPressed = true; }
    if (e.button === 2) { mouse.right = true; mouse.rightPressed = true; }
    if (e.button === 1) {
      e.preventDefault();
      mouse.middle = true;
      mouse.middlePressed = true;
    }
  });

  document.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.left = false;
    if (e.button === 2) mouse.right = false;
    if (e.button === 1) mouse.middle = false;
  });

  document.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey) e.preventDefault();
    mouse.wheel += e.deltaY;
  }, { passive: false });

  const Input = {
    mouse,
    keys,
    isDown: (code) => keys.has(code),
    justPressed: (code) => pressed.has(code),
    anyJustPressed(...codes) { return codes.some((c) => pressed.has(c)); },
    clear() {
      keys.clear();
      pressed.clear();
      mouse.left = false;
      mouse.right = false;
      mouse.middle = false;
      mouse.leftPressed = false;
      mouse.rightPressed = false;
      mouse.middlePressed = false;
      mouse.dx = 0;
      mouse.dy = 0;
      mouse.wheel = 0;
    },
    endFrame() {
      pressed.clear();
      mouse.leftPressed = false;
      mouse.rightPressed = false;
      mouse.middlePressed = false;
      mouse.dx = 0;
      mouse.dy = 0;
      mouse.wheel = 0;
    },
  };

  AC.Input = Input;
})(window.AC);
