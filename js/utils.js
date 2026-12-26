/* ══════════════════════════════════════════════════════════════
   utils.js — math, color, and misc helpers
   ══════════════════════════════════════════════════════════════ */
window.AC = window.AC || {};

(function (AC) {
  'use strict';

  const TAU = Math.PI * 2;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
  const rand = (min, max) => min + Math.random() * (max - min);
  const randInt = (min, max) => Math.floor(min + Math.random() * (max - min + 1));
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const chance = (p) => Math.random() < p;

  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  const dist2 = (ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay;
    return dx * dx + dy * dy;
  };
  const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);

  /** Shortest signed difference between two angles, in (-PI, PI]. */
  function angleDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    return d;
  }

  const lerpAngle = (a, b, t) => a + angleDiff(b, a) * t;

  const approach = (v, target, delta) =>
    v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);

  const smooth = (t) => t * t * (3 - 2 * t);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeIn = (t) => t * t * t;

  /** Distance from point P to segment AB. */
  function distToSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const len2 = abx * abx + aby * aby;
    if (len2 < 0.000001) return dist(px, py, ax, ay);
    let t = ((px - ax) * abx + (py - ay) * aby) / len2;
    t = clamp(t, 0, 1);
    return dist(px, py, ax + abx * t, ay + aby * t);
  }

  /** Hex (#rgb / #rrggbb) → rgba() string. */
  function rgba(hex, alpha) {
    if (!hex) return `rgba(255,255,255,${alpha})`;
    let h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  /** Lighten / darken a hex color by amount (-1..1). */
  function shade(hex, amt) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const f = (c) => clamp(Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt)), 0, 255);
    r = f(r); g = f(g); b = f(b);
    return `rgb(${r},${g},${b})`;
  }

  function formatTime(seconds) {
    const s = Math.floor(seconds);
    const m = Math.floor(s / 60);
    const rest = s % 60;
    return `${m}:${rest.toString().padStart(2, '0')}`;
  }

  AC.U = {
    TAU, clamp, lerp, damp, rand, randInt, pick, chance,
    dist, dist2, angleTo, angleDiff, lerpAngle, approach,
    smooth, easeOut, easeIn, distToSegment, rgba, shade, formatTime,
  };
})(window.AC);
