/* ══════════════════════════════════════════════════════════════
   views.js — camera view modes and mouse-look.

   Mode 0 — Classic: top-down / free orbit (middle-drag, wheel, C).
   Mode 1 — Third person: mouse-look orbits behind the pilgrim.
   Mode 2 — First person: mouse-look from the pilgrim's eyes.

   Mouse movement pans the view in every direction in modes 1 and 2.
   Both renderers read the same state, so view switching works in
   the 3D realm and the classic 2D realm alike.
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  const U = AC.U;

  const NAMES = ['TOP-DOWN VIEW', 'THIRD-PERSON VIEW', 'FIRST-PERSON VIEW'];

  const Views = {
    mode: 1,          // start in third person: mouse-look is live immediately
    yaw: 0,
    pitch: 0.06,
    dist: 150,

    name() { return NAMES[this.mode] || NAMES[0]; },

    reset() {
      this.yaw = 0;
      this.pitch = 0.06;
      this.dist = this.mode === 2 ? 0 : 150;
    },

    /** Cycle classic → third → first → classic. */
    cycle() {
      this.mode = (this.mode + 1) % 3;
      this.reset();
      return this.name();
    },

    /** Consume this frame's look input. Called while the world runs. */
    update(dt, game) {
      if (this.mode === 0) return;
      const m = AC.Input.mouse;

      // Mouse-look: the whole view pans with the pointer.
      const dx = m.dx || 0;
      const dy = m.dy || 0;
      const sensitivity = AC.Options ? AC.Options.values.sensitivity : 1;
      if (game.lockTarget && game.lockTarget.alive) {
        const e = game.lockTarget, p = game.player;
        if (p && AC.U.dist(p.x, p.y, e.x, e.y) <= 720) {
          const wanted = Math.atan2(-(e.x - p.x), -(e.y - p.y));
          this.yaw = U.lerpAngle(this.yaw, wanted, 1 - Math.exp(-9 * dt));
          this.pitch = U.damp(this.pitch, 0.06, 5, dt);
        } else game.lockTarget = null;
      } else if (dx || dy) {
        this.yaw -= dx * 0.0026 * sensitivity;
        this.pitch = U.clamp(this.pitch - dy * 0.0022 * sensitivity, -0.62, 0.92);
      }

      if (this.mode === 1 && m.wheel) {
        this.dist = U.clamp(this.dist + m.wheel * 0.28, 80, 460);
      }

      // Keep the yaw bounded so long play sessions cannot drift.
      const TAU = U.TAU;
      if (this.yaw > Math.PI) this.yaw -= TAU;
      else if (this.yaw < -Math.PI) this.yaw += TAU;
    },

    /** World heading the pilgrim aims along (0 = east, -PI/2 = north). */
    aimAngle() {
      return Math.atan2(-Math.cos(this.yaw), -Math.sin(this.yaw));
    },

    /** Unit look direction in world space (x, height, y). */
    direction() {
      const cp = Math.cos(this.pitch);
      return {
        x: -Math.sin(this.yaw) * cp,
        y: Math.sin(this.pitch),
        z: -Math.cos(this.yaw) * cp,
      };
    },

    /** Flat forward heading from the camera yaw. */
    forward() {
      return { x: -Math.sin(this.yaw), y: -Math.cos(this.yaw) };
    },
  };

  AC.Views = Views;
})(window.AC);
