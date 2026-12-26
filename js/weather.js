/* ══════════════════════════════════════════════════════════════
   weather.js — time of day, rain and thunderstorms.

   The day phase runs 0..1:
     0.00 midnight · 0.25 dawn · 0.50 noon · 0.75 dusk
   A full cycle takes 300 seconds. Weather drifts between clear,
   rain and storm on its own timers; storms fire lightning + thunder.
   Both renderers read this module, so the sky matches in 2D and 3D.
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  const U = AC.U;

  const Weather = {
    phase: 0.82,          // title screen stays under a night sky
    cycleLength: 900,     // a 15-minute day leaves time to explore the new valley
    mode: 'clear',        // 'clear' | 'rain' | 'storm'
    target: 0,            // eased rain amount target
    amount: 0,            // current rain amount 0..1
    timer: 70,            // seconds until the next weather roll
    flash: 0,             // lightning flash 1 → 0
    thunderIn: 8,         // seconds until the next bolt
    boltSeed: 1,
    boltX: 0.5,

    /** A new pilgrimage begins at first light, under clear skies.
        The phase has to clear 0.284 before daylight() reaches 1 —
        0.22 is still night, and the world reads as an unlit box. */
    beginRun() {
      this.phase = 0.43;
      this.mode = 'clear';
      this.target = 0;
      this.amount = 0;
      this.timer = U.rand(45, 80);
      this.flash = 0;
      this.thunderIn = U.rand(6, 12);
    },

    update(dt, game) {
      this.phase = (this.phase + dt / this.cycleLength) % 1;

      this.timer -= dt;
      if (this.timer <= 0) this.shift();

      this.amount = U.damp(this.amount, this.target, 1.25, dt);

      if (this.mode === 'storm' && this.amount > 0.4) {
        this.thunderIn -= dt;
        if (this.thunderIn <= 0) {
          this.thunderIn = U.rand(5, 13);
          this.flash = 1;
          this.boltSeed = Math.floor(Math.random() * 1e6) + 1;
          this.boltX = U.rand(0.16, 0.84);
          AC.Audio.thunder();
          if (AC.UI && AC.UI.flash) AC.UI.flash('storm');
          if (AC.UI && AC.UI.lightning) AC.UI.lightning(this.bolt());
          if (game && game.cam) game.cam.shake = Math.max(game.cam.shake || 0, 2.6);
        }
      }
      this.flash = Math.max(0, this.flash - dt * 4.4);

      if (AC.Audio && AC.Audio.rain) AC.Audio.rain(this.rain());
    },

    /** Roll the next weather state. Clear is always the home state. */
    shift() {
      const r = Math.random();
      if (this.mode === 'clear') {
        if (r < 0.18) this.mode = 'storm';
        else if (r < 0.62) this.mode = 'rain';
        else this.mode = 'clear';
      } else if (this.mode === 'rain') {
        this.mode = r < 0.18 ? 'storm' : 'clear';
      } else {
        this.mode = r < 0.25 ? 'rain' : 'clear';
      }

      this.target = this.mode === 'clear' ? 0 : 1;
      this.timer = this.mode === 'clear' ? U.rand(50, 110)
        : this.mode === 'rain' ? U.rand(35, 75)
          : U.rand(22, 46);
    },

    /** Sun height, -1 (midnight) .. 1 (noon). */
    elevation() {
      return Math.sin((this.phase - 0.25) * U.TAU);
    },

    /** 0 = full night, 1 = full day. */
    daylight() {
      return U.clamp((this.elevation() + 0.16) / 0.36, 0, 1);
    },

    /** 0..1, peaks at sunrise and sunset. */
    twilight() {
      return U.clamp(1 - Math.abs(this.elevation()) / 0.3, 0, 1);
    },

    /** Effective rain strength (storms rain harder). */
    rain() {
      return U.clamp(this.amount * (this.mode === 'storm' ? 1.55 : 1), 0, 1);
    },

    isStorm() {
      return this.mode === 'storm' && this.amount > 0.3;
    },

    /** Deterministic bolt geometry for the SVG overlay, in 0..100 space. */
    bolt() {
      let seed = this.boltSeed || 1;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const x = this.boltX * 100;
      const main = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        main.push([x + (rnd() - 0.5) * 10 * t, -3 + 72 * t]);
      }
      const fmt = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
      const paths = [main.map(fmt).join(' ')];
      for (let b = 0; b < 3; b++) {
        const at = 2 + Math.floor(rnd() * 6);
        const start = main[at];
        const end = [start[0] + (rnd() - 0.5) * 14, start[1] + 6 + rnd() * 9];
        paths.push(`${fmt(start)} ${fmt(end)}`);
      }
      return paths;
    },

    /** Time-string for the HUD, e.g. "DUSK". */
    label() {
      const p = this.phase;
      if (p < 0.2 || p >= 0.82) return 'NIGHT';
      if (p < 0.3) return 'DAWN';
      if (p < 0.45) return 'MORNING';
      if (p < 0.62) return 'NOON';
      if (p < 0.75) return 'AFTERNOON';
      return 'DUSK';
    },
  };

  AC.Weather = Weather;
})(window.AC);
