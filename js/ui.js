/* ══════════════════════════════════════════════════════════════
   ui.js — menus, character creation, HUD, toasts
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  const U = AC.U;
  const D = AC.DATA;
  const TAU = U.TAU;

  let game = null;
  let selection = { race: null, weapon: null, secondary: null, god: null };
  let toastTimer = null;
  let zoneTimer = null;
  let dialogueTimer = null;
  let lightningTimer = null;

  const $ = (id) => document.getElementById(id);

  /* A hex colour with an alpha, for the field-boss bar so the bar can
     take the boss's own colour without needing a second palette. */
  function hexA(hex, a) {
    const h = String(hex || '#c9a45c').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const n = parseInt(full.slice(0, 6), 16);
    if (isNaN(n)) return `rgba(201,164,92,${a})`;
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return `rgba(${r},${g},${b},${a})`;
  }

  /* ─────────────────────── card builders ─────────────────────── */

  function reachLabel(w) {
    if (w.ranged) return 'Ranged';
    if (w.reach >= 110) return 'Long reach';
    if (w.reach >= 82) return 'Mid reach';
    return 'Short reach';
  }

  function weaponTags(w) {
    return [
      `<span class="tag good">Light ${w.light.damage}</span>`,
      `<span class="tag good">Heavy ${w.heavy.damage}</span>`,
      `<span class="tag">${reachLabel(w)}</span>`,
      `<span class="tag">${w.speedLabel}</span>`,
    ].join('');
  }

  function buildCreationCards() {
    const raceGrid = $('race-grid');
    const weaponGrid = $('weapon-grid');
    const secondaryGrid = $('secondary-grid');
    const godGrid = $('god-grid');
    raceGrid.innerHTML = '';
    weaponGrid.innerHTML = '';
    secondaryGrid.innerHTML = '';
    godGrid.innerHTML = '';

    for (const r of D.RACES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pick-card';
      b.dataset.kind = 'race';
      b.dataset.id = r.id;
      b.style.setProperty('--accent', r.accent);
      b.innerHTML = `
        <div class="pick-top">
          <span class="pick-name">${r.name}</span>
          <span class="pick-sub">${r.title}</span>
        </div>
        <p class="pick-blurb">${r.blurb}</p>
        <div class="pick-passive">
          <span>${r.passive}</span>
          <em>${r.passiveDesc}</em>
        </div>`;
      b.addEventListener('click', () => select('race', r.id));
      raceGrid.appendChild(b);
    }

    for (const w of D.WEAPONS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pick-card';
      b.dataset.kind = 'weapon';
      b.dataset.id = w.id;
      b.style.setProperty('--accent', w.accent);
      b.innerHTML = `
        <div class="pick-top">
          <span class="pick-name">${w.name}</span>
          <span class="pick-sub">${w.type}</span>
        </div>
        <p class="pick-blurb">${w.blurb}</p>
        <div class="pick-tags">${weaponTags(w)}</div>`;
      b.addEventListener('click', () => select('weapon', w.id));
      weaponGrid.appendChild(b);
    }

    /* The off-hand. A secondary is a different KIND of thing from
       the main armament, so its tags describe its role rather than
       repeating the primary's numbers. */
    for (const s of D.SECONDARIES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pick-card';
      b.dataset.kind = 'secondary';
      b.dataset.id = s.id;
      b.style.setProperty('--accent', s.accent);
      b.innerHTML = `
        <div class="pick-top">
          <span class="pick-name">${s.name}</span>
          <span class="pick-sub">${s.type}</span>
        </div>
        <p class="pick-blurb">${s.blurb}</p>
        <div class="pick-tags">
          <span class="tag good">Light ${s.light.damage}</span>
          <span class="tag good">Heavy ${s.heavy.damage}</span>
          <span class="tag">${s.ranged ? 'Off-hand ranged' : 'Off-hand melee'}</span>
          <span class="tag">${s.speedLabel}</span>
        </div>`;
      b.addEventListener('click', () => select('secondary', s.id));
      secondaryGrid.appendChild(b);
    }

    for (const r of D.GOD_RUNES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pick-card';
      b.dataset.kind = 'god';
      b.dataset.id = r.id;
      b.style.setProperty('--accent', r.accent);
      b.innerHTML = `
        <div class="pick-top">
          <span class="pick-name" style="color:${r.accent}">${r.glyph} ${r.name}</span>
          <span class="pick-sub">${r.god}</span>
        </div>
        <p class="pick-blurb">${r.desc}</p>
        <div class="pick-tags">
          <span class="tag good">${r.cost} focus</span>
          <span class="tag">${r.cooldown}s cooldown</span>
        </div>`;
      b.addEventListener('click', () => select('god', r.id));
      godGrid.appendChild(b);
    }
  }

  function select(kind, id) {
    selection[kind] = id;
    document.querySelectorAll(`.pick-card[data-kind="${kind}"]`).forEach((c) => {
      c.classList.toggle('selected', c.dataset.id === id);
    });
    updateSummary();
    AC.Audio.click();
  }

  function updateSummary() {
    const race = D.RACES.find((r) => r.id === selection.race);
    const weapon = D.WEAPONS.find((w) => w.id === selection.weapon);
    const secondary = D.SECONDARIES.find((s) => s.id === selection.secondary);
    const god = D.GOD_RUNES.find((r) => r.id === selection.god);
    const summary = $('creation-summary');
    const start = $('btn-start');

    const missing = [];
    if (!race) missing.push('a bloodline');
    if (!weapon) missing.push('an armament');
    if (!secondary) missing.push('an off-hand');
    if (!god) missing.push('a god rune');

    if (missing.length) {
      summary.innerHTML = `<span class="summary-empty">Still to choose: ${missing.join(', ')}.</span>`;
      start.disabled = true;
      return;
    }

    const hp = Math.round(120 * race.mods.hp);
    const stamina = Math.round(100 * race.mods.stamina);
    const fp = Math.round(60 * race.mods.fp);
    const speed = Math.round(66 * race.mods.speed * (1 - (weapon.slow || 0)) *
      (1 - (secondary.slow || 0) * 0.5));
    const dmg = race.mods.damage;

    summary.innerHTML = `
      <span class="sum-name">${race.name}</span>
      <span class="sum-dot">·</span>
      <span class="sum-name">${weapon.name}</span>
      <span class="sum-dot">·</span>
      <span class="sum-name" style="color:${secondary.accent}">${secondary.name}</span>
      <span class="sum-dot">·</span>
      <span class="sum-name" style="color:${god.accent}">${god.name}</span>
      <span class="stat-chip">HP <b>${hp}</b></span>
      <span class="stat-chip">STAM <b>${stamina}</b></span>
      <span class="stat-chip">FOCUS <b>${fp}</b></span>
      <span class="stat-chip">SPEED <b>${speed}</b></span>
      <span class="stat-chip">DMG <b>×${dmg.toFixed(2)}</b></span>`;
    start.disabled = false;
  }

  /* ───────────────────────── HUD ─────────────────────────────── */

  function buildRuneHud(gameRef) {
    const wrap = $('god-runes');
    const p = gameRef.player;
    if (!p) return;
    wrap.innerHTML = '';
    p.godRunes.forEach((id, i) => {
      const rune = D.GOD_RUNES.find((r) => r.id === id);
      if (!rune) return;
      const d = document.createElement('div');
      d.className = 'god-rune';
      d.dataset.id = id;
      d.style.setProperty('--rune', rune.accent);
      d.title = `${rune.name} — ${rune.desc} (${rune.cost} focus)`;
      d.innerHTML = `
        <span class="rune-key">${i === 0 ? 'T' : 'Y'}</span>
        <span class="rune-glyph">${rune.glyph}</span>
        <span class="rune-cd"></span>`;
      wrap.appendChild(d);
    });
  }

  function updateHud(gameRef) {
    const p = gameRef.player;
    if (!p) return;

    $('hp-fill').style.width = `${U.clamp((p.hp / p.maxHealth) * 100, 0, 100)}%`;
    $('hp-text').textContent = `${Math.ceil(Math.max(0, p.hp))} / ${p.maxHealth}`;
    $('st-fill').style.width = `${U.clamp((p.stamina / p.maxStamina) * 100, 0, 100)}%`;
    $('fp-fill').style.width = `${U.clamp((p.fp / p.maxFp) * 100, 0, 100)}%`;
    $('flask-count').textContent = p.flasks;
    $('loadout-line').textContent = p.secondary
      ? `${p.race.name} · ${p.weapon.name} + ${p.secondary.name}`
      : `${p.race.name} · ${p.weapon.name}`;
    $('rune-count').textContent = p.runes.toLocaleString();
    $('relic-count').textContent = `FRAGMENTS ✦ ${p.fragments} / 3`;

    const levelEl = $('level-badge');
    if (levelEl) {
      levelEl.textContent = `LEVEL ${p.level}`;
      levelEl.classList.toggle('has-points', p.statPoints > 0);
    }
    const xpEl = $('xp-bar');
    if (xpEl) {
      xpEl.style.width = `${U.clamp((p.xp / p.xpNext) * 100, 0, 100)}%`;
    }
    const ptsEl = $('point-badge');
    if (ptsEl) {
      ptsEl.textContent = p.statPoints > 0 ? `◆ ${p.statPoints} POINTS — press C` : '';
      ptsEl.classList.toggle('hidden', p.statPoints <= 0);
    }

    if (AC.Views) {
      const badge = $('view-badge');
      if (badge) {
        badge.textContent = ['TOP-DOWN', 'THIRD PERSON', 'FIRST PERSON'][AC.Views.mode];
      }
    }
    if (AC.Weather) {
      const wb = $('weather-badge');
      if (wb) wb.textContent = `${AC.Weather.mode.toUpperCase()} · ${AC.Weather.label()}`;
    }
    drawMinimap(gameRef);

    // god rune cooldowns
    $('god-runes').querySelectorAll('.god-rune').forEach((el) => {
      const id = el.dataset.id;
      const rune = D.GOD_RUNES.find((r) => r.id === id);
      if (!rune) return;
      const cd = p.godCd[id] || 0;
      const frac = U.clamp(cd / rune.cooldown, 0, 1);
      el.querySelector('.rune-cd').style.height = `${frac * 100}%`;
      el.classList.toggle('ready', frac <= 0);
      el.classList.toggle('no-fp', p.fp < rune.cost);
    });

    // boss bar
    const boss = gameRef.boss;
    const wrap = $('boss-wrap');
    if (boss && boss.awake && boss.alive) {
      wrap.classList.remove('hidden');
      $('boss-fill').style.width = `${U.clamp((boss.hp / boss.maxHp) * 100, 0, 100)}%`;
    } else {
      wrap.classList.add('hidden');
    }

    /* ── field boss bar ──────────────────────────────────────
       The big one. It belongs to whichever field boss is awake and
       close enough to matter, and it carries the boss's own colour so
       the bar on screen matches the thing standing in front of you. */
    const fbWrap = $('fboss-wrap');
    if (fbWrap) {
      const fb = gameRef.activeFieldBoss ? gameRef.activeFieldBoss() : null;
      if (fb && fb.alive && fb.awake) {
        const pct = U.clamp((fb.hp / fb.maxHp) * 100, 0, 100);
        if (fbWrap.classList.contains('hidden')) {
          fbWrap.classList.remove('hidden');
          // Restart the entrance animation on a fresh fight.
          fbWrap.style.animation = 'none';
          void fbWrap.offsetWidth;
          fbWrap.style.animation = '';
        }
        const accent = (fb.def && fb.def.accent) || '#c9a45c';
        fbWrap.style.setProperty('--fboss-glow', hexA(accent, 0.5));
        fbWrap.style.setProperty('--fboss-hi', hexA(accent, 0.95));
        fbWrap.style.setProperty('--fboss-mid', accent);
        fbWrap.style.setProperty('--fboss-lo', hexA(accent, 0.32));
        $('fboss-fill').style.width = `${pct}%`;
        $('fboss-ghost').style.width = `${pct}%`;
        $('fboss-name').textContent = fb.def.name.toUpperCase();
        $('fboss-hp').textContent = `${Math.max(0, Math.ceil(fb.hp))} / ${fb.maxHp}`;
        const phaseEl = $('fboss-phase');
        const two = fb.phase === 2;
        phaseEl.textContent = two ? 'PHASE II' : 'PHASE I';
        phaseEl.classList.toggle('two', two);
      } else if (!fbWrap.classList.contains('hidden')) {
        fbWrap.classList.add('hidden');
      }
    }

    // contextual hint
    const hint = $('hint');
    let text = '';
    if (gameRef.state === 'playing') {
      let nearNpc = null;
      for (const npc of AC.World.npcs || []) {
        if (U.dist(p.x, p.y, npc.x, npc.y) < 108) { nearNpc = npc; break; }
      }
      let nearMerchant = null;
      for (const m of AC.World.MERCHANTS || []) {
        if (U.dist(p.x, p.y, m.x, m.y) < 120) { nearMerchant = m; break; }
      }
      let nearStone = null;
      for (const w of AC.World.waystones || []) {
        if (U.dist(p.x, p.y, w.x, w.y) < 100) { nearStone = w; break; }
      }

      if (AC.Chronicle && AC.Chronicle.nearby(gameRef)) {
        text = '<b>F</b> — Read the memory';
      } else if (nearMerchant) {
        text = `<b>F</b> — Trade at ${nearMerchant.name}'s stall`;
      } else if (nearStone) {
        text = '<b>F</b> — Touch the waystone';
      } else if (nearNpc) {
        text = `<b>F</b> — Speak with ${nearNpc.name}`;
      } else if (p.statPoints > 0) {
        text = `<b>C</b> — Spend <b>${p.statPoints}</b> stat point${p.statPoints === 1 ? '' : 's'}`;
      } else if (!gameRef.ringEntered) {
        text = 'Follow the road north — <b>the Ashen Gate</b> awaits · <b>F</b> speaks to folk you pass';
      } else {
        const dgu = U.dist(p.x, p.y, AC.World.guide.x, AC.World.guide.y);
        const dm = U.dist(p.x, p.y, AC.World.monolith.x, AC.World.monolith.y);
        const dg = U.dist(p.x, p.y, AC.World.godflame.x, AC.World.godflame.y);
        if (dgu < 105) {
          text = '<b>F</b> — Speak with the guide';
        } else if (dm < 115) {
          text = '<b>F</b> — Touch the Ashen Monolith';
        } else if (dg < 120) {
          if (gameRef.sentinelsDown >= 3 && !gameRef.bossSpawned) {
            text = '<b>F</b> — Touch the Godflame';
          } else if (!gameRef.bossSpawned) {
            text = `The Godflame is cold — ${gameRef.sentinelsDown} / 3 Sentinels felled`;
          }
        } else if (gameRef.lostRunes) {
          text = 'Your lost runes lie where you fell';
        } else {
          const region = AC.World.regionAt(p.x, p.y);
          if (region) text = `${region.name} — <b>Tab</b> for the valley map`;
        }
      }
    }
    if (text) {
      hint.innerHTML = text;
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }
  }

  /* ─────────────────────── minimap ───────────────────────────── */

  /* The map has two zooms. Close in, it is a local survey of the
     ground around the pilgrim; zoomed out, it is the whole valley
     with its regions, roads and waystones.

     The ground is drawn live rather than from a cached picture, so
     it stays sharp at both zooms, but everything is culled to the
     visible disc first — at close range only a handful of the five
     hundred-odd scattered things are in frame. */
  const MAP_LOCAL_SPAN = 1500;
  const MAP_WORLD_SPAN = 9600;

  /* The map is drawn in logical units and the canvas backing store is
     twice that, so the ink is crisp on a high-DPI screen without
     every size having to be scaled by hand. */
  const MAP_PX = 232;

  let mapZoom = 0;         // 0 = local, 1 = world
  let mapSpan = MAP_LOCAL_SPAN;

  /* The scratch layer the ground ink is drawn into before it is
     masked with the chart. */
  let inkCanvas = null;
  let inkCtx = null;

  /* How far the pilgrim must walk before the ground around them is
     charted. Everything inside this radius is drawn; everything
     outside is left dark until it is earned. */
  const FOG_RADIUS = 900;

  /* Terrain ink, keyed by the kind of thing that stands on it. Each
     biome gets its own handwriting, so the map reads as country
     rather than as a pile of coloured blobs. `s` is the size at the
     valley zoom; the local survey draws them larger, because a tree
     that fills a pixel and a half tells the pilgrim nothing. */
  const PROP_INK = {
    tree: { c: 'rgba(86,124,78,.85)', s: 1.4 },
    rock: { c: 'rgba(150,146,156,.8)', s: 1.0 },
    grave: { c: 'rgba(190,182,166,.85)', s: 1.0 },
    bone: { c: 'rgba(222,216,202,.85)', s: 1.2 },
    reed: { c: 'rgba(146,132,78,.8)', s: 1.1 },
    stone: { c: 'rgba(164,154,172,.8)', s: 1.2 },
    emberrock: { c: 'rgba(224,120,60,.9)', s: 1.3 },
    obelisk: { c: 'rgba(172,142,214,.9)', s: 1.4 },
  };

  /* The ground the pilgrim has walked. Fog of war is drawn as a dark
     sheet with holes punched in it, so the chart shows through
     where they have been and is covered everywhere else. Visited
     ground is remembered, so walking back and forth does not
     re-darken ground already known. */
  const visited = [];
  const visitedKey = new Set();
  const VISIT_CELL = 120;

  function markVisited(x, y) {
    const gx = Math.round(x / VISIT_CELL);
    const gy = Math.round(y / VISIT_CELL);
    const key = gx + ':' + gy;
    if (visitedKey.has(key)) return false;
    visitedKey.add(key);
    visited.push([x, y]);
    // Punch the new ground out of the fog straight away.
    clearFog(x, y);
    return true;
  }

  /* The village and the Ring are known from the start: the pilgrim
     was told about them, and the road out of the gate is the one
     path the game points at. */
  function seedVisited() {
    markVisited(AC.World.villageStart.x, AC.World.villageStart.y);
    markVisited(0, 0);
    markVisited(AC.World.guide.x, AC.World.guide.y);
    markVisited(AC.World.portal.x, AC.World.portal.y);
  }

  /* The chart mask, in world space: white where the pilgrim has
     walked, transparent everywhere else. The ground detail is drawn
     into a scratch layer and masked with this, so unexplored country
     shows its shape and colour but not its trees — the map is foggy,
     not blind. */
  let maskCanvas = null;
  let maskCtx = null;
  const MASK_PX = 1024;       // pixels across the whole valley

  function buildMask() {
    if (maskCanvas) return;
    maskCanvas = document.createElement('canvas');
    maskCanvas.width = MASK_PX;
    maskCanvas.height = MASK_PX;
    maskCtx = maskCanvas.getContext('2d');
  }

  function maskX(x) { return MASK_PX / 2 + x * (MASK_PX / (AC.World.WORLD_RADIUS * 2)); }
  function maskY(y) { return MASK_PX / 2 + y * (MASK_PX / (AC.World.WORLD_RADIUS * 2)); }

  /** Mark one patch of ground as charted. */
  function clearFog(x, y) {
    buildMask();
    const g = maskCtx;
    const r = FOG_RADIUS * (MASK_PX / (AC.World.WORLD_RADIUS * 2));
    const grad = g.createRadialGradient(maskX(x), maskY(y), r * 0.35, maskX(x), maskY(y), r);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(maskX(x), maskY(y), r, 0, TAU);
    g.fill();
  }

  /** Lay the whole sheet down again — used when a run begins. */
  function resetFog() {
    buildMask();
    maskCtx.clearRect(0, 0, MASK_PX, MASK_PX);
    for (const v of visited) clearFog(v[0], v[1]);
  }

  function drawMinimap(gameRef) {
    const c = $('minimap');
    if (!c || !gameRef.player) return;
    const g = c.getContext('2d');
    const p = gameRef.player;

    /* The map is drawn in logical units and the canvas backing store
       may be twice that, so the ink stays crisp on a high-DPI screen
       without every size having to be scaled by hand. */
    const px = c.width / MAP_PX;
    g.setTransform(px, 0, 0, px, 0, 0);
    const S = MAP_PX;
    const R = S / 2;

    // Ease between the two zoom levels.
    const targetSpan = mapZoom ? MAP_WORLD_SPAN : MAP_LOCAL_SPAN;
    mapSpan += (targetSpan - mapSpan) * 0.18;
    const k = S / mapSpan;

    // The map is centred on the pilgrim in local mode, and on the
    // world origin in world mode.
    const ox = mapZoom ? 0 : p.x;
    const oy = mapZoom ? 0 : p.y;
    const mx = (x) => R + (x - ox) * k;
    const my = (y) => R + (y - oy) * k;

    // Remember where the pilgrim has walked, so the chart fills in.
    markVisited(p.x, p.y);

    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath();
    g.arc(R, R, R - 2, 0, TAU);
    g.clip();

    const bg = g.createRadialGradient(R, R * 0.8, 10, R, R, R);
    bg.addColorStop(0, '#1b1621');
    bg.addColorStop(1, '#08070b');
    g.fillStyle = bg;
    g.fillRect(0, 0, S, S);

    /* ── the ground ───────────────────────────────────────────
       The country itself: region washes, the mountain wall, the
       old tracks, and the ink of every tree, rib, reed and
       boulder standing on it. Only what is inside the visible disc
       is drawn, so the local survey costs almost nothing and the
       valley view costs one pass over the scattered props. */
    const half = R / k;               // world units visible left of centre
    const visX0 = ox - half, visX1 = ox + half;
    const visY0 = oy - half, visY1 = oy + half;

    // Named regions, each tinted. A region the pilgrim stands in
    // washes the whole map with its colour, so a local map in the
    // middle of nowhere still shows what biome it is.
    const paintCountry = (ctx, alpha, wash) => {
      for (const region of AC.World.REGIONS || []) {
        const d = U.dist(p.x, p.y, region.x, region.y);
        if (d < region.r) {
          // Standing inside it — the whole map takes its colour. The
          // wash is drawn once, beneath the ground ink, so the trees
          // and ribs still read on top of it.
          ctx.fillStyle = hexA(region.tint, (mapZoom ? 0.3 : 0.2) * wash);
          ctx.fillRect(0, 0, S, S);
          continue;
        }
        ctx.beginPath();
        ctx.arc(mx(region.x), my(region.y), region.r * k, 0, TAU);
        ctx.fillStyle = hexA(region.tint, (mapZoom ? 0.3 : 0.16) * alpha);
        ctx.fill();
        ctx.strokeStyle = hexA(region.tint, (mapZoom ? 0.55 : 0.3) * alpha);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    };

    /* ── the country ──────────────────────────────────────────
       The shape of the valley is always known — a pilgrim can see
       the mountains and hear the names of the places. Only the
       detail of the ground is earned by walking it. So the country
       is painted twice: once faint, everywhere, and once full
       strength, but only where the pilgrim has been. */
    paintCountry(g, 0.34, 1);

    if (!inkCanvas) {
      inkCanvas = document.createElement('canvas');
      inkCanvas.width = MAP_PX;
      inkCanvas.height = MAP_PX;
      inkCtx = inkCanvas.getContext('2d');
    }
    inkCtx.setTransform(1, 0, 0, 1, 0, 0);
    inkCtx.clearRect(0, 0, MAP_PX, MAP_PX);

    // The mountain wall that closes the valley in.
    for (const m of AC.World.mountains || []) {
      if (m.x < visX0 - m.r || m.x > visX1 + m.r) continue;
      if (m.y < visY0 - m.r || m.y > visY1 + m.r) continue;
      const r = m.r * k;
      if (r < 0.8) continue;
      inkCtx.beginPath();
      inkCtx.arc(mx(m.x), my(m.y), r, 0, TAU);
      inkCtx.fillStyle = 'rgba(96,92,110,.26)';
      inkCtx.fill();
      inkCtx.strokeStyle = 'rgba(150,146,168,.20)';
      inkCtx.lineWidth = 0.8;
      inkCtx.stroke();
    }

    // The old tracks, worn into the ground.
    inkCtx.lineCap = 'round';
    inkCtx.lineJoin = 'round';
    for (const r of AC.World.mapRoads || []) {
      inkCtx.beginPath();
      let started = false;
      for (let i = 0; i < r.pts.length; i++) {
        const pt = r.pts[i];
        const inView = pt[0] >= visX0 - 300 && pt[0] <= visX1 + 300 &&
          pt[1] >= visY0 - 300 && pt[1] <= visY1 + 300;
        if (!inView) { started = false; continue; }
        if (!started) { inkCtx.moveTo(mx(pt[0]), my(pt[1])); started = true; }
        else inkCtx.lineTo(mx(pt[0]), my(pt[1]));
      }
      inkCtx.strokeStyle = 'rgba(158,142,116,.40)';
      inkCtx.lineWidth = Math.max(1, r.width * k * 0.5);
      inkCtx.stroke();
      inkCtx.strokeStyle = 'rgba(206,190,158,.18)';
      inkCtx.lineWidth = Math.max(0.6, r.width * k * 0.22);
      inkCtx.stroke();
    }

    /* ── the ground ink ───────────────────────────────────────
       Every tree, rib, reed and boulder standing on the country.
       It is drawn into a scratch layer and then masked with the
       chart, so the pilgrim sees the detail of the ground they have
       walked and only the shape of the ground they have not. */
    for (const prop of AC.World.regionProps || []) {
      if (prop.x < visX0 || prop.x > visX1) continue;
      if (prop.y < visY0 || prop.y > visY1) continue;
      const ink = PROP_INK[prop.type];
      if (!ink) continue;
      // Close in, the ground is drawn larger — a tree the size of a
      // pixel tells the pilgrim nothing about where they are.
      const s = ink.s * (mapZoom ? 1 : 2.1);
      inkCtx.beginPath();
      inkCtx.arc(mx(prop.x), my(prop.y), s, 0, TAU);
      inkCtx.fillStyle = ink.c;
      inkCtx.fill();
    }

    // Mask the ground with the charted country, then lay it over
    // the faint version.
    const MK = AC.World.WORLD_RADIUS;
    const mk = MASK_PX / (MK * 2);
    inkCtx.globalCompositeOperation = 'destination-in';
    inkCtx.save();
    inkCtx.translate(R, R);
    inkCtx.scale(k / mk, k / mk);
    inkCtx.translate(-(ox * mk + MASK_PX / 2), -(oy * mk + MASK_PX / 2));
    inkCtx.imageSmoothingEnabled = true;
    inkCtx.drawImage(maskCanvas, 0, 0);
    inkCtx.restore();
    inkCtx.globalCompositeOperation = 'source-over';

    g.drawImage(inkCanvas, 0, 0);
    paintCountry(g, 0.66, 0);
    if (AC.World.drawWater) AC.World.drawWater(g, mx, my, k, { water:'#3987e5', light:'#3987e5', shore:'#199e70', road:'#d95926' });

    // The reachable world edge.
    g.beginPath();
    g.arc(mx(0), my(0), (AC.World.WORLD_RADIUS - 80) * k, 0, TAU);
    g.strokeStyle = 'rgba(120,108,128,.18)';
    g.lineWidth = 1;
    g.stroke();

    // The Ashen Ring.
    g.beginPath();
    g.arc(mx(0), my(0), AC.World.RADIUS * k, 0, TAU);
    g.fillStyle = 'rgba(61,113,69,.45)';
    g.fill();
    g.strokeStyle = 'rgba(201,164,92,.5)';
    g.lineWidth = 1.6;
    g.stroke();

    // The pilgrim road.
    const road = AC.World.road;
    g.strokeStyle = '#d95926';
    g.lineWidth = Math.max(1.2, road.width * k * .35);
    g.beginPath();
    for (let y=road.from; y<=road.to; y+=60) { const x=AC.World.roadX ? AC.World.roadX(y) : road.x; if(y===road.from)g.moveTo(mx(x),my(y));else g.lineTo(mx(x),my(y)); }
    g.stroke();

    // Houses.
    for (const h of AC.World.houses) {
      g.fillStyle = h.roofColor || (h.lit ? 'rgba(201,164,92,.72)' : 'rgba(112,102,120,.62)');
      g.fillRect(mx(h.x - h.w / 2), my(h.y - h.d / 2), Math.max(2, h.w * k), Math.max(2, h.d * k));
    }

    const dot = (x, y, color, r) => {
      g.beginPath();
      g.arc(mx(x), my(y), r, 0, TAU);
      g.fillStyle = color;
      g.fill();
    };

    dot(AC.World.portal.x, AC.World.portal.y, 'rgba(255,205,130,.95)', 3);
    dot(AC.World.monolith.x, AC.World.monolith.y, 'rgba(201,164,92,.9)', 2.4);
    dot(AC.World.godflame.x, AC.World.godflame.y, 'rgba(255,150,70,.95)', 2.6);

    // Waystones — the landmarks of the open world.
    for (const w of AC.World.waystones || []) {
      const lit = gameRef.merchantGifts && gameRef.merchantGifts.has(w.id);
      g.save();
      g.translate(mx(w.x), my(w.y));
      g.rotate(Math.PI / 4);
      g.fillStyle = lit ? 'rgba(216,192,106,.9)' : 'rgba(140,132,150,.85)';
      g.fillRect(-2, -2, 4, 4);
      g.restore();
      if (mapZoom) {
        g.beginPath();
        g.arc(mx(w.x), my(w.y), 4.2, 0, TAU);
        g.strokeStyle = lit ? 'rgba(216,192,106,.5)' : 'rgba(140,132,150,.3)';
        g.lineWidth = 1;
        g.stroke();
      }
    }

    // Merchant stalls.
    for (const m of AC.World.MERCHANTS || []) {
      const used = gameRef.merchantGifts && gameRef.merchantGifts.has('m_' + m.id.slice(2));
      g.save();
      g.translate(mx(m.x), my(m.y));
      g.beginPath();
      g.moveTo(0, -3.4);
      g.lineTo(3.4, 0);
      g.lineTo(0, 3.4);
      g.lineTo(-3.4, 0);
      g.closePath();
      g.fillStyle = used ? hexA(m.accent, 0.45) : m.accent;
      g.fill();
      g.restore();
    }

    // Sentinel camps.
    for (const camp of AC.World.camps) {
      if (gameRef.slainSentinels && gameRef.slainSentinels.has(camp.id)) continue;
      g.save();
      g.translate(mx(camp.x), my(camp.y));
      g.rotate(Math.PI / 4);
      g.fillStyle = '#c9a45c';
      g.fillRect(-2, -2, 4, 4);
      g.restore();
    }

    // Village folk.
    for (const npc of AC.World.npcs || []) {
      const given = gameRef.npcGifts && gameRef.npcGifts.has(npc.id);
      g.beginPath();
      g.arc(mx(npc.x), my(npc.y), given ? 2 : 2.8, 0, TAU);
      g.fillStyle = given ? 'rgba(150,143,160,.55)' : npc.accent;
      g.fill();
    }

    for (const e of gameRef.enemies) {
      if (!e.alive) continue;
      if (e.isBoss) dot(e.x, e.y, '#ff5f6d', 4);
      else if (e.def.elite) dot(e.x, e.y, '#b03b45', 2.6);
      else dot(e.x, e.y, 'rgba(160,60,70,.72)', 1.6);
    }

    if (gameRef.lostRunes) {
      dot(gameRef.lostRunes.x, gameRef.lostRunes.y, '#ffe08a', 2.8);
    }

    /* ── region labels ────────────────────────────────────────
       On the valley map every region that has room for its name
       gets one. On the local survey the map names the place the
       pilgrim is actually standing in, which is the only name that
       matters at that scale. */
    if (mapZoom) {
      g.font = '600 7.5px Cinzel, Georgia, serif';
      g.textAlign = 'center';

      /* The regions bunch up around the Ring, so their labels collide
         and turn into a smear. Each label claims a slot; a region whose
         slot is taken by a nearer one is dropped rather than drawn on
         top of it. */
      const placed = [];
      const claims = (cx, cy, w, h) => {
        for (const r of placed) {
          if (Math.abs(cx - r.cx) < (w + r.w) / 2 && Math.abs(cy - r.cy) < (h + r.h) / 2) return false;
        }
        placed.push({ cx, cy, w, h });
        return true;
      };

      // The most important names are placed first, so they win the
      // space and the outlying regions give way.
      const ordered = (AC.World.REGIONS || []).slice().sort((a, b) => {
        const da = U.dist(p.x, p.y, a.x, a.y);
        const db = U.dist(p.x, p.y, b.x, b.y);
        return da - db;
      });

      for (const region of ordered) {
        const cx = mx(region.x), cy = my(region.y);
        if (cx < -40 || cx > S + 40 || cy < -30 || cy > S + 30) continue;
        const label = region.name.toUpperCase();
        const w = g.measureText(label).width;
        // Nudge the label off the region centre so it does not sit on
        // top of its own marker.
        const ly = cy - region.r * k - 4;
        if (!claims(cx, ly, w + 6, 9)) continue;
        g.fillStyle = 'rgba(236,211,154,.72)';
        g.fillText(label, cx, ly);
      }
    } else {
      const here = AC.World.regionAt(p.x, p.y);
      if (here) {
        /* The map is a circle, so a long name has to be squeezed to
           fit the width of the disc at that height, or it is clipped
           by the rim and reads as half a word. */
        const label = here.name.toUpperCase();
        const ly = S - 16;
        const avail = 2 * Math.sqrt(Math.max(1, R * R - (R - ly) * (R - ly))) - 8;
        let size = 8;
        g.font = `600 ${size}px Cinzel, Georgia, serif`;
        while (size > 5 && g.measureText(label).width > avail) {
          size -= 0.5;
          g.font = `600 ${size}px Cinzel, Georgia, serif`;
        }
        g.textAlign = 'center';
        g.fillStyle = 'rgba(236,211,154,.7)';
        g.fillText(label, R, ly);
      }
    }

    // The pilgrim.
    g.save();
    g.translate(mx(p.x), my(p.y));
    g.rotate(p.facing + Math.PI / 2);
    g.beginPath();
    g.moveTo(0, -5);
    g.lineTo(4.2, 4);
    g.lineTo(0, 2);
    g.lineTo(-4.2, 4);
    g.closePath();
    g.fillStyle = '#f4e9ca';
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,.75)';
    g.lineWidth = 1;
    g.stroke();
    g.restore();

    g.restore();

    // Compass and zoom state.
    g.font = '600 8px Cinzel, Georgia, serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(236,211,154,.65)';
    g.fillText('N', R, 11);
    g.fillStyle = 'rgba(236,211,154,.4)';
    g.font = '600 6.5px Cinzel, Georgia, serif';
    g.fillText(mapZoom ? 'THE VALLEY' : 'SURROUNDINGS', R, S - 5);
  }

  /** "#rrggbb" → "rgba(r,g,b,a)". */
  function hexA(hex, a) {
    const h = String(hex).replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  /** Toggle between the local survey and the whole valley. */
  function toggleMapZoom() {
    mapZoom = mapZoom ? 0 : 1;
    return mapZoom;
  }

  /** Which view of the chart is up: 0 = local survey, 1 = whole valley. */
  function mapIsWorld() {
    return mapZoom;
  }

  /* ─────────────────────── dialogue ──────────────────────────── */

  function dialogue(name, text, accent) {
    const el = $('dialogue');
    if (!el) return;
    $('dlg-name').textContent = name;
    $('dlg-text').textContent = text;
    el.style.setProperty('--dlg-accent', accent || '#c9a45c');
    el.classList.remove('hidden');
    clearTimeout(dialogueTimer);
    dialogueTimer = setTimeout(() => el.classList.add('hidden'), 9500);
  }

  /* ─────────────────────── lightning ─────────────────────────── */

  /** Draw a strike on the SVG overlay and fade it out. */
  function lightning(paths) {
    const svg = $('lightning');
    if (!svg || !paths || !paths.length) return;
    svg.innerHTML = '';
    const ns = 'http://www.w3.org/2000/svg';
    paths.forEach((points, i) => {
      const line = document.createElementNS(ns, 'polyline');
      line.setAttribute('points', points);
      if (i > 0) line.setAttribute('class', 'branch');
      svg.appendChild(line);
    });
    svg.classList.remove('show');
    void svg.getBoundingClientRect();
    svg.classList.add('show');
    clearTimeout(lightningTimer);
    lightningTimer = setTimeout(() => {
      svg.classList.remove('show');
      svg.innerHTML = '';
    }, 700);
  }

  /* ─────────────────────── screens ───────────────────────────── */

  function resetScreens() {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    $('overlay').classList.remove('active', 'solid');
    clearTimeout(dialogueTimer);
    const d = $('dialogue');
    if (d) d.classList.add('hidden');
  }

  function clearTransients() {
    clearTimeout(toastTimer);
    clearTimeout(zoneTimer);
    $('toast').classList.remove('show');
    $('zone-title').classList.remove('show');
  }

  function openScreen(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const s = $(`screen-${name}`);
    if (s) s.classList.add('active');
    $('overlay').classList.add('active');
    clearTransients();
    clearTimeout(dialogueTimer);
    const dlg = $('dialogue');
    if (dlg) dlg.classList.add('hidden');
  }

  function setHudVisible(v) {
    $('hud').classList.toggle('hidden', !v);
  }

  function closeScreens() {
    resetScreens();
  }

  /* ─────────────────────── monolith ──────────────────────────── */

  function buildMonolith(gameRef) {
    const p = gameRef.player;
    if (!p) return;

    $('mono-runes').textContent = p.runes.toLocaleString();
    $('mono-level').textContent = p.level;

    const list = $('upgrade-list');
    list.innerHTML = '';
    const cost = D.levelCost(p.level);

    for (const stat of D.STATS) {
      const row = document.createElement('div');
      row.className = 'upgrade-row';
      const affordable = p.runes >= cost;
      row.innerHTML = `
        <div class="upgrade-info">
          <span class="upgrade-name">${stat.name}</span>
          <span class="upgrade-desc">${stat.desc}</span>
        </div>
        <span class="upgrade-rank">Rank ${p.stats[stat.key]}</span>
        <button class="btn" type="button" ${affordable ? '' : 'disabled'}>◆ ${cost}</button>`;
      row.querySelector('button').addEventListener('click', () => {
        if (gameRef.upgradeStat(stat.key)) {
          buildMonolith(gameRef);
          updateHud(gameRef);
        }
      });
      list.appendChild(row);
    }

    // Free stat points are spent in the Character panel, not here.
    const points = $('mono-points');
    if (points) {
      points.innerHTML = p.statPoints > 0
        ? `You hold <b>${p.statPoints}</b> free stat point${p.statPoints === 1 ? '' : 's'}. Spend them in the <b>Character</b> panel — <b>C</b>.`
        : 'Every level grants three free stat points. You have spent them all.';
    }

    const bind = $('bind-panel');
    if (p.godRunes.length >= 2) {
      const names = p.godRunes
        .map((id) => D.GOD_RUNES.find((r) => r.id === id)?.name)
        .filter(Boolean)
        .join(' · ');
      bind.innerHTML = `<div class="bind-title">God Runes Bound</div>${names}`;
    } else if (p.fragments < 3) {
      bind.innerHTML = `
        <div class="bind-title">Second God Rune — sealed</div>
        Rune fragments: <b style="color:var(--gold-hi)">${p.fragments} / 3</b> · Fell the three Ashen Sentinels to bind another god rune.`;
    } else {
      const available = D.GOD_RUNES.filter((r) => !p.godRunes.includes(r.id));
      bind.innerHTML = `
        <div class="bind-title">Second God Rune — choose one</div>
        <div class="bind-options"></div>`;
      const opts = bind.querySelector('.bind-options');
      for (const r of available) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bind-opt';
        b.style.color = r.accent;
        b.innerHTML = `${r.glyph} ${r.name}<small>${r.desc}</small>`;
        b.addEventListener('click', () => {
          if (gameRef.bindGodRune(r.id)) {
            buildMonolith(gameRef);
            buildRuneHud(gameRef);
            toast('A SECOND GOD RUNE IS BOUND', `${r.name} answers your call.`, 3.2);
            AC.Audio.levelup();
          }
        });
        opts.appendChild(b);
      }
    }
  }

  /* ─────────────────────── merchant stall ────────────────────── */

  function buildShop(gameRef, merchant) {
    const p = gameRef.player;
    if (!p || !merchant) return;

    $('shop-name').textContent = merchant.name;
    $('shop-title').textContent = merchant.title;
    $('shop-greet').textContent = merchant.greeting;
    $('shop-runes').textContent = p.runes.toLocaleString();
    $('shop-region').textContent = merchant.region
      ? (D.REGIONS_BY_ID[merchant.region]?.name || '')
      : '';

    const list = $('shop-list');
    list.innerHTML = '';

    const entries = gameRef.shopStock(merchant);
    if (!entries.length) {
      list.innerHTML = '<div class="shop-empty">Nothing left here. Come back when the world has more to say.</div>';
      return;
    }

    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'shop-row';
      if (entry.owned) row.classList.add('owned');
      const affordable = p.runes >= entry.price;
      if (!affordable) row.classList.add('poor');
      row.style.setProperty('--accent', entry.accent);

      row.innerHTML = `
        <span class="shop-glyph">${entry.glyph}</span>
        <div class="shop-info">
          <span class="shop-label">${entry.label}</span>
          <span class="shop-desc">${entry.desc}</span>
        </div>
        <span class="shop-price">${entry.owned ? 'WORN' : `${entry.price.toLocaleString()} ◆`}</span>
        <button class="btn shop-buy" type="button" ${entry.owned || !affordable ? 'disabled' : ''}>
          ${entry.owned ? 'Equipped' : entry.action}
        </button>`;

      const btn = row.querySelector('button');
      btn.addEventListener('click', () => {
        if (gameRef.buyFromShop(entry)) {
          buildShop(gameRef, merchant);
          updateHud(gameRef);
        }
      });
      list.appendChild(row);
    }
  }

  function showShop(gameRef, merchant) {
    buildShop(gameRef, merchant);
    updateHud(gameRef);
    openScreen('shop');
    // The stall is a reading screen — the world behind it must not
    // compete with the prices.
    $('overlay').classList.add('solid');
  }

  /* ─────────────────────── character panel ───────────────────── */

  function buildCharacter(gameRef) {
    const p = gameRef.player;
    if (!p) return;

    $('char-level').textContent = p.level;
    $('char-points').textContent = p.statPoints;
    $('char-xp').textContent = `${p.xp} / ${p.xpNext}`;
    $('char-xp-fill').style.width = `${U.clamp((p.xp / p.xpNext) * 100, 0, 100)}%`;

    const list = $('char-stats');
    list.innerHTML = '';
    for (const stat of D.STATS) {
      const row = document.createElement('div');
      row.className = 'char-row';
      const canSpend = p.statPoints > 0;
      row.innerHTML = `
        <div class="char-info">
          <span class="char-name">${stat.name}</span>
          <span class="char-desc">${stat.desc}</span>
        </div>
        <span class="char-rank">${p.stats[stat.key]}</span>
        <button class="btn char-spend" type="button" ${canSpend ? '' : 'disabled'}>+</button>`;
      row.querySelector('button').addEventListener('click', () => {
        if (gameRef.spendStatPoint(stat.key)) {
          buildCharacter(gameRef);
          updateHud(gameRef);
        }
      });
      list.appendChild(row);
    }

    // Worn armour
    const gear = $('char-gear');
    gear.innerHTML = '';
    for (const slot of ['chest', 'head', 'charm']) {
      const piece = p.armour[slot];
      const cell = document.createElement('div');
      cell.className = 'gear-slot';
      cell.style.setProperty('--accent', piece ? piece.accent : '#5a5266');
      cell.innerHTML = `
        <span class="gear-slot-name">${slot.toUpperCase()}</span>
        <span class="gear-item">${piece ? `${piece.glyph} ${piece.name}` : '— empty —'}</span>`;
      if (piece) {
        const mods = Object.keys(piece.mods)
          .map((k) => `${k} ${piece.mods[k] > 0 ? '+' : ''}${piece.mods[k]}`)
          .join(' · ');
        const line = document.createElement('span');
        line.className = 'gear-mods';
        line.textContent = mods;
        cell.appendChild(line);
      }
      gear.appendChild(cell);
    }

    /* The two hands, shown as their own gear slots. They are listed
       here rather than folded into the armour block because they are
       not worn — they are carried, and they can be swapped. */
    for (const hand of ['main', 'off']) {
      const w = hand === 'main' ? p.weapon : p.secondary;
      const cell = document.createElement('div');
      cell.className = 'gear-slot';
      cell.style.setProperty('--accent', w ? w.accent : '#5a5266');
      cell.innerHTML = `
        <span class="gear-slot-name">${hand === 'main' ? 'MAIN HAND' : 'OFF HAND'}</span>
        <span class="gear-item">${w ? `${w.glyph} ${w.name}` : '— empty —'}</span>`;
      if (w) {
        const line = document.createElement('span');
        line.className = 'gear-mods';
        line.textContent = hand === 'main'
          ? `Light ${w.light.damage} · Heavy ${w.heavy.damage}`
          : `Light ${w.light.damage} · Heavy ${w.heavy.damage} · U / I`;
        cell.appendChild(line);
      }
      gear.appendChild(cell);
    }

    // The pouch
    const pouch = $('char-pouch');
    pouch.innerHTML = '';
    const keys = Object.keys(p.pouch);
    if (!keys.length) {
      pouch.innerHTML = '<span class="pouch-empty">Your pouch is empty. Merchants sell remedies.</span>';
    } else {
      for (const id of keys) {
        const item = D.CONSUMABLES_BY_ID[id];
        if (!item) continue;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'pouch-chip';
        chip.style.setProperty('--accent', item.accent);
        chip.innerHTML = `${item.glyph} ${item.name} <b>×${p.pouch[id]}</b>`;
        chip.title = item.desc;
        chip.addEventListener('click', () => {
          if (gameRef.usePouchItem(id)) {
            buildCharacter(gameRef);
            updateHud(gameRef);
          }
        });
        pouch.appendChild(chip);
      }
    }
  }

  function showCharacter(gameRef) {
    buildCharacter(gameRef);
    updateHud(gameRef);
    openScreen('character');
    $('overlay').classList.add('solid');
  }

  /* ─────────────────────── overlays ──────────────────────────── */

  function showTitle() {
    resetScreens();
    setHudVisible(false);
    openScreen('title');
  }

  function showCreation() {
    resetScreens();
    setHudVisible(false);
    refreshSelection();
    openScreen('creation');
  }

  function refreshSelection() {
    document.querySelectorAll('.pick-card').forEach((c) => {
      c.classList.toggle('selected', selection[c.dataset.kind] === c.dataset.id);
    });
    updateSummary();
  }

  function beginRun(gameRef, preserveMap = false) {
    resetScreens();
    setHudVisible(true);
    $('boss-wrap').classList.add('hidden');
    // A new pilgrimage starts with a blank chart.
    if (!preserveMap) {
      visited.length = 0;
      visitedKey.clear();
      seedVisited();
      resetFog();
    }
    buildRuneHud(gameRef);
    updateHud(gameRef);
  }

  function showPause(gameRef) {
    const p = gameRef.player;
    $('pause-stats').innerHTML = `
      <div>Time<b>${U.formatTime(gameRef.elapsed)}</b></div>
      <div>Deaths<b>${gameRef.stats.deaths}</b></div>
      <div>Runes<b>${p ? p.runes.toLocaleString() : 0}</b></div>
      <div>Level<b>${p ? p.level : 0}</b></div>`;
    openScreen('pause');
  }

  function showMonolith(gameRef) {
    buildMonolith(gameRef);
    updateHud(gameRef);
    openScreen('monolith');
  }

  function showDeath(gameRef, lost) {
    setHudVisible(false);
    $('death-lost').innerHTML = lost > 0
      ? `You fell carrying <b>${lost.toLocaleString()}</b> runes. They wait where you died.`
      : 'You fell with nothing left to lose.';
    openScreen('death');
    $('overlay').classList.add('solid');
  }

  function showVictory(gameRef) {
    setHudVisible(false);
    const p = gameRef.player;
    $('victory-stats').innerHTML = `
      <div>Time<b>${U.formatTime(gameRef.elapsed)}</b></div>
      <div>Deaths<b>${gameRef.stats.deaths}</b></div>
      <div>Level<b>${p ? p.level : 0}</b></div>
      <div>Runes Held<b>${p ? p.runes.toLocaleString() : 0}</b></div>`;
    openScreen('victory');
    $('overlay').classList.add('solid');
    if (AC.Chronicle) AC.Chronicle.victory();
  }

  /* ─────────────────────── toast / flash ─────────────────────── */

  function toast(title, sub, duration = 3.2) {
    const el = $('toast');
    if (!el) return;
    el.innerHTML = `<strong>${title}</strong>${sub ? `<span>${sub}</span>` : ''}`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), duration * 1000);
  }

  function zoneTitle(text) {
    const el = $('zone-title');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(zoneTimer);
    zoneTimer = setTimeout(() => el.classList.remove('show'), 3600);
  }

  function flash(kind) {
    if (AC.Options && AC.Options.values.reducedMotion) return;
    const el = $('flash');
    el.className = '';
    void el.offsetWidth;
    el.className = kind;
  }

  /* ─────────────────────── init ──────────────────────────────── */

  function init(gameRef) {
    game = gameRef;
    buildCreationCards();
    updateSummary();

    $('btn-begin').addEventListener('click', () => {
      AC.Audio.init();
      AC.Audio.click();
      showCreation();
    });
    $('btn-back-title').addEventListener('click', () => {
      AC.Audio.click();
      showTitle();
    });

    const is3d = document.documentElement.classList.contains('mode3d');
    const modeBtn = $('btn-mode');
    if (modeBtn) {
      modeBtn.textContent = is3d ? 'Return to the Classic 2D Realm' : 'Enter the 3D Realm';
      modeBtn.addEventListener('click', () => {
        AC.Audio.click();
        const url = new URL(window.location.href);
        if (is3d) url.searchParams.set('render', '2d');
        else url.searchParams.delete('render');
        window.location.href = url.toString();
      });
    }
    $('btn-start').addEventListener('click', () => {
      if (!selection.race || !selection.weapon || !selection.secondary || !selection.god) return;
      AC.Audio.init();
      if (AC.Save && !AC.Save.disabled && AC.Save.read() && !window.confirm('Start a new pilgrimage? Your previous journey will be replaced when you enter the realm. Export a backup in Settings if you want to keep it.')) return;
      game.startRun({ ...selection });
    });

    $('btn-resume').addEventListener('click', () => game.resume());
    $('btn-abandon').addEventListener('click', () => game.abandon());
    $('btn-respawn').addEventListener('click', () => game.respawn());
    $('btn-anew').addEventListener('click', () => game.beginAnew());
    $('btn-mono-leave').addEventListener('click', () => game.closeMonolith());
    $('btn-shop-leave').addEventListener('click', () => game.closeShop());
    $('btn-char-leave').addEventListener('click', () => game.closeCharacter());
    $('btn-rest').addEventListener('click', () => {
      if (!game.rest()) return;
      buildMonolith(game);
      updateHud(game);
      toast('ASH SETTLES', 'Health, focus, and crimson tears restored.', 2.6);
      AC.Audio.flask();
    });

    AC.Audio.attachUnlock();
    showTitle();
  }

  function frame(gameRef, dt = 0.016) {
    if (!gameRef.player) return;
    const states = ['playing', 'paused', 'monolith', 'dying'];
    if (states.includes(gameRef.state)) updateHud(gameRef);
    if (AC.Chronicle) AC.Chronicle.update(dt, gameRef);
  }

  /* Dev helper: ?demo=1 jumps straight into the ring. */
  function skipToArena(raceId, weaponId, godId, secondaryId) {
    selection = {
      race: raceId || 'human',
      weapon: weaponId || 'longsword',
      secondary: secondaryId || 'buckler',
      god: godId || 'rhoc',
    };
    game.startRun({ ...selection });
  }

  AC.UI = {
    init, frame, updateHud,
    showTitle, showCreation, beginRun, showPause, showMonolith,
    showDeath, showVictory, toast, zoneTitle, flash, closeScreens,
    showShop, buildShop, showCharacter, buildCharacter, toggleMapZoom,
    mapIsWorld,
    buildRuneHud, buildMonolith, skipToArena, dialogue, lightning,
    getMap: () => visited.map(v => v.slice()),
    setMap: rows => { visited.length = 0; visitedKey.clear(); seedVisited(); for (const [x, y] of rows) markVisited(x, y); resetFog(); },
    openScreen,
    getSelection: () => ({ ...selection }),
  };
})(window.AC);
