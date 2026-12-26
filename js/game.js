/* ══════════════════════════════════════════════════════════════
   game.js — the loop, world state, progression, victory & death
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  const U = AC.U;
  const D = AC.DATA;

  const Game = {
    state: 'title',
    player: null,
    enemies: [],
    projectiles: [],
    shockwaves: [],
    particles: [],
    texts: [],

    cam: { x: 0, y: 0, sx: 0, sy: 0, shake: 0 },
    mouseWorld: { x: 0, y: 0 },
    camYaw: 0,

    time: 0,
    elapsed: 0,
    hitstop: 0,
    last: 0,

    stats: { deaths: 0, kills: 0 },
    sentinelsDown: 0,
    slainSentinels: new Set(),
    npcGifts: new Set(),
    merchantGifts: new Set(),
    lastRegion: null,
    boss: null,
    bossSpawned: false,
    bossDefeated: false,
    lostRunes: null,
    deathLost: 0,
    deathTimer: 0,
    victoryTimer: 0,
    ringEntered: false,

    /* ─────────────────────── boot ───────────────────────────── */

    init() {
      AC.Render.init(document.getElementById('stage'));
      AC.UI.init(this);
      if (AC.Chronicle) AC.Chronicle.init(this);
      if (AC.Save) AC.Save.init(this);
      if (AC.Options) AC.Options.init(this);

      window.addEventListener('blur', () => {
        if (this.state === 'playing') this.pause();
      });

      this.loop = this.loop.bind(this);
      this.last = performance.now();
      requestAnimationFrame(this.loop);
      this.demo();
    },

    loop(now) {
      const raw = (now - this.last) / 1000;
      this.last = now;
      const dt = U.clamp(raw || 0.016, 0.001, 0.05);

      this.handleGlobalKeys();
      this.update(dt);
      AC.Render.draw(this, dt);
      AC.UI.frame(this, dt);
      AC.Input.endFrame();

      requestAnimationFrame(this.loop);
    },

    handleGlobalKeys() {
      if (AC.Input.justPressed('KeyM')) {
        const on = AC.Audio.toggle();
        if (this.player) AC.UI.toast(on ? 'SOUND ON' : 'SOUND MUTED', '', 1.2);
      }
      if (AC.Input.justPressed('Escape')) {
        if (this.state === 'playing') this.pause();
        else if (this.state === 'paused') this.resume();
        else if (this.state === 'monolith') this.closeMonolith();
        else if (this.state === 'shop') this.closeShop();
        else if (this.state === 'character') this.closeCharacter();
        else if (this.state === 'journal') AC.Chronicle.close();
        else if (this.state === 'settings') AC.Options.close();
      }
      if (AC.Input.justPressed('KeyV') && this.player &&
          (this.state === 'playing' || this.state === 'paused')) {
        const name = AC.Views.cycle();
        AC.Audio.click();
        if (this.state === 'playing') {
          const hint = AC.Views.mode === 0
            ? 'Middle-drag to orbit · wheel to zoom · N opens the journal'
            : AC.Views.mode === 1
              ? 'Move the mouse to look around · wheel to zoom · V for first person'
              : 'Move the mouse to look around · V returns to top-down';
          AC.UI.toast(name, hint, 3.2);
        }
      }

      if (AC.Input.justPressed('KeyN') && AC.Chronicle) {
        if (this.state === 'journal') AC.Chronicle.close();
        else AC.Chronicle.open();
      }
      if (this.state === 'playing') {
        if (AC.Input.justPressed('KeyL')) this.toggleLock();
        if (AC.Input.justPressed('KeyE') && this.lockTarget) this.cycleTarget();
      }

      // C opens the Character panel in the Ring.
      if (AC.Input.justPressed('KeyC') && this.player &&
          (this.state === 'playing' || this.state === 'shop')) {
        if (this.state === 'shop') this.closeShop();
        this.openCharacter();
      }

      // Tab toggles the valley map between local and whole world.
      if (AC.Input.justPressed('Tab') && this.state === 'playing') {
        AC.Audio.click();
        if (AC.UI.toggleMapZoom) {
          const zoomed = AC.UI.toggleMapZoom();
          AC.UI.toast(zoomed ? 'THE VALLEY' : 'SURROUNDINGS', '', 1.4);
        }
      }
    },

    /* ─────────────────────── update ─────────────────────────── */

    update(dt) {
      this.time += dt;
      if (AC.Save) AC.Save.update(dt, this);
      if (AC.Audio.score) AC.Audio.score(dt, this);

      if (this.state === 'playing' || this.state === 'dying') {
        if (AC.Weather) AC.Weather.update(dt, this);
      }

      switch (this.state) {
        case 'playing':
          this.updatePlaying(dt);
          break;
        case 'dying':
          this.updateDying(dt);
          break;
        case 'victoryWait':
          this.updateVictoryWait(dt);
          break;
        case 'paused':
        case 'monolith':
          // world is frozen; keep the visuals breathing
          this.updateCamera(dt);
          break;
        default:
          break;
      }
    },

    updatePlaying(dt) {
      if (this.hitstop > 0) {
        this.hitstop -= dt;
        // Keep listening for actions during the freeze so a well-timed
        // dodge or attack is never swallowed by hit-stop.
        AC.Views.update(dt, this);
        if (this.player && !this.player.dead) this.player.handleInput(dt, this);
        this.updateCamera(dt);
        return;
      }

      this.elapsed += dt;

      AC.Views.update(dt, this);

      const m = AC.Input.mouse;
      this.mouseWorld = AC.Render.screenToWorld(m.x, m.y, {
        x: this.cam.x,
        y: this.cam.y,
      });

      const p = this.player;
      // In third/first person the camera is the aim: the pilgrim faces
      // wherever the mouse has panned the view.
      if (p && AC.Views.mode !== 0) {
        const aim = AC.Views.aimAngle();
        this.mouseWorld = {
          x: p.x + Math.cos(aim) * 520,
          y: p.y + Math.sin(aim) * 520,
        };
        this.camYaw = AC.Views.yaw;
      }

      if (this.lockTarget) {
        if (!this.lockTarget.alive || U.dist(p.x, p.y, this.lockTarget.x, this.lockTarget.y) > 720) this.lockTarget = null;
        else this.mouseWorld = { x: this.lockTarget.x, y: this.lockTarget.y };
      }
      if (AC.Input.justPressed('KeyF')) this.tryInteract();

      if (p) p.update(dt, this);

      // The gate portal: running into it carries the pilgrim into the Ring.
      if (p && !this.ringEntered && !p.dead) {
        const portal = AC.World.portal;
        if (U.dist(p.x, p.y, portal.x, portal.y) < portal.r + 8) this.enterRing();
      }

      for (const e of this.enemies) e.update(dt, this);

      this.separateEnemies();
      this.playerEnemyCollision();

      for (const pr of this.projectiles) pr.update(dt, this);
      for (const s of this.shockwaves) s.update(dt, this);

      this.updatePickupRunes();
      this.updateParticles(dt);
      this.updateTexts(dt);
      this.prune();
      this.updateFieldBossRespawns(dt);
      this.updateRegion();
      this.updateCamera(dt);
    },

    /** Announce the named region the pilgrim has walked into. */
    updateRegion() {
      const p = this.player;
      if (!p) return;
      const region = AC.World.regionAt(p.x, p.y);
      const id = region ? region.id : null;
      if (id === this.lastRegion) return;
      this.lastRegion = id;
      if (!region) return;
      // The banner names the place; the toast says what it is. They
      // must not say the same thing twice.
      AC.UI.zoneTitle(region.name.toUpperCase());
      AC.UI.toast('You enter ' + region.name, region.desc, 4.2);
    },

    updateDying(dt) {
      this.deathTimer -= dt;
      this.updateParticles(dt);
      this.updateTexts(dt);
      this.updateCamera(dt);
      if (this.deathTimer <= 0) {
        this.state = 'dead';
        AC.UI.showDeath(this, this.deathLost);
      }
    },

    updateVictoryWait(dt) {
      this.victoryTimer -= dt;
      this.updateParticles(dt);
      this.updateTexts(dt);
      this.updateCamera(dt);
      for (const e of this.enemies) {
        if (!e.alive) e.deadT += dt;
      }
      if (this.victoryTimer <= 0) {
        this.state = 'victory';
        AC.UI.showVictory(this);
        AC.Audio.victory();
      }
    },

    /* ─────────────────────── camera & fx ────────────────────── */

    updateCamera(dt) {
      const p = this.player;
      const tx = p ? p.x : this.cam.x;
      const ty = p ? p.y : this.cam.y;
      this.cam.x = U.damp(this.cam.x, tx, 7, dt);
      this.cam.y = U.damp(this.cam.y, ty, 7, dt);
      this.cam.shake = Math.max(0, this.cam.shake - dt * 30);
      if (AC.Options && AC.Options.values.reducedMotion) this.cam.shake = 0;
      const s = this.cam.shake;
      this.cam.sx = s > 0.05 ? U.rand(-s, s) : 0;
      this.cam.sy = s > 0.05 ? U.rand(-s, s) : 0;
    },

    updateParticles(dt) {
      for (const p of this.particles) p.update(dt);
      if (this.particles.length > 0) {
        this.particles = this.particles.filter((p) => !p.dead);
      }
    },

    updateTexts(dt) {
      for (const t of this.texts) t.update(dt);
      if (this.texts.length > 0) {
        this.texts = this.texts.filter((t) => !t.dead);
      }
    },

    prune() {
      this.projectiles = this.projectiles.filter((p) => !p.dead);
      this.shockwaves = this.shockwaves.filter((s) => !s.dead);
      this.enemies = this.enemies.filter((e) => e.alive || e.isBoss || e.deadT < 4);
    },

    spawnParticles(x, y, count, color, opts = {}) {
      const n = Math.min(count, 48);
      for (let i = 0; i < n; i++) {
        const dir = U.rand(0, U.TAU);
        const speed = opts.speed !== undefined
          ? U.rand(opts.speed * 0.15, opts.speed)
          : U.rand(20, 90);
        this.particles.push(new AC.Particle(
          x + U.rand(-3, 3),
          y + U.rand(-3, 3),
          {
            vx: Math.cos(dir) * speed + (opts.vx || 0),
            vy: Math.sin(dir) * speed + (opts.vy || 0),
            life: opts.life !== undefined ? U.rand(opts.life * 0.55, opts.life) : undefined,
            size: opts.size !== undefined ? U.rand(opts.size * 0.45, opts.size) : undefined,
            color,
            glow: !!opts.glow,
            drag: opts.drag,
            gravity: opts.gravity,
          }
        ));
      }
      if (this.particles.length > 800) {
        this.particles.splice(0, this.particles.length - 800);
      }
    },

    addText(x, y, text, color, opts = {}) {
      this.texts.push(new AC.FloatText(x, y, text, color, opts));
      if (this.texts.length > 90) this.texts.shift();
    },

    damageArea(x, y, radius, damage, color, poise = 0) {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (U.dist(x, y, e.x, e.y) <= radius + e.radius) {
          e.takeDamage(damage, this, {
            poise,
            crit: false,
            angle: U.angleTo(x, y, e.x, e.y),
            sourceX: x,
            sourceY: y,
          });
        }
      }
      this.spawnParticles(x, y, 22, color, {
        speed: 260, life: 0.6, glow: true, size: 2.6,
      });
      this.shockwaves.push(new AC.Shockwave({
        x, y, r: 18, maxR: radius, speed: 850,
        damage: 0, color, width: 6, cosmetic: true,
      }));
    },

    /* ─────────────────────── collision ──────────────────────── */

    playerEnemyCollision() {
      const p = this.player;
      if (!p || p.dead) return;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        let d = Math.hypot(dx, dy);
        const min = p.radius + e.radius - 3;
        if (d >= min) continue;
        if (d < 0.001) { d = 0.001; }
        const nx = dx / d;
        const ny = dy / d;
        const overlap = min - d;
        const pShare = p.dodgeTimer > 0 ? 0 : 0.62;
        p.x += nx * overlap * pShare;
        p.y += ny * overlap * pShare;
        e.x -= nx * overlap * (1 - pShare);
        e.y -= ny * overlap * (1 - pShare);
      }
      const res = AC.World.resolveCircle(p.x, p.y, p.radius);
      p.x = res.x;
      p.y = res.y;
    },

    separateEnemies() {
      const list = this.enemies;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          if (!b.alive) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          let d = Math.hypot(dx, dy);
          const min = a.radius + b.radius - 2;
          if (d >= min || d < 0.001) continue;
          const nx = dx / d;
          const ny = dy / d;
          const overlap = min - d;
          if (a.isBoss) {
            b.x += nx * overlap;
            b.y += ny * overlap;
          } else if (b.isBoss) {
            a.x -= nx * overlap;
            a.y -= ny * overlap;
          } else {
            a.x -= nx * overlap * 0.5;
            a.y -= ny * overlap * 0.5;
            b.x += nx * overlap * 0.5;
            b.y += ny * overlap * 0.5;
          }
        }
      }
    },

    /* ─────────────────────── run lifecycle ──────────────────── */

    resetRun() {
      this.enemies = [];
      this.projectiles = [];
      this.shockwaves = [];
      this.particles = [];
      this.texts = [];
      this.cam = { x: 0, y: 0, sx: 0, sy: 0, shake: 0 };
      this.hitstop = 0;
      this.stats = { deaths: 0, kills: 0 };
      this.sentinelsDown = 0;
      this.slainSentinels = new Set();
      this.npcGifts = new Set();
      this.merchantGifts = new Set();
      this.boss = null;
      this.bossSpawned = false;
      this.bossDefeated = false;
      this.lostRunes = null;
      this.deathLost = 0;
      this.deathTimer = 0;
      this.victoryTimer = 0;
      this.elapsed = 0;
      this.guideLine = 0;
      this.ringEntered = false;
      this.camYaw = 0;
      this.lastRegion = null;
      this.lockTarget = null;
      this.checkpoint = Object.assign({ name: 'Hearthglen Village' }, AC.World.villageStart);
      if (AC.Chronicle) AC.Chronicle.reset();
    },

    startRun(sel) {
      AC.Audio.init();
      this.resetRun();
      if (AC.Weather) AC.Weather.beginRun();

      this.player = new AC.Player(sel.race, sel.weapon, sel.god, sel.secondary);
      // The pilgrimage begins in the village, at the foot of the old road.
      this.player.x = AC.World.villageStart.x;
      this.player.y = AC.World.villageStart.y;
      this.player.facing = -Math.PI / 2;
      this.player.weaponAngle = -Math.PI / 2 - 0.8;

      this.cam.x = this.player.x;
      this.cam.y = this.player.y;
      AC.Views.reset();
      if (AC.Render.resetCamera) AC.Render.resetCamera();

      this.spawnEncounter();
      this.spawnFieldBosses();

      this.state = 'playing';
      AC.Input.clear();

      AC.UI.beginRun(this);
      AC.UI.zoneTitle('HEARTHGLEN · THE VERDANT REACH');
      AC.UI.toast('A DEBT TO THE LIVING', 'A letter brought you here. Speak to <b>Sister Malva</b> in Hearthglen. <b>N</b> opens your story, equipment and travel journal.', 7.4);
      if (AC.Save) { AC.Save.timer = 15; AC.Save.write(this); }
    },

    /** Step through the gate portal and into the Ring. */
    enterRing(instant) {
      if (this.ringEntered) return;
      this.ringEntered = true;
      const p = this.player;
      if (!p) return;

      // A flash of cinders at the threshold.
      const portal = AC.World.portal;
      this.spawnParticles(portal.x, portal.y, 36, '#ffd08a', {
        speed: 240, life: 0.9, glow: true, size: 3, gravity: -20,
      });

      p.x = AC.World.start.x;
      p.y = AC.World.start.y;
      this.checkpoint = Object.assign({ name: 'The Ashen Ring' }, AC.World.start);
      p.vx = 0;
      p.vy = 0;
      p.knockX = 0;
      p.knockY = 0;
      p.lungeX = 0;
      p.lungeY = 0;
      p.facing = -Math.PI / 2;
      p.iframeTimer = Math.max(p.iframeTimer, 1.1);

      this.cam.x = p.x;
      this.cam.y = p.y;
      if (AC.Render.resetCamera) AC.Render.resetCamera();
      this.cam.shake = Math.max(this.cam.shake, instant ? 0 : 10);

      this.spawnParticles(p.x, p.y, 24, '#c9a45c', {
        speed: 160, life: 0.8, glow: true, size: 2.6, gravity: -20,
      });

      if (!instant) {
        AC.UI.flash('gold');
        AC.UI.zoneTitle('THE ASHEN RING');
        AC.UI.toast('THE PILGRIMAGE BEGINS', 'A hooded guide waits beside you at the ring’s edge. Press <b>F</b> to speak.', 5.8);
      }
      if (AC.Save) AC.Save.write(this);
    },

    spawnEncounter() {
      this.enemies = [];
      for (const [x, y] of AC.World.hollowSpawns) {
        this.spawnEnemy('hollow', x, y);
      }
      for (const camp of AC.World.camps) {
        if (this.slainSentinels.has(camp.id)) continue;
        const s = this.spawnEnemy('sentinel', camp.x, camp.y);
        s.campId = camp.id;
        for (const [hx, hy] of camp.hounds) {
          this.spawnEnemy('hound', hx, hy);
        }
      }
      if (this.bossSpawned && !this.bossDefeated) {
        this.boss = new AC.Boss(0, -170);
        this.enemies.push(this.boss);
      }
    },

    /* ─────────────────── field bosses ───────────────────────────
       The four that hold the far reaches of the valley. They are
       spawned with the run and put back when they fall, so the road
       always has something at the end of it. */

    spawnFieldBosses() {
      this.fieldBosses = [];
      this.fieldBossRespawns = [];
      for (const spot of AC.World.fieldBosses || []) {
        this.spawnFieldBoss(spot);
      }
    },

    spawnFieldBoss(spot) {
      const e = new AC.FieldBoss(spot.kind, spot.x, spot.y, spot.denX, spot.denY, spot.roam);
      e.spotId = spot.id;
      e.spot = spot;
      this.enemies.push(e);
      this.fieldBosses.push(e);
      return e;
    },

    /** A field boss that falls returns to its ground after a while. */
    scheduleFieldBossRespawn(e) {
      if (!e || !e.spot) return;
      this.fieldBossRespawns.push({ spot: e.spot, t: 75 });
    },

    updateFieldBossRespawns(dt) {
      if (!this.fieldBossRespawns.length) return;
      for (const r of this.fieldBossRespawns) {
        r.t -= dt;
        if (r.t <= 0) {
          r.done = true;
          this.spawnFieldBoss(r.spot);
        }
      }
      this.fieldBossRespawns = this.fieldBossRespawns.filter((r) => !r.done);
      this.fieldBosses = this.fieldBosses.filter(e => e.alive);
    },

    /** The field boss currently in the pilgrim's face, if any. */
    activeFieldBoss() {
      const p = this.player;
      if (!p) return null;
      let best = null;
      let bestD = 99999;
      for (const e of this.enemies) {
        if (!e.fieldBoss || !e.alive) continue;
        if (!e.awake) continue;
        const d = U.dist(e.x, e.y, p.x, p.y);
        if (d < bestD) { bestD = d; best = e; }
      }
      return bestD < 900 ? best : null;
    },

    spawnEnemy(kind, x, y) {
      const def = D.ENEMIES[kind];
      const pos = AC.World.resolveCircle(x, y, def.radius);
      const e = new AC.Enemy(kind, pos.x, pos.y);
      this.enemies.push(e);
      return e;
    },

    respawn() {
      const p = this.player;
      if (!p) return;

      p.dead = false;
      p.alive = true;
      p.hp = p.maxHealth;
      p.stamina = p.maxStamina;
      p.fp = p.maxFp;
      p.flasks = p.maxFlasks;
      p.attack = null;
      p.dodgeTimer = 0;
      p.dodgeCd = 0;
      p.z = 0;
      p.vz = 0;
      p.grounded = true;
      p.iframeTimer = 1.4;
      p.hurtFlash = 0;
      p.hotTimer = 0;
      p.shield = 0;
      p.godCd = {};
      p.buffered = null;
      p.knockX = 0;
      p.knockY = 0;
      p.lungeX = 0;
      p.lungeY = 0;
      p.vx = 0;
      p.vy = 0;
      p.x = (this.checkpoint || AC.World.start).x;
      p.y = (this.checkpoint || AC.World.start).y;
      p.facing = -Math.PI / 2;
      p.offAttack = null;
      p.offBuffered = null;
      p.dashTimer = 0;
      p.dashCd = 0;
      p.parryTimer = 0;
      p.parryCd = 0;
      p.riposteTimer = 0;
      p.motion = null;
      p.sprintBlend = 0;
      p.walkBlend = 0;
      this.lockTarget = null;

      this.projectiles = [];
      this.shockwaves = [];
      this.particles = [];
      this.texts = [];
      this.hitstop = 0;
      this.spawnEncounter();
      this.spawnFieldBosses();

      this.cam.x = p.x;
      this.cam.y = p.y;

      this.state = 'playing';
      AC.Input.clear();
      AC.UI.beginRun(this, true);
      AC.UI.zoneTitle(this.checkpoint ? this.checkpoint.name.toUpperCase() : 'THE ASHEN RING');
      if (AC.Render.resetCamera) AC.Render.resetCamera();
      if (AC.Save) AC.Save.write(this);
    },

    // Stable ordering gives predictable target cycling rather than array order.
    lockCandidates() {
      const p = this.player;
      if (!p) return [];
      return this.enemies.filter(e => e.alive && U.dist(p.x, p.y, e.x, e.y) < 650)
        .sort((a, b) => U.angleTo(p.x, p.y, a.x, a.y) - U.angleTo(p.x, p.y, b.x, b.y));
    },

    toggleLock() {
      if (this.lockTarget) { this.lockTarget = null; return; }
      const p = this.player, candidates = this.lockCandidates();
      candidates.sort((a, b) => {
        const score = e => U.dist(p.x, p.y, e.x, e.y) + Math.abs(U.angleDiff(U.angleTo(p.x, p.y, e.x, e.y), p.facing)) * 140;
        return score(a) - score(b);
      });
      this.lockTarget = candidates[0] || null;
      if (!this.lockTarget) AC.UI.toast('NO TARGET IN REACH', 'Move closer to an enemy, then press L.', 2);
      else AC.Audio.click();
    },

    cycleTarget() {
      const list = this.lockCandidates();
      this.lockTarget = list.length ? list[(list.indexOf(this.lockTarget) + 1) % list.length] : null;
    },

    /* ─────────────────────── combat callbacks ───────────────── */

    onEnemyKilled(e) {
      this.stats.kills++;
      if (this.lockTarget === e) this.lockTarget = null;
      if (AC.Chronicle) AC.Chronicle.killed(e);
      const p = this.player;

      if (e.isBoss) {
        this.bossDefeated = true;
        this.state = 'victoryWait';
        this.victoryTimer = 2.9;
        this.cam.shake = 24;
        AC.UI.flash('gold');
        AC.UI.toast('THE HOLLOW KING FALLS', 'For the first time, the morning is unwritten.', 4.2);
        if (p) { p.runes += 1800; p.gainXp(2400); }
        if (AC.Save) AC.Save.write(this);
        return;
      }

      if (e.fieldBoss) {
        // A field boss does not end the pilgrimage — it ends a fight.
        this.scheduleFieldBossRespawn(e);

        const p2 = this.player;
        if (p2) {
          const gain2 = Math.round(e.def.runes * p2.runeGain);
          if (gain2 > 0) {
            p2.runes += gain2;
            this.addText(e.x, e.y - e.radius - 18, `+${gain2}`, '#ecd39a', { size: 15, life: 1.3 });
            AC.Audio.pickup();
          }
          const xp2 = Math.max(1, Math.round((e.def.runes || 10) * 1.6));
          const lv2 = p2.gainXp(xp2);
          if (lv2 > 0) {
            this.addText(e.x, e.y - e.radius - 42, `LEVEL ${p2.level}`, '#c9a45c', { size: 18, life: 1.6, bold: true });
            this.spawnParticles(p2.x, p2.y, 30, '#c9a45c', { speed: 180, life: 1, glow: true, size: 3, gravity: -30 });
            AC.Audio.levelup();
            AC.UI.flash('gold');
          }
        }
        AC.UI.flash('gold');
        AC.UI.toast(e.def.name.toUpperCase() + ' FALLS', 'A name returns to the valley. The warden will rise again.', 4.2);
        if (AC.Save) AC.Save.write(this);
        return;
      }

      if (!p) return;

      const gain = Math.round(e.def.runes * p.runeGain);
      if (gain > 0) {
        p.runes += gain;
        this.addText(e.x + U.rand(-8, 8), e.y - e.radius - 18, `+${gain}`, '#ecd39a', {
          size: 14, life: 1.15,
        });
        AC.Audio.pickup();
      }

      /* Experience: every level grants three free stat points. */
      const xp = Math.max(1, Math.round((e.def.runes || 10) * 1.6));
      const levels = p.gainXp(xp);
      if (levels > 0) {
        this.addText(e.x, e.y - e.radius - 40, `LEVEL ${p.level}`, '#c9a45c', {
          size: 18, life: 1.6, bold: true,
        });
        this.spawnParticles(p.x, p.y, 30, '#c9a45c', {
          speed: 180, life: 1, glow: true, size: 3, gravity: -30,
        });
        AC.Audio.levelup();
        AC.UI.flash('gold');
        AC.UI.toast(
          `LEVEL ${p.level}`,
          `You gain <b>${D.STAT_POINTS_PER_LEVEL} stat points</b> — spend them in the <b>Character</b> panel. Press <b>C</b>.`,
          4.4
        );
        if (AC.UI.updateHud) AC.UI.updateHud(this);
      } else if (xp > 0) {
        this.addText(e.x + U.rand(-8, 8), e.y - e.radius - 30, `+${xp} xp`, '#8fb0c8', {
          size: 11, life: 0.9,
        });
      }

      if (e.def.elite) {
        if (e.campId !== null && e.campId !== undefined) {
          this.slainSentinels.add(e.campId);
        }
        this.sentinelsDown = this.slainSentinels.size;
        p.fragments = Math.min(3, p.fragments + 1);

        if (this.sentinelsDown >= 3) {
          AC.UI.toast('THE GODFLAME STIRS', 'All three Sentinels have fallen. Touch the Godflame at the ring’s heart.', 4.6);
        } else {
          AC.UI.toast('SENTINEL FELLED', `A rune fragment is yours. Fragments: ${p.fragments} / 3`, 3.6);
        }
        if (AC.Save) AC.Save.write(this);
      }
    },

    onPlayerDeath(p) {
      this.stats.deaths++;
      this.deathLost = p.runes;

      if (p.runes > 0) {
        this.lostRunes = { x: p.x, y: p.y, amount: p.runes };
      } else {
        this.lostRunes = null;
      }
      p.runes = 0;

      this.state = 'dying';
      this.deathTimer = 1.5;
      this.cam.shake = 18;
      AC.UI.flash('death');
      this.lockTarget = null;
      if (AC.Save) AC.Save.write(this);
    },

    updatePickupRunes() {
      if (!this.lostRunes) return;
      const p = this.player;
      if (!p || p.dead) return;
      const lr = this.lostRunes;
      if (U.dist(p.x, p.y, lr.x, lr.y) < 44) {
        p.runes += lr.amount;
        this.spawnParticles(lr.x, lr.y, 26, '#ecd39a', {
          speed: 190, life: 0.9, glow: true, size: 2.8, gravity: -30,
        });
        this.addText(p.x, p.y - 44, `+${lr.amount}`, '#ecd39a', { size: 18, life: 1.3, bold: true });
        AC.UI.toast('RUNES RECLAIMED', `${lr.amount.toLocaleString()} runes return to you.`, 2.8);
        AC.Audio.pickup();
        this.lostRunes = null;
      }
    },

    /* ─────────────────────── interaction ────────────────────── */

    tryInteract() {
      const p = this.player;
      if (!p || p.dead) return;

      if (AC.Chronicle && AC.Chronicle.readNearby(this)) return;

      // Merchants first — a stall is more urgent than a chat.
      for (const m of AC.World.MERCHANTS || []) {
        if (U.dist(p.x, p.y, m.x, m.y) < 120) {
          this.openShop(m);
          return;
        }
      }

      // Village folk — they are scattered along the road.
      for (const npc of AC.World.npcs || []) {
        if (U.dist(p.x, p.y, npc.x, npc.y) < 108) {
          this.talkToNpc(npc);
          return;
        }
      }

      const dgu = U.dist(p.x, p.y, AC.World.guide.x, AC.World.guide.y);
      if (dgu < 105) {
        this.talkToGuide();
        return;
      }

      // Waystones: they name the region and mark it on the map.
      for (const w of AC.World.waystones || []) {
        if (U.dist(p.x, p.y, w.x, w.y) < 100) {
          this.touchWaystone(w);
          return;
        }
      }

      const dm = U.dist(p.x, p.y, AC.World.monolith.x, AC.World.monolith.y);
      if (dm < 120) {
        this.openMonolith();
        return;
      }

      const dg = U.dist(p.x, p.y, AC.World.godflame.x, AC.World.godflame.y);
      if (dg < 130) {
        if (this.bossSpawned) {
          AC.UI.toast('THE GODFLAME IS SPENT', 'The Hollow King already walks.', 2.6);
        } else if (this.sentinelsDown >= 3) {
          this.summonBoss();
        } else {
          AC.UI.toast('THE GODFLAME IS COLD', `${3 - this.sentinelsDown} Sentinel${3 - this.sentinelsDown === 1 ? '' : 's'} still stand.`, 2.8);
        }
      }
    },

    /* ─────────────────────── waystones ───────────────────────── */

    touchWaystone(w) {
      const region = D.REGIONS_BY_ID[w.regionId];
      if (!region) return;
      const p = this.player;
      if (AC.Chronicle && AC.Chronicle.unsafe()) { AC.UI.toast('THE STONE CANNOT HEAR YOU', 'Finish the nearby fight before resting.', 3); return; }
      AC.Audio.click();
      this.checkpoint = { x: w.x + 55, y: w.y + 55, name: w.name };

      if (!this.merchantGifts.has(w.id)) {
        this.merchantGifts.add(w.id);
        // A waystone is also a rest: it mends the pilgrim and refills.
        p.hp = p.maxHealth;
        p.stamina = p.maxStamina;
        p.fp = p.maxFp;
        p.flasks = p.maxFlasks;
        this.spawnParticles(w.x, w.y, 24, region.tint, {
          speed: 130, life: 0.9, glow: true, size: 2.6, gravity: -22,
        });
        AC.UI.toast('WAYSTONE LIT', `${region.name} — you rest a while, and the stone remembers you.`, 3.6);
      } else {
        p.hp = p.maxHealth; p.stamina = p.maxStamina; p.fp = p.maxFp; p.flasks = p.maxFlasks;
        AC.UI.toast(region.name.toUpperCase(), 'You rest. Health, focus and tears return. N → Waystone Travel opens the roads.', 3.4);
      }
      if (AC.Chronicle) AC.Chronicle.checkRewards();
      if (AC.Save) AC.Save.write(this);
    },

    /* ─────────────────────── merchants ───────────────────────── */

    openShop(merchant) {
      if (this.state !== 'playing') return;
      this.state = 'shop';
      this.activeShop = merchant;
      AC.Input.clear();
      AC.UI.showShop(this, merchant);
    },

    closeShop() {
      if (this.state !== 'shop') return;
      this.state = 'playing';
      this.activeShop = null;
      AC.Input.clear();
      AC.UI.closeScreens();
    },

    /* ─────────────────────── character ───────────────────────── */

    openCharacter() {
      if (this.state !== 'playing') return;
      this.state = 'character';
      AC.Input.clear();
      AC.UI.showCharacter(this);
    },

    closeCharacter() {
      if (this.state !== 'character') return;
      this.state = 'playing';
      AC.Input.clear();
      AC.UI.closeScreens();
    },

    /** Spend one of the pilgrim's free stat points. */
    spendStatPoint(key) {
      const p = this.player;
      if (!p) return false;
      if (!p.spendStatPoint(key)) return false;
      this.spawnParticles(p.x, p.y, 16, '#c9a45c', {
        speed: 120, life: 0.8, glow: true, size: 2.4, gravity: -30,
      });
      AC.Audio.levelup();
      if (AC.UI.updateHud) AC.UI.updateHud(this);
      if (AC.UI.buildCharacter) AC.UI.buildCharacter(this);
      return true;
    },

    /** What a given stall carries, given the current pilgrim. */
    shopStock(merchant) {
      const p = this.player;
      const out = [];
      if (!p || !merchant) return out;

      if (merchant.stock === 'armour') {
        for (const piece of D.ARMOURS) {
          const owned = p.armour[piece.slot] && p.armour[piece.slot].id === piece.id;
          const inPouch = (p.pouch[piece.id] || 0) > 0;
          out.push({
            kind: 'armour', id: piece.id, item: piece,
            price: piece.price, owned: owned, inPouch,
            label: piece.name, glyph: piece.glyph, accent: piece.accent,
            desc: piece.desc,
            action: 'Equip',
          });
        }
      } else if (merchant.stock === 'potions') {
        for (const c of D.CONSUMABLES) {
          if (c.kind === 'whetstone' || c.kind === 'luckcoin') continue;
          out.push({
            kind: 'consumable', id: c.id, item: c,
            price: c.price, owned: false, inPouch: false,
            label: c.name, glyph: c.glyph, accent: c.accent,
            desc: c.desc,
            action: 'Buy',
          });
        }
      } else if (merchant.stock === 'supplies') {
        for (const c of D.CONSUMABLES) {
          out.push({
            kind: 'consumable', id: c.id, item: c,
            price: c.price, owned: false, inPouch: false,
            label: c.name, glyph: c.glyph, accent: c.accent,
            desc: c.desc,
            action: 'Buy',
          });
        }
      } else if (merchant.stock === 'boons') {
        for (const b of D.BOONS) {
          const taken = p.rites.bought ? (p.rites.bought[b.id] || 0) : 0;
          if (taken >= b.max) continue;
          const cost = b.cost + b.step * taken;
          out.push({
            kind: 'boon', id: b.id, item: b,
            price: cost, owned: false, inPouch: false,
            label: b.name, glyph: '◆', accent: '#c9a45c',
            desc: `${b.desc} (${taken} / ${b.max})`,
            action: 'Buy',
          });
        }
      }
      return out;
    },

    /** Buy one item from a stall. */
    buyFromShop(entry) {
      const p = this.player;
      const m = this.activeShop;
      if (!p || !m || !entry) return false;
      if (p.runes < entry.price) {
        AC.UI.toast('NOT ENOUGH RUNES', `You need ${entry.price.toLocaleString()} runes.`, 2.2);
        return false;
      }

      if (entry.kind === 'armour') {
        if (entry.owned) return false;
        p.runes -= entry.price;
        p.equipArmour(entry.item);
        AC.Audio.levelup();
        AC.UI.toast('ARMOUR FITTED', `${entry.item.name} — ${entry.item.desc}`, 3.2);
      } else if (entry.kind === 'consumable') {
        p.runes -= entry.price;
        p.addToPouch(entry.id, 1);
        AC.Audio.pickup();
        AC.UI.toast('BOUGHT', `${entry.item.name} added to your pouch.`, 2.2);
      } else if (entry.kind === 'boon') {
        p.runes -= entry.price;
        if (!p.rites.bought) p.rites.bought = {};
        p.rites.bought[entry.id] = (p.rites.bought[entry.id] || 0) + 1;
        this.applyBoon(entry.item);
        AC.Audio.levelup();
        AC.UI.toast('BOON ACCEPTED', `${entry.item.name} — ${entry.item.desc}`, 3.2);
      }

      this.spawnParticles(p.x, p.y, 14, entry.accent, {
        speed: 110, life: 0.7, glow: true, size: 2.2, gravity: -26,
      });
      if (AC.UI.updateHud) AC.UI.updateHud(this);
      if (AC.UI.buildShop) AC.UI.buildShop(this, m);
      return true;
    },

    /** Use a consumable from the pilgrim's pouch. */
    usePouchItem(id) {
      const p = this.player;
      if (!p) return false;
      const item = D.CONSUMABLES_BY_ID[id];
      if (!item) return false;
      if (!p.usePouch(id)) {
        AC.UI.toast('NO EFFECT', 'It would serve no purpose right now.', 1.8);
        return false;
      }
      AC.Audio.flask();
      this.addText(p.x, p.y - 44, item.glyph, item.accent, { size: 18, bold: true, life: 1.1 });
      this.spawnParticles(p.x, p.y, 12, item.accent, {
        speed: 110, life: 0.6, glow: true, size: 2.2, gravity: -24,
      });
      return true;
    },

    /** Apply a Boon permanently to the pilgrim. */
    applyBoon(boon) {
      const p = this.player;
      if (!p || !boon) return;
      switch (boon.id) {
        case 'flask':
          p.maxFlasks += 1;
          p.flasks = p.maxFlasks;
          break;
        case 'damage':
          p.rites.damage += 1;
          break;
        case 'health':
          p.maxHealth += 25;
          p.hp = Math.min(p.maxHealth, p.hp + 25);
          break;
        case 'focus':
          p.maxFp += 25;
          p.fp = Math.min(p.maxFp, p.fp + 25);
          break;
        case 'stamina':
          p.maxStamina += 25;
          p.stamina = Math.min(p.maxStamina, p.stamina + 25);
          break;
        case 'dodge':
          p.rites.dodge = (p.rites.dodge || 0) + 1;
          break;
        case 'ward':
          p.rites.ward = (p.rites.ward || 0) + 1;
          break;
        default:
          break;
      }
      p.recalcDerived(false);
    }
,

    talkToGuide() {
      if (AC.Chronicle && !AC.Chronicle.state.guideMet) { AC.Chronicle.guide(this); return; }
      const lines = D.GUIDE_LINES;
      if (!lines || !lines.length) return;
      const line = lines[this.guideLine % lines.length];
      AC.Audio.click();
      AC.UI.toast(line.title, line.sub, 6.2);
      this.guideLine++;
    },

    talkToNpc(npc) {
      const p = this.player;
      if (!p) return;
      AC.Audio.click();

      if (this.npcGifts.has(npc.id)) {
        AC.UI.dialogue(npc.name, AC.Chronicle ? AC.Chronicle.npcLine(npc) : npc.after || npc.greet, npc.accent);
        return;
      }

      const storyLine = AC.Chronicle ? AC.Chronicle.npcLine(npc) : npc.give || npc.greet;
      this.npcGifts.add(npc.id);
      const gift = npc.gift || {};
      let gained = '';

      if (gift.type === 'weapon') {
        const weapon = D.WEAPONS.find((w) => w.id === gift.id);
        if (weapon) {
          if (!p.weapons.includes(weapon.id)) p.weapons.push(weapon.id);
          // A gift adds an option, not an involuntary loadout replacement.
          gained = ` ${weapon.name} added to your journal’s armaments.`;
          p.attack = null;
          p.offAttack = null;
          p.recalcDerived(false);
          p.weaponAngle = p.facing - 0.78;
          AC.UI.toast('NEW ARMAMENT', `${weapon.name} collected — <b>N</b> → Armaments to equip. Your chosen weapon is kept.`, 4.4);
          AC.Audio.levelup();
        }
      } else if (gift.type === 'flask') {
        p.maxFlasks += gift.amount || 1;
        p.flasks = p.maxFlasks;
        gained = ` Crimson Tears ${p.flasks} / ${p.maxFlasks}.`;
        AC.Audio.flask();
      } else if (gift.type === 'runes') {
        p.runes += gift.amount || 0;
        gained = ` +${gift.amount} runes.`;
        this.addText(p.x, p.y - 52, `+${gift.amount}`, '#ecd39a', { size: 16, bold: true, life: 1.4 });
        AC.Audio.pickup();
      } else if (gift.type === 'fragment') {
        p.fragments = Math.min(3, p.fragments + (gift.amount || 1));
        gained = ` Fragments ${p.fragments} / 3.`;
        AC.Audio.sentinelDown();
      }

      this.spawnParticles(p.x, p.y - 10, 26, npc.accent, {
        speed: 150, life: 1, glow: true, size: 2.8, gravity: -24,
      });
      AC.UI.dialogue(npc.name, storyLine + gained, npc.accent);
      if (AC.Save) AC.Save.write(this);
      AC.UI.flash('gold');
      if (AC.UI.updateHud) AC.UI.updateHud(this);
    },

    summonBoss() {
      if (this.bossSpawned) return;
      this.bossSpawned = true;

      const b = new AC.Boss(0, -170);
      this.boss = b;
      this.enemies.push(b);

      this.cam.shake = 16;
      AC.Audio.bossRoar();
      AC.UI.toast('THE HOLLOW KING RISES', 'The Godflame has answered. There is no way back.', 4.4);
      this.spawnParticles(0, 0, 40, '#c9a45c', {
        speed: 300, life: 1.2, glow: true, size: 3, gravity: -20,
      });
    },

    openMonolith() {
      if (this.state !== 'playing') return;
      this.state = 'monolith';
      AC.Input.clear();
      AC.UI.showMonolith(this);
    },

    closeMonolith() {
      if (this.state !== 'monolith') return;
      this.state = 'playing';
      AC.Input.clear();
      AC.UI.closeScreens();
    },

    /* ─────────────────────── menus ──────────────────────────── */

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      AC.Input.clear();
      AC.UI.showPause(this);
    },

    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      AC.Input.clear();
      AC.UI.closeScreens();
    },

    abandon() {
      if (AC.Save && !AC.Save.disabled && !AC.Save.write(this)) {
        AC.UI.toast('SAVING IS UNAVAILABLE', 'Export a backup in Settings before leaving your pilgrimage.', 4);
        return;
      }
      this.clearWorld();
      AC.Input.clear();
      AC.UI.showTitle();
      if (AC.Save) AC.Save.refresh();
    },

    beginAnew() {
      if (AC.Save) AC.Save.write(this);
      this.clearWorld();
      AC.Input.clear();
      AC.UI.showCreation();
    },

    clearWorld() {
      this.state = 'title';
      this.player = null;
      this.enemies = [];
      this.projectiles = [];
      this.shockwaves = [];
      this.particles = [];
      this.texts = [];
      this.boss = null;
      this.bossSpawned = false;
      this.bossDefeated = false;
      this.fieldBosses = [];
      this.fieldBossRespawns = [];
      this.lostRunes = null;
      this.sentinelsDown = 0;
      this.slainSentinels = new Set();
      this.npcGifts = new Set();
      this.stats = { deaths: 0, kills: 0 };
      this.elapsed = 0;
      this.hitstop = 0;
      this.ringEntered = false;
      this.camYaw = 0;
      this.cam = { x: 0, y: 0, sx: 0, sy: 0, shake: 0 };
    },

    /* ─────────────────────── progression ────────────────────── */

    upgradeStat(key) {
      const p = this.player;
      if (!p || !(key in p.stats)) return false;
      const cost = D.levelCost(p.level);
      if (p.runes < cost) return false;

      p.runes -= cost;
      p.stats[key] += 1;
      p.level += 1;
      p.statPoints += D.STAT_POINTS_PER_LEVEL - 1;
      p.statPointsTotal += D.STAT_POINTS_PER_LEVEL;
      p.xpNext = D.xpForLevel(p.level);

      const beforeHp = p.maxHealth;
      p.recalcDerived(false);
      if (key === 'vigor') p.hp = Math.min(p.maxHealth, p.hp + (p.maxHealth - beforeHp));
      if (key === 'endurance') p.stamina = Math.min(p.maxStamina, p.stamina + 10);
      if (key === 'spirit') p.fp = Math.min(p.maxFp, p.fp + 12);

      this.spawnParticles(p.x, p.y, 18, '#ecd39a', {
        speed: 120, life: 0.8, glow: true, size: 2.4, gravity: -30,
      });
      AC.Audio.levelup();
      return true;
    },

    bindGodRune(id) {
      const p = this.player;
      if (!p) return false;
      if (p.godRunes.length >= 2) return false;
      if (p.fragments < 3) return false;
      if (p.godRunes.includes(id)) return false;
      if (!D.GOD_RUNES.some((r) => r.id === id)) return false;

      p.fragments -= 3;
      p.godRunes.push(id);
      this.spawnParticles(p.x, p.y, 30, '#ecd39a', {
        speed: 160, life: 1, glow: true, size: 3,
      });
      return true;
    },

    rest() {
      const p = this.player;
      if (AC.Chronicle && AC.Chronicle.unsafe()) { AC.UI.toast('THE MONOLITH WAITS', 'Finish the nearby fight first.', 3); return false; }
      if (!p) return false;
      const dm = U.dist(p.x, p.y, AC.World.monolith.x, AC.World.monolith.y);
      if (dm < 150) this.checkpoint = { x: AC.World.monolith.x + 55, y: AC.World.monolith.y + 55, name: 'The Ashen Monolith' };
      p.hp = p.maxHealth;
      p.stamina = p.maxStamina;
      p.fp = p.maxFp;
      p.flasks = p.maxFlasks;
      p.hotTimer = 0;
      p.shield = 0;
      p.godCd = {};
      p.iframeTimer = Math.max(p.iframeTimer, 0.6);
      p.staminaDelay = 0;
      if (AC.Save) AC.Save.write(this);
      return true;
    },

    /* ─────────────────────── dev / demo ─────────────────────── */

    demo() {
      const params = new URLSearchParams(window.location.search);
      const screen = params.get('screen');
      if (params.get('demo') !== '1' && !screen) return;

      const race = params.get('race') || 'human';
      const weapon = params.get('weapon') || 'longsword';
      const secondary = params.get('secondary') || 'buckler';
      const god = params.get('god') || 'rhoc';

      setTimeout(() => {
        if (screen === 'creation') {
          AC.UI.showCreation();
          return;
        }

        AC.UI.skipToArena(race, weapon, god, secondary);
        // Dev shortcuts drop straight into the Ring, skipping the walk.
        this.enterRing(true);

        if (params.get('boss') === '1') {
          this.sentinelsDown = 3;
          this.slainSentinels = new Set([0, 1, 2]);
          this.enemies = this.enemies.filter((e) => !(e.def && e.def.elite));
          this.player.fragments = 3;
          this.summonBoss();
          this.player.x = 0;
          this.player.y = 150;
          this.cam.x = 0;
          this.cam.y = 150;
          if (this.boss) this.boss.awaken(this);
        }

        if (screen === 'monolith') this.openMonolith();
        else if (screen === 'pause') this.pause();
        else if (screen === 'victory') {
          this.state = 'victory';
          AC.UI.showVictory(this);
        }
      }, 150);
    },
  };

  AC.Game = Game;

  window.addEventListener('DOMContentLoaded', () => Game.init());
})(window.AC);
