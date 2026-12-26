/* Player preferences are independent of the save slot. */
(function (AC) {
  'use strict';
  const KEY = 'ashen-crown.options.v1';
  const $ = id => document.getElementById(id);
  const defaults = { quality: 'balanced', volume: 0.65, music: true, sensitivity: 1, reducedMotion: false };
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  const Options = {
    values: Object.assign({}, defaults, {
      quality: ['low', 'balanced', 'high'].includes(stored.quality) ? stored.quality : defaults.quality,
      volume: Number.isFinite(stored.volume) ? AC.U.clamp(stored.volume, 0, 1) : defaults.volume,
      music: stored.music !== false,
      sensitivity: Number.isFinite(stored.sensitivity) ? AC.U.clamp(stored.sensitivity, 0.3, 2) : 1,
      reducedMotion: stored.reducedMotion === true,
    }),
    init(game) {
      this.game = game;
      for (const id of ['btn-settings-title', 'btn-settings-pause']) $(id).addEventListener('click', () => this.open());
      $('btn-settings-close').addEventListener('click', () => this.close());
      $('opt-quality').addEventListener('change', e => this.set('quality', e.target.value));
      $('opt-volume').addEventListener('input', e => this.set('volume', Number(e.target.value)));
      $('opt-sensitivity').addEventListener('input', e => this.set('sensitivity', Number(e.target.value)));
      $('opt-music').addEventListener('change', e => this.set('music', e.target.checked));
      $('opt-motion').addEventListener('change', e => this.set('reducedMotion', e.target.checked));
      this.apply();
    },
    set(key, value) {
      if (key === 'quality' && !['low', 'balanced', 'high'].includes(value)) return;
      this.values[key] = value;
      try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch (e) {}
      this.apply();
      if (key === 'quality' && AC.Graphics) AC.Graphics.applyQuality();
    },
    apply() {
      const v = this.values;
      document.documentElement.classList.toggle('reduced-motion', v.reducedMotion);
      if (AC.Audio.setVolume) AC.Audio.setVolume(v.volume);
      if ($('opt-quality')) $('opt-quality').value = v.quality;
      if ($('opt-volume')) $('opt-volume').value = v.volume;
      if ($('opt-sensitivity')) $('opt-sensitivity').value = v.sensitivity;
      if ($('opt-music')) $('opt-music').checked = v.music;
      if ($('opt-motion')) $('opt-motion').checked = v.reducedMotion;
    },
    open() {
      const g = this.game;
      this.returnState = g.state;
      if (g.player) AC.Save.write(g);
      g.state = 'settings'; AC.Input.clear(); AC.UI.openScreen('settings');
      $('overlay').classList.add('solid'); this.apply(); AC.Save.refresh();
    },
    close() {
      const g = this.game;
      if (g.state !== 'settings') return;
      AC.UI.closeScreens(); AC.Input.clear();
      g.state = this.returnState || 'title';
      if (g.state === 'title') AC.UI.showTitle();
      else if (g.state === 'paused') AC.UI.showPause(g);
      else if (g.state === 'monolith') AC.UI.showMonolith(g);
      else g.state = 'playing';
    },
  };
  AC.Options = Options;
})(window.AC);
