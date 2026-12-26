/* ══════════════════════════════════════════════════════════════
   audio.js — tiny procedural sound synth (no asset files)
   Every sound is built from oscillators + noise on demand.
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let muted = false;
  let unlocked = false;
  let rainSrc = null;
  let rainGain = null;
  let volume = 0.65;
  let scoreTimer = 0;
  let scoreStep = 0;

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0.32 * volume;
      master.connect(ctx.destination);
    } catch (err) {
      ctx = null;
    }
  }

  function ready() {
    if (!ctx || muted) return false;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }

  function tone(opts) {
    if (!ready()) return;
    const {
      freq = 220, endFreq = freq, dur = 0.2, type = 'sine',
      gain = 0.2, delay = 0, attack = 0.008,
    } = opts;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, freq), t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function getNoise() {
    if (noiseBuffer) return noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 1.2);
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return noiseBuffer;
  }

  function noiseBurst(opts) {
    if (!ready()) return;
    const {
      dur = 0.2, gain = 0.18, freq = 1200, endFreq = freq,
      q = 0.9, filterType = 'bandpass', delay = 0, attack = 0.005,
    } = opts;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = getNoise();
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (endFreq !== freq) filter.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    const offset = Math.random() * 0.8;
    src.start(t0, offset);
    src.stop(t0 + dur + 0.05);
  }

  const Audio = {
    init,
    setVolume(value) {
      volume = AC.U.clamp(value, 0, 1);
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.32 * volume, ctx.currentTime, 0.06);
    },
    score(dt, game) {
      if (!AC.Options || !AC.Options.values.music || !game.player || game.state !== 'playing' || !ready()) return;
      scoreTimer -= dt;
      if (scoreTimer > 0) return;
      const tense = !!game.lockTarget || !!game.activeFieldBoss() || (game.boss && game.boss.awake && game.boss.alive);
      scoreTimer = tense ? 1.6 : 5.5;
      const roots = [55, 65.406, 49, 73.416];
      const root = roots[Math.floor(scoreStep / 2) % roots.length];
      scoreStep++;
      for (const [i, ratio] of [1, 1.5, 2.3784].entries()) tone({ freq: root * ratio, dur: tense ? 1.5 : 5.2, type: 'sine', gain: tense ? 0.045 : 0.035, attack: 0.45, delay: i * 0.12 });
      if (tense) tone({ freq: root * 0.5, endFreq: 28, dur: 0.5, gain: 0.075, type: 'triangle', attack: 0.01 });
    },
    unlock: init,
    toggle() {
      init();
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.32 * volume;
      return !muted;
    },
    isMuted: () => muted,
    enabled: () => !muted,

    attachUnlock() {
      if (unlocked) return;
      unlocked = true;
      const unlock = () => {
        init();
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock, { once: false });
      window.addEventListener('keydown', unlock, { once: false });
    },

    footstep(sprint, region) {
      const wet = region && ['swamp', 'lake', 'moor'].includes(region.biome);
      noiseBurst({ dur: wet ? .12 : .055, gain: sprint ? .075 : .045, freq: wet ? 420 : 720, endFreq: 180, q: .65, filterType: 'lowpass' });
      tone({ freq: sprint ? 88 : 110, endFreq: 52, dur: .055, gain: .025, type: 'sine' });
    },
    swing(heavy) {
      noiseBurst({ dur: heavy ? 0.3 : 0.16, gain: heavy ? 0.2 : 0.11, freq: 1900, endFreq: 380, q: 1.4 });
      tone({ freq: heavy ? 130 : 180, endFreq: 70, dur: 0.14, type: 'triangle', gain: 0.08 });
    },

    /** Continuous rain bed, driven by AC.Weather each frame. */
    rain(level) {
      if (!ready()) return;
      if (!rainSrc) {
        rainSrc = ctx.createBufferSource();
        rainSrc.buffer = getNoise();
        rainSrc.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1800;
        rainGain = ctx.createGain();
        rainGain.gain.value = 0;
        rainSrc.connect(filter);
        filter.connect(rainGain);
        rainGain.connect(master);
        rainSrc.start();
      }
      const target = Math.max(0, Math.min(1, level)) * 0.055;
      rainGain.gain.setTargetAtTime(target, ctx.currentTime, 0.55);
    },

    thunder() {
      noiseBurst({ dur: 1.7, gain: 0.2, freq: 260, endFreq: 55, filterType: 'lowpass', q: 0.6, delay: 0.08 });
      tone({ freq: 54, endFreq: 26, dur: 2.0, type: 'sawtooth', gain: 0.12, delay: 0.05 });
      noiseBurst({ dur: 0.4, gain: 0.1, freq: 1100, endFreq: 500, q: 0.8, filterType: 'bandpass' });
    },

    jump() {
      noiseBurst({ dur: 0.18, gain: 0.06, freq: 700, endFreq: 300, filterType: 'lowpass', q: 0.7 });
    },

    hit(heavy, crit) {
      tone({ freq: heavy ? 130 : 170, endFreq: 48, dur: heavy ? 0.24 : 0.16, type: 'sine', gain: heavy ? 0.32 : 0.22 });
      noiseBurst({ dur: 0.12, gain: 0.16, freq: heavy ? 900 : 1300, endFreq: 220, filterType: 'lowpass', q: 0.6 });
      if (crit) tone({ freq: 1320, endFreq: 1800, dur: 0.12, type: 'triangle', gain: 0.1, delay: 0.02 });
    },

    block() {
      tone({ freq: 760, endFreq: 380, dur: 0.09, type: 'square', gain: 0.09 });
      noiseBurst({ dur: 0.08, gain: 0.1, freq: 2400, endFreq: 1400, q: 2.2 });
    },

    hurt() {
      tone({ freq: 210, endFreq: 74, dur: 0.26, type: 'sawtooth', gain: 0.16 });
      noiseBurst({ dur: 0.2, gain: 0.12, freq: 700, endFreq: 180, filterType: 'lowpass', q: 0.7 });
    },

    dodge() {
      noiseBurst({ dur: 0.2, gain: 0.1, freq: 900, endFreq: 260, q: 0.8, filterType: 'bandpass' });
    },

    cast(id) {
      const map = {
        rhoc: [330, 660, 132],
        vael: [880, 1760, 440],
        mor: [220, 330, 220],
        ithra: [520, 780, 1040],
        karn: [160, 120, 90],
      };
      const f = map[id] || [440, 660, 880];
      tone({ freq: f[0], endFreq: f[1], dur: 0.34, type: 'triangle', gain: 0.12 });
      tone({ freq: f[1] / 2, endFreq: f[2], dur: 0.5, type: 'sine', gain: 0.1, delay: 0.03 });
      noiseBurst({ dur: 0.3, gain: 0.07, freq: 1800, endFreq: 500, q: 1.6 });
    },

    flask() {
      tone({ freq: 660, dur: 0.24, type: 'sine', gain: 0.11 });
      tone({ freq: 990, dur: 0.3, type: 'sine', gain: 0.08, delay: 0.08 });
      tone({ freq: 1320, dur: 0.4, type: 'sine', gain: 0.05, delay: 0.16 });
    },

    pickup() {
      tone({ freq: 820, endFreq: 1240, dur: 0.16, type: 'triangle', gain: 0.09 });
    },

    levelup() {
      [392, 523.25, 659.25, 784].forEach((f, i) =>
        tone({ freq: f, dur: 0.6, type: 'sine', gain: 0.1, delay: i * 0.07 }));
    },

    sentinelDown() {
      tone({ freq: 196, endFreq: 98, dur: 0.9, type: 'triangle', gain: 0.14 });
      tone({ freq: 294, endFreq: 147, dur: 0.8, type: 'sine', gain: 0.08, delay: 0.1 });
    },

    bossRoar() {
      tone({ freq: 92, endFreq: 36, dur: 1.5, type: 'sawtooth', gain: 0.22 });
      tone({ freq: 138, endFreq: 52, dur: 1.2, type: 'square', gain: 0.07, delay: 0.08 });
      noiseBurst({ dur: 1.4, gain: 0.14, freq: 420, endFreq: 90, filterType: 'lowpass', q: 0.8 });
    },

    death() {
      tone({ freq: 110, endFreq: 32, dur: 1.8, type: 'triangle', gain: 0.22 });
      noiseBurst({ dur: 1.2, gain: 0.1, freq: 300, endFreq: 60, filterType: 'lowpass', q: 0.7 });
    },

    victory() {
      [261.63, 329.63, 392, 523.25, 659.25].forEach((f, i) => {
        tone({ freq: f, dur: 2.6, type: 'sine', gain: 0.09, delay: i * 0.12 });
        tone({ freq: f / 2, dur: 3.0, type: 'triangle', gain: 0.045, delay: i * 0.12 });
      });
    },

    bossDie() {
      tone({ freq: 80, endFreq: 24, dur: 2.4, type: 'sawtooth', gain: 0.2 });
      noiseBurst({ dur: 2.0, gain: 0.14, freq: 500, endFreq: 50, filterType: 'lowpass', q: 0.6 });
    },

    /** Blackpowder: a sharp crack with a low, rolling tail. */
    shot(kind) {
      const cannon = kind === 'cannon';
      const scatter = kind === 'scatter';
      noiseBurst({
        dur: cannon ? 0.32 : scatter ? 0.26 : 0.18,
        gain: cannon ? 0.26 : scatter ? 0.22 : 0.17,
        freq: cannon ? 2600 : 3400,
        endFreq: cannon ? 260 : 500,
        filterType: 'lowpass',
        q: 0.7,
      });
      tone({
        freq: cannon ? 140 : 190,
        endFreq: cannon ? 42 : 60,
        dur: cannon ? 0.5 : 0.28,
        type: 'triangle',
        gain: cannon ? 0.24 : 0.15,
      });
      noiseBurst({
        dur: cannon ? 0.8 : 0.5,
        gain: cannon ? 0.1 : 0.06,
        freq: 900,
        endFreq: 120,
        filterType: 'lowpass',
        q: 0.5,
        delay: 0.05,
      });
    },

    click() {
      tone({ freq: 520, endFreq: 660, dur: 0.06, type: 'triangle', gain: 0.05 });
    },
  };

  AC.Audio = Audio;
})(window.AC);
