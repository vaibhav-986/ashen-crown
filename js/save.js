/* Versioned, validated local saves. Progress survives; encounters reset.
   Rest-point resumes avoid loading a character into an unseen enemy attack. */
(function (AC) {
  'use strict';
  const KEY = 'ashen-crown.dawn.save.v1', BACKUP = KEY + '.backup';
  const $ = id => document.getElementById(id);
  const int = (v, min, max, fallback = min) => Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : fallback;
  const num = (v, min, max, fallback = min) => Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  const ids = (v, allowed, cap = 100) => Array.isArray(v) ? [...new Set(v.filter(x => allowed.includes(x)))].slice(0, cap) : [];
  const Save = {
    timer: 0, lastSaved: null, available: true, disabled: false,
    init(game) {
      this.game = game;
      this.disabled = new URLSearchParams(location.search).get('demo') === '1' || new URLSearchParams(location.search).has('screen');
      $('btn-continue').addEventListener('click', () => this.load());
      $('btn-save').addEventListener('click', () => {
        if (this.write(game)) AC.UI.toast('PILGRIMAGE REMEMBERED', 'Progress saved. Continue resumes at your last rest point.', 3.5);
      });
      $('btn-export').addEventListener('click', () => this.export());
      $('save-import').addEventListener('change', e => this.import(e.target));
      window.addEventListener('pagehide', () => this.write(game));
      window.addEventListener('blur', () => this.write(game));
      this.refresh();
    },
    validate(raw) {
      if (!raw || raw.version !== 1 || !raw.player || typeof raw.player !== 'object') throw new Error('This is not a supported Ashen Crown save.');
      const d = AC.DATA, r = raw.player;
      const armaments = d.WEAPONS.concat(d.SECONDARIES);
      const find = id => armaments.find(w => w.id === id);
      if (!d.RACES.some(x => x.id === r.race) || !find(r.weapon) || !find(r.secondary)) throw new Error('The save contains an unknown bloodline or armament.');
      const p = { race: r.race, weapon: r.weapon, secondary: r.secondary };
      p.godRunes = ids(r.godRunes, d.GOD_RUNES.map(x => x.id), 2);
      if (!p.godRunes.length) throw new Error('The save has no god rune.');
      p.stats = {};
      for (const k of ['vigor', 'endurance', 'might', 'finesse', 'spirit']) p.stats[k] = int(r.stats && r.stats[k], 0, 1000);
      for (const k of ['level', 'xp', 'statPoints', 'statPointsTotal', 'runes']) p[k] = int(r[k], 0, 10000000);
      p.fragments = int(r.fragments, 0, 3); p.maxFlasks = int(r.maxFlasks, 3, 50, 3);
      p.weapons = ids(r.weapons, d.WEAPONS.map(x => x.id));
      for (const w of [p.weapon, p.secondary]) if (d.WEAPONS.some(x => x.id === w) && !p.weapons.includes(w)) p.weapons.push(w);
      p.armour = {};
      for (const slot of ['chest', 'head', 'charm']) {
        const piece = d.ARMOURS_BY_ID[r.armour && r.armour[slot]];
        p.armour[slot] = piece && piece.slot === slot ? piece.id : null;
      }
      p.pouch = {};
      for (const c of d.CONSUMABLES.concat(d.ARMOURS)) {
        const count = int(r.pouch && r.pouch[c.id], 0, 999);
        if (count) p.pouch[c.id] = count;
      }
      p.rites = { bought: {} };
      for (const k of ['damage', 'crit', 'flasks', 'dodge', 'ward']) p.rites[k] = num(r.rites && r.rites[k], 0, 1000);
      for (const b of d.BOONS) p.rites.bought[b.id] = int(r.rites && r.rites.bought && r.rites.bought[b.id], 0, b.max);
      const c = raw.chronicle || {};
      const chronicle = {
        guideMet: c.guideMet === true,
        memories: ids(c.memories, AC.Chronicle.MEMORIES.map(m => m.id)),
        fieldKills: ids(c.fieldKills, (AC.World.fieldBosses || []).map(x => x.id)),
        rewards: ids(c.rewards, ['memories', 'wardens', 'roads']),
        ending: ['dawn', 'keeper'].includes(c.ending) && raw.bossDefeated === true ? c.ending : null,
      };
      const ringEntered = raw.ringEntered === true;
      const fallback = ringEntered ? AC.World.start : AC.World.villageStart;
      // Only named, unlocked rest points are trusted as resume locations.
      let checkpoint = Object.assign({ name: ringEntered ? 'The Ashen Ring' : 'Hearthglen Village' }, fallback);
      const lit = ids(raw.merchantGifts, AC.World.waystones.map(w => w.id));
      const savedPoint = raw.checkpoint || {};
      const stone = AC.World.waystones.find(w => lit.includes(w.id) && w.name === savedPoint.name);
      if (stone) checkpoint = { x: stone.x + 55, y: stone.y + 55, name: stone.name };
      else if (ringEntered && savedPoint.name === 'The Ashen Monolith') checkpoint = { x: AC.World.monolith.x + 55, y: AC.World.monolith.y + 55, name: savedPoint.name };
      const sameWorld = raw.worldRevision === (AC.World.REVISION || 1);
      const lost = raw.lostRunes;
      const lostPos = lost && Number.isFinite(lost.x) && Number.isFinite(lost.y) ? AC.World.resolveCircle(num(lost.x,-4600,4600),num(lost.y,-4600,4600),15) : null;
      return {
        version: 1, worldRevision: AC.World.REVISION || 1, savedAt: typeof raw.savedAt === 'string' ? raw.savedAt.slice(0, 40) : '', player: p, chronicle,
        ringEntered, checkpoint, merchantGifts: lit,
        npcGifts: ids(raw.npcGifts, AC.World.npcs.map(x => x.id)),
        slainSentinels: ids(raw.slainSentinels, [0, 1, 2]),
        bossSpawned: raw.bossSpawned === true, bossDefeated: raw.bossDefeated === true,
        elapsed: num(raw.elapsed, 0, 10000000),
        stats: { deaths: int(raw.stats && raw.stats.deaths, 0, 1000000), kills: int(raw.stats && raw.stats.kills, 0, 10000000) },
        lostRunes: lostPos ? { x: lostPos.x, y: lostPos.y, amount: int(lost.amount, 0, 10000000) } : null,
        map: sameWorld && Array.isArray(raw.map) ? raw.map.filter(v => Array.isArray(v) && v.length === 2 && v.every(n => Number.isFinite(n) && Math.abs(n) <= 5000)).slice(0, 5000) : [],
        weather: { phase: sameWorld ? num(raw.weather && raw.weather.phase, 0, 1, 0.43) : 0.43 },
      };
    },
    read() {
      for (const key of [KEY, BACKUP]) {
        try {
          const text = localStorage.getItem(key);
          if (text && text.length <= 1000000) return this.validate(JSON.parse(text));
        } catch (err) { /* Try the last known good snapshot if the primary is damaged. */ }
      }
      return null;
    },
    snapshot(g) {
      const p = g.player;
      if (!p) return null;
      return {
        version: 1, worldRevision: AC.World.REVISION || 1, savedAt: new Date().toISOString(),
        player: {
          race: p.race.id, weapon: p.weapon.id, secondary: p.secondary.id, godRunes: p.godRunes,
          stats: p.stats, level: p.level, xp: p.xp, statPoints: p.statPoints, statPointsTotal: p.statPointsTotal,
          runes: p.runes, fragments: p.fragments, maxFlasks: p.maxFlasks, weapons: p.weapons,
          armour: Object.fromEntries(Object.entries(p.armour).map(([slot, piece]) => [slot, piece ? piece.id : null])),
          pouch: p.pouch, rites: p.rites,
        },
        checkpoint: g.checkpoint, ringEntered: g.ringEntered, slainSentinels: [...g.slainSentinels],
        npcGifts: [...g.npcGifts], merchantGifts: [...g.merchantGifts], bossSpawned: g.bossSpawned,
        bossDefeated: g.bossDefeated, stats: g.stats, elapsed: g.elapsed, lostRunes: g.lostRunes,
        chronicle: AC.Chronicle.state, map: AC.UI.getMap ? AC.UI.getMap() : [],
        weather: { phase: AC.Weather.phase },
      };
    },
    write(g = this.game) {
      if (this.disabled || !g || !g.player) return false;
      try {
        const data = this.validate(this.snapshot(g));
        const old = this.read();
        if (old) localStorage.setItem(BACKUP, JSON.stringify(old));
        localStorage.setItem(KEY, JSON.stringify(data));
        this.lastSaved = data.savedAt; this.available = true; this.timer = 15; this.wallSaved = Date.now();
        this.refresh(); return true;
      } catch (err) {
        this.available = false;
        if ($('save-status')) $('save-status').textContent = 'Local saving unavailable — export a backup from Settings.';
        return false;
      }
    },
    update(dt, g) {
      if (!g.player || g.state !== 'playing') return;
      this.timer -= dt;
      if (this.timer <= 0 || Date.now() - (this.wallSaved || 0) >= 15000) {
        this.write(g); this.timer = 15; this.wallSaved = Date.now();
      }
    },
    restore(data) {
      const s = this.validate(data), g = this.game, r = s.player, d = AC.DATA;
      AC.Audio.init(); g.resetRun();
      const p = new AC.Player(r.race, d.WEAPONS[0].id, r.godRunes[0], d.SECONDARIES[0].id);
      const weapons = d.WEAPONS.concat(d.SECONDARIES);
      p.weapon = weapons.find(x => x.id === r.weapon); p.secondary = weapons.find(x => x.id === r.secondary);
      for (const k of ['stats', 'level', 'xp', 'statPoints', 'statPointsTotal', 'runes', 'fragments', 'maxFlasks', 'weapons', 'pouch', 'rites', 'godRunes']) p[k] = r[k];
      for (const slot of ['chest', 'head', 'charm']) p.armour[slot] = d.ARMOURS_BY_ID[r.armour[slot]] || null;
      p.xpNext = d.xpForLevel(p.level); p.recalcDerived(true); p.flasks = p.maxFlasks;
      g.player = p; g.ringEntered = s.ringEntered; g.checkpoint = s.checkpoint;
      const pos = AC.World.resolveCircle(s.checkpoint.x, s.checkpoint.y, p.radius);
      p.x = pos.x; p.y = pos.y; p.iframeTimer = 2;
      g.slainSentinels = new Set(s.slainSentinels); g.sentinelsDown = g.slainSentinels.size;
      g.npcGifts = new Set(s.npcGifts); g.merchantGifts = new Set(s.merchantGifts);
      g.bossSpawned = s.bossSpawned; g.bossDefeated = s.bossDefeated; g.stats = s.stats;
      g.elapsed = s.elapsed; g.lostRunes = s.lostRunes; AC.Chronicle.state = s.chronicle;
      g.spawnEncounter(); g.spawnFieldBosses();
      AC.Weather.beginRun(); AC.Weather.phase = s.weather.phase;
      AC.Views.reset(); if (AC.Render.resetCamera) AC.Render.resetCamera();
      g.cam.x = p.x; g.cam.y = p.y; g.state = 'playing'; AC.Input.clear();
      AC.UI.beginRun(g); if (AC.UI.setMap) AC.UI.setMap(s.map);
      this.timer = 15;
      if (g.bossDefeated && !AC.Chronicle.state.ending) { g.state = 'victory'; AC.UI.showVictory(g); }
      else AC.UI.toast('THE ROAD REMEMBERS', `You return to ${s.checkpoint.name}. Progress is kept; the valley’s encounters are renewed.`, 5);
      return true;
    },
    load() {
      const data = this.read();
      if (!data) { AC.UI.toast('NO PILGRIMAGE FOUND', 'Start a journey or import a backup in Settings.', 4); return false; }
      try { return this.restore(data); } catch (e) { AC.UI.toast('SAVE COULD NOT BE READ', 'Your current journey has not been replaced.', 4); return false; }
    },
    refresh() {
      const saved = this.read(), b = $('btn-continue');
      if (b) { b.classList.toggle('hidden', !saved); b.disabled = !saved; }
      const note = $('continue-note');
      if (note) note.textContent = saved ? `Level ${saved.player.level} · ${saved.checkpoint.name}` : 'A new story in a valley that remembers.';
      if ($('save-status') && this.available) $('save-status').textContent = this.disabled ? 'Preview mode — autosave is disabled to protect your journey.' : 'Autosaves every 15 seconds and at milestones. Continue resumes at your last rest point.';
    },
    export() {
      const data = this.game.player ? this.validate(this.snapshot(this.game)) : this.read();
      if (!data) { AC.UI.toast('NOTHING TO EXPORT', 'Begin a pilgrimage first.', 3); return; }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = 'ashen-crown-pilgrimage.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    },
    async import(input) {
      const file = input.files && input.files[0]; input.value = '';
      if (!file) return;
      try {
        if (file.size > 1000000) throw new Error('Save backups must be smaller than 1 MB.');
        const data = this.validate(JSON.parse(await file.text()));
        if (!window.confirm('Replace your saved pilgrimage with this backup? Your current save will be kept as a recovery snapshot.')) return;
        const old = this.read();
        if (old) localStorage.setItem(BACKUP, JSON.stringify(old));
        localStorage.setItem(KEY, JSON.stringify(data));
        AC.Options.close(); this.restore(data); this.refresh();
      } catch (e) { AC.UI.toast('BACKUP NOT IMPORTED', 'Use a valid Ashen Crown JSON backup smaller than 1 MB. Your existing save is unchanged.', 5); }
    },
    KEY,
  };
  AC.Save = Save;
})(window.AC);
