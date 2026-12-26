/* ══════════════════════════════════════════════════════════════
   entities.js — player, enemies, boss, projectiles, effects
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  const U = AC.U;
  const TAU = U.TAU;

  /* ══════════════════════════ EFFECTS ══════════════════════════ */

  class Particle {
    constructor(x, y, opts = {}) {
      this.x = x;
      this.y = y;
      this.vx = opts.vx !== undefined ? opts.vx : U.rand(-70, 70);
      this.vy = opts.vy !== undefined ? opts.vy : U.rand(-70, 70);
      this.life = opts.life !== undefined ? opts.life : U.rand(0.35, 0.75);
      this.maxLife = this.life;
      this.size = opts.size !== undefined ? opts.size : U.rand(1.4, 3.2);
      this.color = opts.color || '#c9a45c';
      this.glow = !!opts.glow;
      this.drag = opts.drag !== undefined ? opts.drag : 2.6;
      this.gravity = opts.gravity || 0;
      this.shape = opts.shape || 'dot';
      this.spin = U.rand(0, TAU);
      this.spinSpeed = U.rand(-6, 6);
      this.dead = false;
    }

    update(dt) {
      this.life -= dt;
      if (this.life <= 0) { this.dead = true; return; }
      const drag = Math.exp(-this.drag * dt);
      this.vx *= drag;
      this.vy = this.vy * drag + this.gravity * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.spin += this.spinSpeed * dt;
    }
  }

  class FloatText {
    constructor(x, y, text, color, opts = {}) {
      this.x = x;
      this.y = y;
      this.text = text;
      this.color = color || '#e9e2d2';
      this.size = opts.size || 14;
      this.life = opts.life || 0.9;
      this.maxLife = this.life;
      this.vy = opts.vy !== undefined ? opts.vy : -46;
      this.dead = false;
      this.bold = !!opts.bold;
    }
    update(dt) {
      this.life -= dt;
      if (this.life <= 0) { this.dead = true; return; }
      this.y += this.vy * dt;
      this.vy *= Math.exp(-2.4 * dt);
    }
  }

  /* ════════════════════════ PROJECTILES ════════════════════════ */

  class Projectile {
    constructor(opts) {
      this.x = opts.x;
      this.y = opts.y;
      this.prevX = opts.x;
      this.prevY = opts.y;
      this.angle = opts.angle || 0;
      this.speed = opts.speed || 500;
      this.radius = opts.radius || 8;
      this.damage = opts.damage || 10;
      this.owner = opts.owner || 'player';
      this.color = opts.color || '#8fd3ff';
      this.life = opts.life || 1.4;
      this.pierce = !!opts.pierce;
      this.splash = opts.splash || 0;
      this.stun = opts.stun || 0;
      this.poise = opts.poise || 0;
      this.slow = opts.slow || 0;
      this.type = opts.type || 'orb';
      this.hitSet = new Set();
      this.dead = false;
      this.bob = U.rand(0, TAU);
    }

    update(dt, game) {
      this.prevX = this.x;
      this.prevY = this.y;
      this.x += Math.cos(this.angle) * this.speed * dt;
      this.y += Math.sin(this.angle) * this.speed * dt;
      this.bob += dt * 12;
      this.life -= dt;
      if (this.life <= 0) { this.dead = true; return; }

      if (AC.World.hitsSolid(this.x, this.y, Math.max(3, this.radius * 0.5))) {
        this.dead = true;
        this.burst(game, '#cfc6b2', 7);
        return;
      }

      if (this.owner === 'player') {
        for (const e of game.enemies) {
          if (!e.alive || this.hitSet.has(e)) continue;
          if (U.dist(this.x, this.y, e.x, e.y) > this.radius + e.radius) continue;
          this.hitSet.add(e);
          const crit = Math.random() < 0.1;
          const dmg = this.damage * (crit ? 1.6 : 1);
          e.takeDamage(dmg, game, {
            poise: this.poise, crit,
            angle: this.angle,
            sourceX: this.prevX, sourceY: this.prevY,
          });
          if (this.stun > 0) {
            e.stun = Math.max(e.stun, this.stun);
            e.rooted = Math.max(e.rooted, this.stun * 0.5);
            game.spawnParticles(e.x, e.y - 10, 10, '#8fd3ff', { speed: 150, life: 0.35, glow: true });
          }
          if (!this.pierce) {
            this.dead = true;
            this.burst(game, this.color, 10);
            break;
          }
        }
      } else {
        const p = game.player;
        if (p && !p.dead && U.dist(this.x, this.y, p.x, p.y) < this.radius + p.radius) {
          p.takeDamage(this.damage, game, { angle: this.angle, sourceX: this.prevX, sourceY: this.prevY });
          this.dead = true;
          this.burst(game, this.color, 10);
        }
      }

      if (this.dead && this.splash > 0 && this.owner === 'player') {
        game.damageArea(this.x, this.y, this.splash, this.damage * 0.7, this.color, this.poise);
      }
    }

    burst(game, color, n) {
      game.spawnParticles(this.x, this.y, n, color, {
        speed: 160, life: 0.4, glow: true, size: 2.4,
      });
    }
  }

  /* ═════════════════════════ SHOCKWAVE ═════════════════════════ */

  class Shockwave {
    constructor(opts) {
      this.x = opts.x || 0;
      this.y = opts.y || 0;
      this.r = opts.r || 26;
      this.maxR = opts.maxR || 300;
      this.speed = opts.speed || 480;
      this.damage = opts.damage || 0;
      this.color = opts.color || '#c9a45c';
      this.width = opts.width || 6;
      this.delay = opts.delay || 0;
      this.cosmetic = !!opts.cosmetic || this.damage <= 0;
      this.hit = false;
      this.dead = false;
    }
    update(dt, game) {
      if (this.delay > 0) { this.delay -= dt; return; }
      this.r += this.speed * dt;
      if (!this.hit && !this.cosmetic) {
        const p = game.player;
        if (p && !p.dead && (p.z || 0) < AIR_CLEAR_HEIGHT) {
          const d = U.dist(this.x, this.y, p.x, p.y);
          if (d <= this.r + p.radius) {
            this.hit = true;
            p.takeDamage(this.damage, game, {
              angle: U.angleTo(this.x, this.y, p.x, p.y),
              sourceX: this.x, sourceY: this.y,
            });
          }
        }
      }
      if (this.r >= this.maxR) this.dead = true;
    }
  }

  /* ═══════════════════════════ PLAYER ══════════════════════════ */

  const GRAVITY = 320;
  const JUMP_SPEED = 90;
  const AIR_CLEAR_HEIGHT = 10;

  class Player {
    constructor(raceId, weaponId, godId, secondaryId) {
      const D = AC.DATA;
      this.race = D.RACES.find((r) => r.id === raceId) || D.RACES[0];
      this.weapon = D.WEAPONS.find((w) => w.id === weaponId) || D.WEAPONS[0];
      /* The off-hand. A secondary is a different KIND of armament from
         the primary, not a weaker copy of it: it exists to answer a
         fight the main weapon is too slow to answer. */
      this.secondary = D.SECONDARIES.find((s) => s.id === secondaryId) || D.SECONDARIES[0];
      this.weapons = [this.weapon.id];
      this.parryTimer = 0;
      this.parryCd = 0;
      this.riposteTimer = 0;
      this.godRunes = godId ? [godId] : [D.GOD_RUNES[0].id];

      this.stats = { vigor: 0, endurance: 0, might: 0, finesse: 0, spirit: 0 };
      this.level = 0;
      this.xp = 0;
      this.xpNext = D.xpForLevel(0);
      this.statPoints = 0;
      this.statPointsTotal = 0;

      /* Equipped armour: chest / head / charm. */
      this.armour = { chest: null, head: null, charm: null };
      /* Bought consumables, keyed by their id. */
      this.pouch = {};
      /* Permanent rites bought from merchants. */
      this.rites = { damage: 0, crit: 0, flasks: 0 };
      /* Temporary buffs: { id: remainingSeconds }. */
      this.buffs = {};

      this.x = 0;
      this.y = 0;
      this.radius = 15;
      this.facing = -Math.PI / 2;
      /* How fast the body is currently pivoting, in radians a second.
         The renderer reads this to bank the figure into a turn, and to
         wind the cape round. */
      this.turnRate = 0;
      // Self-driven velocity (movement.js) plus transient impulses.
      this.vx = 0;
      this.vy = 0;
      this.knockX = 0;
      this.knockY = 0;
      this.lungeX = 0;
      this.lungeY = 0;
      this.walkPhase = 0;
      this.stepTimer = 0;
      this.z = 0;          // height above the ground
      this.vz = 0;
      this.grounded = true;

      this.runes = 0;
      this.fragments = 0;
      this.flasks = 3;
      this.maxFlasks = 3;

      this.dead = false;
      // The 3D realm asks every entity for the same `alive` contract the
      // Enemy class keeps. Without it the renderer reads `undefined` as
      // "not alive" and freezes the whole rig.
      this.alive = true;
      this.attack = null;
      this.attackFlip = false;
      this.buffered = null;
      this.bufferedT = 0;

      /* The off-hand has its own swing, because the two hands swing
         at their own speeds. The secondary can be used WHILE the
         primary is mid-swing — that is the whole point of carrying
         it — so its state lives apart from `attack`. */
      this.offAttack = null;
      this.offAttackFlip = false;
      this.offBuffered = null;
      this.offBufferedT = 0;
      /* The off-hand's own angle, so it can rest at its own angle
         rather than sharing the primary's. */
      this.offAngle = -Math.PI / 2 + 0.7;

      this.dodgeTimer = 0;
      this.dodgeMax = 0.42;
      this.dodgeCd = 0;
      this.dodgeDir = 0;
      this.ghostTimer = 0;

      /* The dash: a quick step forward or back, distinct from the
         dodge-roll. */
      this.dashTimer = 0;
      this.dashMax = 0.22;
      this.dashCd = 0;
      this.dashDir = 0;

      this.iframeTimer = 0;
      this.staminaDelay = 0;
      this.hurtFlash = 0;
      this.flaskTimer = 0;
      this.castFlash = 0;
      this.shield = 0;
      this.shieldTimer = 0;
      this.hotTimer = 0;
      this.hotRate = 0;
      this.godCd = {};
      this.weaponAngle = -Math.PI / 2 - 0.8;

      this.recalcDerived(true);
    }

    recalcDerived(fill) {
      const m = this.race.mods;

      /* Armour and rites fold into a single bag of modifiers, so the
         derived numbers below read as one formula. */
      const a = {
        defense: 0, hp: 0, maxStamina: 0, maxFp: 0, crit: 0,
        hpRegen: 0, dodgeCost: 0, damage: 0, moveSpeed: 0,
      };
      for (const slot of ['chest', 'head', 'charm']) {
        const piece = this.armour[slot];
        if (!piece) continue;
        for (const k in piece.mods) a[k] = (a[k] || 0) + piece.mods[k];
      }

      const ember = this.buffs.ember > 0 ? 0.25 : 0;

      this.maxHealth = Math.round(120 * m.hp) + this.stats.vigor * 18 + a.hp + 25 * (this.rites.bought && this.rites.bought.health || 0);
      this.maxStamina = Math.round(100 * m.stamina) + this.stats.endurance * 10 + a.maxStamina + 25 * (this.rites.bought && this.rites.bought.stamina || 0);
      this.maxFp = Math.round(60 * m.fp) + this.stats.spirit * 12 + a.maxFp + 25 * (this.rites.bought && this.rites.bought.focus || 0);
      this.damageMul = m.damage * (1 + this.stats.might * 0.06) *
        (1 + a.damage + this.rites.damage * 0.06) * (1 + ember);
      this.defense = Math.min(0.55, m.defense + this.stats.endurance * 0.006 + a.defense);
      this.critChance = 0.05 + m.crit + this.stats.finesse * 0.02 +
        (this.weapon.crit || 0) + a.crit + this.rites.crit * 0.01;
      /* The off-hand carries its own crit chance, but only its own
         share of it — otherwise carrying a dagger at all would be a
         free damage upgrade for the main blade. */
      this.offCritChance = 0.03 + m.crit * 0.5 + this.stats.finesse * 0.01 +
        (this.secondary.crit || 0);
      this.attackSpeedMul = 1 + this.stats.finesse * 0.04;
      /* The world is at twenty units to the metre, so a moveSpeed of
         252 was 12.6 metres per second — Usain Bolt's peak sprint,
         sustained, used as the walking pace. The figure could not
         possibly walk that fast: its legs covered a fraction of the
         ground per stride, so the feet were dragged along behind it
         rather than planted, and the whole character read as a
         puppet being hauled across the floor.

         118 is 5.9 metres per second — a hard run, and fast enough
         that the world still feels like it is passing by. */
      // At 20 units/metre: jog 3.3 m/s, Alt-walk 1.5 m/s,
      // Shift-sprint about 6 m/s. The rig's strides match these speeds.
      this.moveSpeed = 66 * m.speed * (1 - (this.weapon.slow || 0)) *
        (1 - (this.secondary.slow || 0) * 0.5) * (1 + a.moveSpeed);
      this.staminaRegen = 27 * m.staminaRegen * (1 + this.stats.endurance * 0.02);
      this.fpRegen = 2.2 * m.fpRegen * (1 + this.stats.spirit * 0.06);
      this.runeGain = m.runeGain;
      this.dodgeCost = 22 * m.dodgeCost * (1 + a.dodgeCost) * (1 - (this.rites.dodge || 0) * 0.12);
      this.iframeScale = m.iframes;
      this.hpRegen = m.hpRegen + a.hpRegen;

      if (fill) {
        this.hp = this.maxHealth;
        this.stamina = this.maxStamina;
        this.fp = this.maxFp;
      } else {
        this.hp = Math.min(this.maxHealth, this.hp);
        this.stamina = Math.min(this.maxStamina, this.stamina);
        this.fp = Math.min(this.maxFp, this.fp);
      }
    }

    /* ─────────────────────── the turn ─────────────────────────
       A body does not pivot on a dime, and it does not spin at the
       same rate no matter how far it has to go. Three things make
       a turn read as a body rather than a turret:

       1. a CAP on the rate, so a flick of the mouse cannot spin
          the pilgrim like a turntable;
       2. an EASING that slows into the turn and eases out of it,
          which is what an exponential approach gives you for free
          when the target is far away — the bigger the angle, the
          slower the last part of the turn;
       3. a record of the RATE, so the renderer can bank the torso
          against the turn instead of the figure turning like a
          rigid post.

       The cap scales with how fast the pilgrim is travelling: a
       sprinting pilgrim can pivot much harder than a standing
       one, because a runner changes direction by leaning the
       whole body into it. */
    turnToward(target, dt) {
      if (!dt) {
        this.turnRate = 0;
        return;
      }
      const diff = U.angleDiff(target, this.facing);
      const adiff = Math.abs(diff);
      if (adiff < 0.0005) {
        this.turnRate = 0;
        return;
      }
      const speed = Math.hypot(this.vx, this.vy);
      /* Standing still, the body is slow and deliberate. Moving, it
         can swing round much harder. */
      const cap = (2.8 + Math.min(speed, 130) * 0.016) * (this.race.mods.turn || 1);
      /* The easing: a fast body turns almost at the cap for a small
         correction, and eases down for a wide swing. */
      const ease = 1 - Math.exp(-(5 + Math.min(adiff, 1.4) * 9) * dt);
      let step = diff * ease;
      const maxStep = cap * dt;
      if (step > maxStep) step = maxStep;
      if (step < -maxStep) step = -maxStep;
      this.facing = U.lerpAngle(this.facing, this.facing + step, 1);
      /* The rate is smoothed a little, because the raw difference
         between two frames is noisy and the renderer banks against
         it — a noisy bank reads as a jitter. */
      const raw = step / dt;
      this.turnRate = U.damp(this.turnRate, raw, 12, dt);
    }

    /* ─────────────────── progression helpers ─────────────────── */

    /** Award experience. Returns the number of levels gained. */
    gainXp(amount) {
      this.xp += amount;
      let gained = 0;
      while (this.xp >= this.xpNext) {
        this.xp -= this.xpNext;
        this.level += 1;
        this.statPoints += AC.DATA.STAT_POINTS_PER_LEVEL;
        this.statPointsTotal += AC.DATA.STAT_POINTS_PER_LEVEL;
        this.xpNext = AC.DATA.xpForLevel(this.level);
        gained += 1;
      }
      return gained;
    }

    /** Spend one of the free stat points. */
    spendStatPoint(key) {
      if (this.statPoints <= 0) return false;
      if (!(key in this.stats)) return false;
      this.statPoints -= 1;
      this.stats[key] += 1;

      const beforeHp = this.maxHealth;
      const beforeSt = this.maxStamina;
      const beforeFp = this.maxFp;
      this.recalcDerived(false);
      if (key === 'vigor') this.hp = Math.min(this.maxHealth, this.hp + (this.maxHealth - beforeHp));
      if (key === 'endurance') this.stamina = Math.min(this.maxStamina, this.stamina + (this.maxStamina - beforeSt));
      if (key === 'spirit') this.fp = Math.min(this.maxFp, this.fp + (this.maxFp - beforeFp));
      return true;
    }

    /** Equip an armour piece, replacing whatever was in that slot. */
    equipArmour(piece) {
      if (!piece) return false;
      const before = this.armour[piece.slot];
      this.armour[piece.slot] = piece;
      this.recalcDerived(false);
      if (before) this.pouch[before.id] = (this.pouch[before.id] || 0) + 1;
      return true;
    }

    /** Add a consumable to the pouch. */
    addToPouch(id, count = 1) {
      this.pouch[id] = (this.pouch[id] || 0) + count;
    }

    /** Use a consumable from the pouch. Returns true if it was used. */
    usePouch(id) {
      const count = this.pouch[id] || 0;
      if (count <= 0) return false;
      const item = AC.DATA.CONSUMABLES_BY_ID[id];
      if (!item) return false;

      switch (item.kind) {
        case 'heal':
          if (this.hp >= this.maxHealth) return false;
          this.hp = Math.min(this.maxHealth, this.hp + item.amount);
          break;
        case 'stamina':
          if (this.stamina >= this.maxStamina) return false;
          this.stamina = Math.min(this.maxStamina, this.stamina + item.amount);
          break;
        case 'focus':
          if (this.fp >= this.maxFp) return false;
          this.fp = Math.min(this.maxFp, this.fp + item.amount);
          break;
        case 'flask':
          this.maxFlasks += item.amount;
          this.flasks = this.maxFlasks;
          break;
        case 'whetstone':
          this.rites.damage += item.amount;
          this.recalcDerived(false);
          break;
        case 'luckcoin':
          this.rites.crit += item.amount;
          this.recalcDerived(false);
          break;
        case 'buff':
          this.buffs[item.buff] = item.duration;
          this.recalcDerived(false);
          break;
        default:
          return false;
      }

      this.pouch[id] = count - 1;
      if (this.pouch[id] <= 0) delete this.pouch[id];
      return true;
    }

    get godRunePower() {
      return 1 + this.stats.spirit * 0.08;
    }

    /* ───────────────────────── update ───────────────────────── */

    update(dt, game) {
      if (this.dead) return;

      // timers
      this.hurtFlash = Math.max(0, this.hurtFlash - dt);
      this.wardFlash = Math.max(0, (this.wardFlash || 0) - dt);
      this.castFlash = Math.max(0, this.castFlash - dt);
      this.iframeTimer = Math.max(0, this.iframeTimer - dt);
      this.dodgeCd = Math.max(0, this.dodgeCd - dt);
      this.dashCd = Math.max(0, this.dashCd - dt);
      this.parryTimer = Math.max(0, this.parryTimer - dt);
      this.parryCd = Math.max(0, this.parryCd - dt);
      this.riposteTimer = Math.max(0, this.riposteTimer - dt);
      this.staminaDelay = Math.max(0, this.staminaDelay - dt);
      this.flaskTimer = Math.max(0, this.flaskTimer - dt);
      this.bufferedT = Math.max(0, this.bufferedT - dt);
      if (this.bufferedT <= 0) this.buffered = null;
      this.offBufferedT = Math.max(0, this.offBufferedT - dt);
      if (this.offBufferedT <= 0) this.offBuffered = null;

      for (const k in this.godCd) this.godCd[k] = Math.max(0, this.godCd[k] - dt);

      // Temporary buffs from potions tick down here.
      let buffsChanged = false;
      for (const k in this.buffs) {
        this.buffs[k] -= dt;
        if (this.buffs[k] <= 0) {
          delete this.buffs[k];
          buffsChanged = true;
        }
      }
      if (buffsChanged) this.recalcDerived(false);

      if (this.shield > 0) {
        this.shieldTimer -= dt;
        if (this.shieldTimer <= 0) this.shield = 0;
      }

      if (this.hotTimer > 0) {
        this.hotTimer -= dt;
        this.hp = Math.min(this.maxHealth, this.hp + this.hotRate * dt);
        if (Math.random() < dt * 14) {
          game.spawnParticles(this.x + U.rand(-12, 12), this.y - U.rand(4, 20), 1, '#8fce8a', {
            vx: U.rand(-8, 8), vy: U.rand(-34, -14), life: 0.8, size: 2, glow: true, drag: 0.6,
          });
        }
      }

      if (this.hpRegen > 0) {
        this.hp = Math.min(this.maxHealth, this.hp + this.hpRegen * dt);
      }

      const sprintHeld = (AC.Input.isDown('ShiftLeft') || AC.Input.isDown('ShiftRight')) && !AC.Input.isDown('AltLeft') && !AC.Input.isDown('AltRight') && AC.Movement.direction();
      if (this.staminaDelay <= 0 && !this.attack && !this.offAttack && this.dodgeTimer <= 0 && this.dashTimer <= 0 && !sprintHeld) {
        this.stamina = Math.min(this.maxStamina, this.stamina + this.staminaRegen * dt);
      }
      this.fp = Math.min(this.maxFp, this.fp + this.fpRegen * dt);

      // jump arc
      if (!this.grounded || this.z > 0 || this.vz !== 0) {
        this.vz -= GRAVITY * dt;
        this.z += this.vz * dt;
        if (this.z <= 0) {
          this.z = 0;
          this.vz = 0;
          if (!this.grounded) {
            this.grounded = true;
            game.spawnParticles(this.x, this.y, 10, '#6a6270', {
              speed: 85, life: 0.45, size: 3, drag: 3,
            });
            game.cam.shake = Math.max(game.cam.shake, 1.5);
          }
        } else {
          this.grounded = false;
        }
      }

      /* ── aim and body orientation ──────────────────────────
         The pilgrim's body faces the CURSOR, so an attack goes
         where the mouse points. But when the pilgrim is moving
         AWAY from the cursor, the body should turn to face the
         way they are actually going — otherwise a character
         running backwards slides along the ground on their heels,
         which is the single most puppet-like thing a third-person
         figure can do.

         So the movement direction wins when the two disagree by
         more than about a right angle, and the cursor wins the
         rest of the time. The turn is eased rather than snapped,
         because a body that pivots instantly reads as a turret.

         The easing is EXPONENTIAL, which means a body asked to
         travel a long way round takes longer and longer per
         degree — it slows into the turn and eases out of it, the
         way a person does. The turn rate is also capped, so a
         violent flick of the mouse cannot spin the pilgrim like a
         turntable, and the rate itself is what the renderer banks
         the body against. */
      let targetFacing = this.facing;
      let turning = false;
      if (!this.attack && this.dodgeTimer <= 0 && this.dashTimer <= 0 && game.mouseWorld && !AC.Input.mouse.middle) {
        const aim = U.angleTo(this.x, this.y, game.mouseWorld.x, game.mouseWorld.y);
        const moving = Math.hypot(this.vx, this.vy) > 3;
        targetFacing = aim;
        if (moving) {
          const moveAng = Math.atan2(this.vy, this.vx);
          const diff = Math.abs(U.angleDiff(moveAng, aim));
          /* Running away from the cursor, or broadside: face the
             way the pilgrim is going. */
          if (!game.lockTarget) {
            targetFacing = moveAng;
            turning = true;
          } else {
            turning = true;
          }
        } else {
          // Let the head look first. Large gaze changes become a planted pivot.
          if (!game.lockTarget && AC.Views.mode !== 0 && Math.abs(U.angleDiff(aim, this.facing)) < .9) targetFacing = this.facing;
          turning = true;
        }
      }
      this.turnToward(targetFacing, turning ? dt : 0);

      /* A dash or a dodge takes the body somewhere else entirely, so
         the pivot is not eased — it happens. The rate is set to
         whatever the turn actually was, so the renderer still banks
         the body correctly on the frame it swings round. */
      if (this.dashTimer > 0 || this.dodgeTimer > 0) {
        const want = this.dashTimer > 0 ? this.dashDir : this.dodgeDir;
        const jumped = U.angleDiff(want, this.facing);
        if (Math.abs(jumped) > 0.0005) {
          this.turnRate = jumped / Math.max(dt, 0.0001);
          this.facing = want;
        }
      }

      this.handleInput(dt, game);
      this.updateAttack(dt, game);
      this.updateOffAttack(dt, game);
      this.updateMovement(dt, game);

      // world collision
      const res = AC.World.resolveCircle(this.x, this.y, this.radius);
      this.x = res.x;
      this.y = res.y;

      // weapon resting pose
      if (!this.attack) {
        this.weaponAngle = U.lerpAngle(this.weaponAngle, this.facing - 0.78, 1 - Math.exp(-14 * dt));
      }
      /* The off-hand rests on the other side of the body, so the two
         arms do not overlap in the silhouette. */
      if (!this.offAttack) {
        this.offAngle = U.lerpAngle(this.offAngle, this.facing + 0.72, 1 - Math.exp(-14 * dt));
      }
    }

    handleInput(dt, game) {
      const IN = AC.Input;

      /* Q dashes — forward, or back if "back" is held. The god
         runes have moved to T and Y, because a dash and a spell
         should not share a key. */
      if (IN.justPressed('KeyQ')) this.tryDash(game);
      if (IN.justPressed('KeyT')) this.castGodRune(0, game);
      if (IN.justPressed('KeyY')) this.castGodRune(1, game);
      if (IN.justPressed('KeyR')) this.useFlask(game);
      if (IN.justPressed('KeyB')) this.tryParry(game);

      /* Space jumps. Z is the dodge-roll — a committed step in the
         direction the pilgrim is holding, which is what a dodge
         has always been. */
      if (IN.justPressed('Space')) this.tryJump(game);
      if (IN.justPressed('KeyZ')) this.tryDodge(game);

      /* X swaps the two hands over: what was in the left hand
         becomes the main armament, and vice versa. */
      if (IN.justPressed('KeyX')) this.swapWeapons(game);

      const atkL = IN.mouse.leftPressed || IN.justPressed('KeyJ');
      const atkH = IN.mouse.rightPressed || IN.justPressed('KeyK');
      if (atkL) this.tryAttack('light', game);
      if (atkH) this.tryAttack('heavy', game);

      /* The off-hand has its own swing, on U and I. It is NOT a
         modifier on the main attack — it is a separate strike that
         can land while the main arm is still recovering. That is
         what makes carrying two things worth anything. */
      const offL = IN.justPressed('KeyU');
      const offH = IN.justPressed('KeyI');
      if (offL) this.tryOffAttack('light', game);
      if (offH) this.tryOffAttack('heavy', game);
    }

    /* ───────────────────── weapon swapping ────────────────────
       The two hands trade places. Everything that depends on which
       armament is in which hand is re-read from the pair, so the
       swap is a single assignment rather than a scattering of
       conditionals elsewhere in the code. */
    swapWeapons(game) {
      if (this.dead) return;
      if (this.dodgeTimer > 0 || this.dashTimer > 0) return;
      if (this.attack || this.offAttack) return;

      const w = this.weapon;
      this.weapon = this.secondary;
      this.secondary = w;

      /* The crit chance lives in the derived numbers, so they have to
         be recomputed — but only the parts that read the armament. */
      this.recalcDerived(false);
      this.attack = null;
      this.offAttack = null;
      this.buffered = null;
      this.offBuffered = null;
      this.weaponAngle = this.facing - 0.78;
      this.offAngle = this.facing + 0.72;

      AC.Audio.click();
      if (game) {
        game.spawnParticles(this.x, this.y, 8, this.weapon.accent || '#c9a45c', {
          speed: 70, life: 0.4, size: 2.2, drag: 3, glow: true,
        });
      }
    }

    /* ───────────────────────── attack ───────────────────────── */

    tryAttack(kind, game) {
      if (this.dead || this.dodgeTimer > 0 || this.dashTimer > 0 || this.parryTimer > 0) return;
      if (this.attack) {
        this.buffered = kind;
        this.bufferedT = 0.32;
        return;
      }
      const data = this.weapon[kind];
      if (!data) return;
      if (this.stamina < data.stamina) return;

      this.stamina -= data.stamina;
      this.staminaDelay = 0.55;

      if (game.mouseWorld && !AC.Input.mouse.middle) {
        this.facing = U.angleTo(this.x, this.y, game.mouseWorld.x, game.mouseWorld.y);
      }
      this.attackFlip = !this.attackFlip;

      const asm = this.attackSpeedMul;
      this.attack = {
        kind,
        data,
        weapon: this.weapon,
        critChance: this.critChance,
        phase: 'windup',
        t: 0,
        angle: this.facing,
        swingDir: this.attackFlip ? 1 : -1,
        windup: data.windup / asm,
        active: data.active / asm,
        recovery: data.recovery / asm,
      };

      AC.Audio.swing(kind === 'heavy');
    }

    updateAttack(dt, game) {
      const a = this.attack;
      if (!a) return;

      a.t += dt;
      if (a.phase === 'windup') {
        if (a.t >= a.windup) {
          a.phase = 'active';
          a.t = 0;
          this.resolveHit(game, a);
          const lunge = a.data.lunge || 0;
          if (lunge > 0) {
            this.lungeX = Math.cos(a.angle) * lunge * 12;
            this.lungeY = Math.sin(a.angle) * lunge * 12;
          }
        }
      } else if (a.phase === 'active') {
        if (a.t >= a.active) { a.phase = 'recovery'; a.t = 0; }
      } else {
        if (a.t >= a.recovery) {
          this.attack = null;
          if (this.buffered) {
            const next = this.buffered;
            this.buffered = null;
            this.bufferedT = 0;
            this.tryAttack(next, game);
          }
        }
      }

      // swing pose
      const cur = this.attack;
      if (cur) {
        const arc = (cur.data.arc || this.weapon.arc) * 0.6;
        const startRel = -cur.swingDir * arc;
        const endRel = cur.swingDir * arc;
        let rel;
        if (cur.phase === 'windup') {
          const t = U.smooth(U.clamp(cur.t / cur.windup, 0, 1));
          rel = U.lerp(-cur.swingDir * 0.9, startRel, t);
        } else if (cur.phase === 'active') {
          const t = U.easeOut(U.clamp(cur.t / cur.active, 0, 1));
          rel = U.lerp(startRel, endRel, t);
        } else {
          const t = U.clamp(cur.t / cur.recovery, 0, 1);
          rel = U.lerp(endRel, -cur.swingDir * 0.9, t * t);
        }
        this.weaponAngle = cur.angle + rel;
      }
    }

    resolveHit(game, a) {
      const data = a.data;
      /* The armament that swung is carried on the attack itself, not
         read off the player, because the off-hand strikes with a
         different one. */
      const w = a.weapon || this.weapon;
      const critChance = a.critChance !== undefined ? a.critChance : this.critChance;

      const counter = this.riposteTimer > 0 ? 1.5 : 1;
      if (w.ranged) {
        this.riposteTimer = 0;
        const pr = data.projectile;
        const count = pr.count || 1;
        const spread = pr.spread || 0;
        for (let i = 0; i < count; i++) {
          let ang = a.angle;
          if (count > 1) ang += (i - (count - 1) / 2) * spread;
          else if (spread > 0) ang += U.rand(-spread, spread);
          const ox = this.x + Math.cos(ang) * 24;
          const oy = this.y + Math.sin(ang) * 24;
          game.projectiles.push(new Projectile({
            x: ox, y: oy, angle: ang,
            speed: pr.speed, radius: pr.radius,
            damage: data.damage * this.damageMul * counter,
            owner: 'player', color: pr.color, life: pr.life,
            splash: pr.splash, poise: data.poise,
            pierce: !!pr.pierce, stun: pr.stun || 0,
          }));
        }
        const mx = this.x + Math.cos(a.angle) * 30;
        const my = this.y + Math.sin(a.angle) * 30;
        game.spawnParticles(mx, my, w.gun ? 16 : 8, pr.color, {
          vx: Math.cos(a.angle) * 150 + U.rand(-60, 60),
          vy: Math.sin(a.angle) * 150 + U.rand(-60, 60),
          life: w.gun ? 0.28 : 0.35, glow: true, size: w.gun ? 3.4 : 2.5,
        });
        if (w.gun) {
          const recoil = pr.recoil || 0;
          this.knockX -= Math.cos(a.angle) * recoil;
          this.knockY -= Math.sin(a.angle) * recoil;
          AC.Audio.shot(count > 4 ? 'scatter' : data.damage > 40 ? 'cannon' : 'rifle');
          game.cam.shake = Math.max(game.cam.shake, 3 + (count > 1 ? 3.5 : 0) + recoil * 0.02);
        } else {
          game.cam.shake = Math.max(game.cam.shake, 2.5);
        }
        return;
      }

      const reach = data.reach || w.reach;
      const arc = data.arc || w.arc;
      let hits = 0;
      let critAny = false;
      let hitX = 0;
      let hitY = 0;

      for (const e of game.enemies) {
        if (!e.alive) continue;
        const d = U.dist(this.x, this.y, e.x, e.y);
        if (d > reach + e.radius) continue;
        const ang = U.angleTo(this.x, this.y, e.x, e.y);
        const tolerance = arc / 2 + Math.atan2(e.radius, Math.max(24, d));
        if (Math.abs(U.angleDiff(ang, a.angle)) > tolerance) continue;

        const crit = Math.random() < critChance;
        const dmg = data.damage * this.damageMul * counter * U.rand(0.92, 1.08) * (crit ? 1.8 : 1);
        e.takeDamage(dmg, game, {
          poise: data.poise,
          crit,
          angle: ang,
          sourceX: this.x,
          sourceY: this.y,
        });
        hits++;
        critAny = critAny || crit;
        hitX = e.x;
        hitY = e.y;
      }

      if (hits > 0) {
        this.riposteTimer = 0;
        game.hitstop = Math.max(game.hitstop, a.kind === 'heavy' ? 0.075 : 0.05);
        game.cam.shake = Math.max(game.cam.shake, a.kind === 'heavy' ? 9 : 5.5);
        AC.Audio.hit(a.kind === 'heavy', critAny);
        game.spawnParticles(hitX, hitY, 10, critAny ? '#ffd98a' : '#d8cbb0', {
          speed: 200, life: 0.35, glow: true, size: 2,
        });
      }
    }

    /* ─────────────────────── the off-hand ───────────────────────
       The left arm has its own swing, on U and I. It is deliberately
       independent of the main attack: the off-hand can be out and
       about while the main arm is still in its recovery, which is
       the whole reason a pilgrim carries two things at once.

       It is also weaker than the main armament, and it has its own
       crit chance, so leaning on it is a choice rather than a
       strict upgrade. */
    tryOffAttack(kind, game) {
      if (this.dead || this.dodgeTimer > 0 || this.dashTimer > 0 || this.parryTimer > 0) return;
      if (this.offAttack) {
        this.offBuffered = kind;
        this.offBufferedT = 0.32;
        return;
      }
      const data = this.secondary[kind];
      if (!data) return;
      if (this.stamina < data.stamina) return;

      this.stamina -= data.stamina;
      this.staminaDelay = Math.max(this.staminaDelay, 0.3);

      if (game.mouseWorld && !AC.Input.mouse.middle) {
        this.facing = U.angleTo(this.x, this.y, game.mouseWorld.x, game.mouseWorld.y);
      }
      this.offAttackFlip = !this.offAttackFlip;

      const asm = this.attackSpeedMul;
      this.offAttack = {
        kind,
        data,
        weapon: this.secondary,
        critChance: this.offCritChance,
        phase: 'windup',
        t: 0,
        angle: this.facing,
        swingDir: this.offAttackFlip ? -1 : 1,
        windup: data.windup / asm,
        active: data.active / asm,
        recovery: data.recovery / asm,
      };

      AC.Audio.swing(kind === 'heavy');
    }

    updateOffAttack(dt, game) {
      const a = this.offAttack;
      if (!a) return;

      a.t += dt;
      if (a.phase === 'windup') {
        if (a.t >= a.windup) {
          a.phase = 'active';
          a.t = 0;
          this.resolveHit(game, a);
          const lunge = a.data.lunge || 0;
          if (lunge > 0) {
            /* The off-hand's lunge is a fraction of the main arm's —
               it shoves, it does not launch the pilgrim. */
            this.lungeX += Math.cos(a.angle) * lunge * 5;
            this.lungeY += Math.sin(a.angle) * lunge * 5;
          }
        }
      } else if (a.phase === 'active') {
        if (a.t >= a.active) { a.phase = 'recovery'; a.t = 0; }
      } else {
        if (a.t >= a.recovery) {
          this.offAttack = null;
          if (this.offBuffered) {
            const next = this.offBuffered;
            this.offBuffered = null;
            this.offBufferedT = 0;
            this.tryOffAttack(next, game);
          }
        }
      }

      /* The off-hand's pose. It sweeps the OTHER way to the main
         arm — a figure that swings both hands the same way reads as
         a windmill, not a fighter. */
      const cur = this.offAttack;
      if (cur) {
        const arc = (cur.data.arc || this.secondary.arc) * 0.6;
        const startRel = -cur.swingDir * arc;
        const endRel = cur.swingDir * arc;
        let rel;
        if (cur.phase === 'windup') {
          const t = U.smooth(U.clamp(cur.t / cur.windup, 0, 1));
          rel = U.lerp(-cur.swingDir * 0.9, startRel, t);
        } else if (cur.phase === 'active') {
          const t = U.easeOut(U.clamp(cur.t / cur.active, 0, 1));
          rel = U.lerp(startRel, endRel, t);
        } else {
          const t = U.clamp(cur.t / cur.recovery, 0, 1);
          rel = U.lerp(endRel, -cur.swingDir * 0.9, t * t);
        }
        this.offAngle = cur.angle + rel;
      }
    }

    /* ───────────────────────── dash ──────────────────────────
       A quick step in the direction the pilgrim is facing, or back
       the way they came if they are holding "back". It is not a
       dodge: it does not roll, it does not grant invulnerability,
       and it costs far less. It exists so the pilgrim can close a
       small gap or slip backwards off a ledge without spending the
       stamina a roll would.

       The dash reads as a hard push-off with the trailing leg, and
       the body leans into it — which is what the renderer draws
       from `dashTimer`. */
    tryDash(game) {
      if (this.dead || this.dodgeTimer > 0 || this.dashTimer > 0) return;
      if (this.dashCd > 0) return;
      if (this.attack && this.attack.phase === 'windup') return;
      if (!this.grounded && this.z > 0.5) return;

      const IN = AC.Input;
      /* Holding "back" dashes backwards; otherwise the pilgrim
         dashes the way they are looking. */
      const back = IN.isDown('KeyS') || IN.isDown('ArrowDown');
      const dir = back ? this.facing + Math.PI : this.facing;
      this.dashDir = dir;
      this.dashTimer = this.dashMax;
      this.dashCd = 0.42;
      this.attack = null;
      this.vx = 0;
      this.vy = 0;

      AC.Audio.dodge();
      game.spawnParticles(this.x, this.y, 5, '#6a6270', {
        speed: 50, life: 0.32, size: 2.6, drag: 3,
      });
    }

    /* ───────────────────────── dodge ───────────────────────── */

    tryDodge(game) {
      if (this.dead || this.dodgeTimer > 0 || this.dodgeCd > 0) return;
      if (this.stamina < this.dodgeCost) return;
      if (this.attack && this.attack.phase === 'windup') return;

      const dir = AC.Movement.direction();
      if (!dir) {
        // No stick direction: roll backwards, away from the aim.
        this.dodgeDir = this.facing + Math.PI;
      } else {
        this.dodgeDir = Math.atan2(dir.y, dir.x);
      }

      this.stamina -= this.dodgeCost;
      this.staminaDelay = 0.55;
      this.attack = null;
      this.dodgeTimer = this.dodgeMax;
      this.iframeTimer = Math.max(this.iframeTimer, 0.23 * this.iframeScale);
      this.ghostTimer = 0;
      this.vx = 0;
      this.vy = 0;

      AC.Audio.dodge();
      game.spawnParticles(this.x, this.y, 6, '#6a6270', {
        speed: 60, life: 0.4, size: 3, drag: 3,
      });
    }

    /* ───────────────────────── jump ─────────────────────────── */

    tryJump(game) {
      if (this.dead || this.dodgeTimer > 0) return;
      if (!this.grounded || this.z > 0.5) return;
      this.vz = JUMP_SPEED;
      this.z = 0.001;
      this.grounded = false;
      AC.Audio.jump();
      game.spawnParticles(this.x, this.y, 6, '#6a6270', {
        speed: 55, life: 0.35, size: 2.6, drag: 3,
      });
    }

    /* ───────────────────────── movement ─────────────────────── */
    /* The actual locomotion lives in movement.js so it stays a
       self-contained, tunable module. */
    updateMovement(dt, game) {
      AC.Movement.update(this, dt, game);
    }

    /* ─────────────────────── god runes ──────────────────────── */

    castGodRune(slot, game) {
      if (this.dead) return;
      const id = this.godRunes[slot];
      if (!id) return;
      const rune = AC.DATA.GOD_RUNES.find((r) => r.id === id);
      if (!rune) return;
      if ((this.godCd[id] || 0) > 0) return;
      if (this.fp < rune.cost) {
        game.addText(this.x, this.y - 46, 'not enough focus', '#5f8fb8', { size: 11, life: 0.6 });
        return;
      }

      this.fp -= rune.cost;
      this.godCd[id] = rune.cooldown;
      this.castFlash = 0.4;
      this.staminaDelay = Math.max(this.staminaDelay, 0.2);
      AC.Audio.cast(id);

      const power = this.godRunePower;
      game.spawnParticles(this.x, this.y, 18, rune.accent, {
        speed: 180, life: 0.6, glow: true, size: 2.6,
      });

      if (id === 'rhoc') {
        const fromX = this.x;
        const fromY = this.y;
        const dir = this.facing;
        const nx = this.x + Math.cos(dir) * 270;
        const ny = this.y + Math.sin(dir) * 270;
        const res = AC.World.resolveCircle(nx, ny, this.radius);
        this.x = res.x;
        this.y = res.y;
        this.iframeTimer = Math.max(this.iframeTimer, 0.3);
        this.knockX = 0;
        this.knockY = 0;

        game.spawnParticles(fromX, fromY, 16, rune.accent, { speed: 120, life: 0.5, glow: true, size: 3 });
        for (let i = 1; i <= 12; i++) {
          const t = i / 12;
          game.spawnParticles(U.lerp(fromX, this.x, t), U.lerp(fromY, this.y, t), 1, rune.accent, {
            vx: U.rand(-20, 20), vy: U.rand(-40, -10), life: U.rand(0.4, 0.9), size: 3, glow: true, drag: 1.2,
          });
        }
        for (const e of game.enemies) {
          if (!e.alive) continue;
          if (U.distToSegment(e.x, e.y, fromX, fromY, this.x, this.y) < 72 + e.radius) {
            e.takeDamage(46 * power, game, {
              poise: 45, crit: false,
              angle: U.angleTo(fromX, fromY, e.x, e.y),
              sourceX: fromX, sourceY: fromY,
            });
          }
        }
        game.cam.shake = Math.max(game.cam.shake, 7);
      }

      else if (id === 'vael') {
        game.projectiles.push(new Projectile({
          x: this.x + Math.cos(this.facing) * 26,
          y: this.y + Math.sin(this.facing) * 26,
          angle: this.facing,
          speed: 940, radius: 19,
          damage: 74 * power,
          owner: 'player', color: '#8fd3ff', life: 1.1,
          pierce: true, stun: 1.2, poise: 60, type: 'lance',
        }));
        game.cam.shake = Math.max(game.cam.shake, 5);
        this.knockX -= Math.cos(this.facing) * 120;
        this.knockY -= Math.sin(this.facing) * 120;
      }

      else if (id === 'mor') {
        this.shield = 95 * power;
        this.shieldTimer = 4.5;
        game.addText(this.x, this.y - 40, 'WARDED', rune.accent, { size: 13, life: 0.9 });
      }

      else if (id === 'ithra') {
        this.hotTimer = 3;
        this.hotRate = this.maxHealth * 0.12;
        game.addText(this.x, this.y - 40, 'BLOOM', rune.accent, { size: 13, life: 1 });
      }

      else if (id === 'karn') {
        for (const e of game.enemies) {
          if (!e.alive) continue;
          if (U.dist(this.x, this.y, e.x, e.y) <= 300) {
            e.rooted = Math.max(e.rooted, 2.5);
            e.stun = Math.max(e.stun, 0.35);
            e.takeDamage(26 * power, game, {
              poise: 999, crit: false,
              angle: U.angleTo(this.x, this.y, e.x, e.y),
              sourceX: this.x, sourceY: this.y,
            });
          }
        }
        game.shockwaves.push(new Shockwave({
          x: this.x, y: this.y, r: 30, maxR: 300, speed: 1100,
          damage: 0, color: rune.accent, width: 8, cosmetic: true,
        }));
        game.cam.shake = Math.max(game.cam.shake, 8);
      }
    }

    useFlask(game) {
      if (this.dead || this.flasks <= 0 || this.flaskTimer > 0) return;
      if (this.hp >= this.maxHealth - 0.5) {
        game.addText(this.x, this.y - 44, 'unharmed', '#7d9a63', { size: 11, life: 0.6 });
        return;
      }
      this.flasks--;
      this.flaskTimer = 0.65;
      const amount = this.maxHealth * 0.45;
      this.hp = Math.min(this.maxHealth, this.hp + amount);
      this.hotTimer = 0;
      game.addText(this.x, this.y - 40, `+${Math.round(amount)}`, '#e05663', { size: 18, bold: true });
      game.spawnParticles(this.x, this.y - 6, 14, '#c8484f', {
        speed: 90, life: 0.7, glow: true, size: 2.6,
      });
      AC.Audio.flask();
    }

    /* ──────────────────────── damage ────────────────────────── */

    tryParry(game) {
      if (this.dead || !this.grounded || this.attack || this.offAttack || this.dodgeTimer > 0 || this.dashTimer > 0 || this.parryCd > 0 || this.stamina < 18) return false;
      this.stamina -= 18;
      this.staminaDelay = Math.max(this.staminaDelay, 0.55);
      this.parryTimer = 0.22;
      this.parryCd = 0.85;
      this.wardFlash = 0.22;
      if (game.mouseWorld) this.facing = U.angleTo(this.x, this.y, game.mouseWorld.x, game.mouseWorld.y);
      game.spawnParticles(this.x, this.y, 6, '#d3e8ed', { speed: 70, life: 0.3, size: 2, glow: true });
      AC.Audio.swing(false);
      return true;
    }

    takeDamage(amount, game, opts = {}) {
      if (this.dead || this.iframeTimer > 0) return;
      const incoming = opts.sourceX !== undefined ? U.angleTo(this.x, this.y, opts.sourceX, opts.sourceY) : this.facing + Math.PI;
      if (this.parryTimer > 0 && opts.parryable && Math.abs(U.angleDiff(incoming, this.facing)) < 1.2) {
        this.parryTimer = 0;
        this.riposteTimer = 2.4;
        this.iframeTimer = 0.18;
        this.wardFlash = 0.6;
        this.stamina = Math.min(this.maxStamina, this.stamina + 12);
        if (opts.attacker) { opts.attacker.stun = Math.max(opts.attacker.stun || 0, 0.75); opts.attacker.poise = 0; }
        game.addText(this.x, this.y - 48, 'PARRY · COUNTER READY', '#ecd39a', { size: 14, bold: true, life: 1.5 });
        game.spawnParticles(this.x + Math.cos(this.facing) * 24, this.y + Math.sin(this.facing) * 24, 22, '#ecd39a', { speed: 180, size: 2, life: 0.55, glow: true });
        game.hitstop = Math.max(game.hitstop, 0.06);
        AC.Audio.block();
        return;
      }

      let dmg = amount * (1 - this.defense);

      if (this.shield > 0) {
        const absorbed = Math.min(this.shield, dmg);
        this.shield -= absorbed;
        dmg -= absorbed;
        game.spawnParticles(this.x, this.y, 10, '#a48cd8', {
          speed: 150, life: 0.4, glow: true, size: 2.4,
        });
        game.addText(this.x, this.y - 34, absorbed >= amount * (1 - this.defense) ? 'WARD' : 'ward broken', '#a48cd8', { size: 12 });
        AC.Audio.block();
        if (this.shield <= 0) {
          this.shield = 0;
          game.damageArea(this.x, this.y, 150, 45 * this.godRunePower, '#a48cd8');
          game.shockwaves.push(new Shockwave({
            x: this.x, y: this.y, r: 20, maxR: 150, speed: 900,
            damage: 0, color: '#a48cd8', width: 7, cosmetic: true,
          }));
          game.cam.shake = Math.max(game.cam.shake, 9);
        }
        if (dmg <= 0) {
          this.iframeTimer = Math.max(this.iframeTimer, 0.14);
          return;
        }
      }

      if (dmg <= 0) return;

      this.hp -= dmg;
      this.hurtFlash = 0.35;
      this.iframeTimer = 0.45;
      this.staminaDelay = Math.max(this.staminaDelay, 0.5);

      game.addText(this.x + U.rand(-10, 10), this.y - 36, `-${Math.round(dmg)}`, '#e05663', {
        size: 16, bold: true,
      });
      game.spawnParticles(this.x, this.y, 12, '#a5333f', {
        speed: 170, life: 0.5, size: 2.6, gravity: 60,
      });
      game.cam.shake = Math.max(game.cam.shake, 8);
      game.hitstop = Math.max(game.hitstop, 0.05);
      AC.Audio.hurt();
      AC.UI.flash('hit');

      if (opts.angle !== undefined) {
        this.knockX += Math.cos(opts.angle) * 170;
        this.knockY += Math.sin(opts.angle) * 170;
      }

      if (this.hp <= 0) {
        // The Hollow Ward: survive one fatal blow per pilgrimage.
        if (this.rites.ward > 0) {
          this.rites.ward -= 1;
          this.hp = Math.max(1, Math.round(this.maxHealth * 0.35));
          this.iframeTimer = 1.4;
          this.shield = 0;
          this.wardFlash = 0.8;
          game.spawnParticles(this.x, this.y, 30, '#c9a45c', {
            speed: 200, life: 0.9, glow: true, size: 3, gravity: -20,
          });
          game.addText(this.x, this.y - 52, 'WARDED', '#c9a45c', { size: 16, bold: true, life: 1.4 });
          game.cam.shake = Math.max(game.cam.shake, 12);
          AC.Audio.levelup();
          return;
        }
        this.hp = 0;
        this.die(game);
      }
    }

    die(game) {
      if (this.dead) return;
      this.dead = true;
      this.alive = false;
      this.attack = null;
      this.offAttack = null;
      this.offBuffered = null;
      this.dashTimer = 0;
      this.parryTimer = 0;
      this.riposteTimer = 0;
      this.dodgeTimer = 0;
      game.spawnParticles(this.x, this.y, 34, '#a5333f', { speed: 220, life: 1.1, size: 3, gravity: 80 });
      game.spawnParticles(this.x, this.y, 18, this.race.accent, { speed: 130, life: 0.9, glow: true, size: 2.4 });
      AC.Audio.death();
      game.onPlayerDeath(this);
    }
  }

  /* ═══════════════════════════ ENEMY ═══════════════════════════ */

  class Enemy {
    constructor(kind, x, y) {
      const def = AC.DATA.ENEMIES[kind];
      this.kind = kind;
      this.def = def;
      this.name = def.name;
      this.x = x;
      this.y = y;
      this.radius = def.radius;
      this.maxHp = def.hp;
      this.hp = def.hp;
      this.speed = def.speed;
      this.alive = true;
      this.state = 'idle';
      this.stateT = 0;
      this.cooldown = U.rand(0.35, 1.2);
      this.facing = U.rand(0, TAU);
      this.attack = null;
      this.didHit = false;
      this.dashDir = 0;
      this.hitFlash = 0;
      this.poise = 0;
      this.stun = 0;
      this.rooted = 0;
      this.knockX = 0;
      this.knockY = 0;
      this.deadT = 0;
      this.hpVisible = 0;
      this.campId = null;
      this.isBoss = false;
      this.dormant = false;
    }

    update(dt, game) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      const kd = Math.exp(-9 * dt);
      this.knockX *= kd;
      this.knockY *= kd;
      this.x += this.knockX * dt;
      this.y += this.knockY * dt;

      if (!this.alive) {
        this.deadT += dt;
        return;
      }

      this.cooldown -= dt;
      this.stun = Math.max(0, this.stun - dt);
      this.rooted = Math.max(0, this.rooted - dt);
      this.hpVisible = Math.max(0, this.hpVisible - dt);
      this.stateT += dt;

      const p = game.player;
      if (!p || p.dead) {
        this.resolveWorld();
        return;
      }

      const d = U.dist(this.x, this.y, p.x, p.y);
      const angToP = U.angleTo(this.x, this.y, p.x, p.y);
      const def = this.def;

      if (this.stun > 0) {
        this.resolveWorld();
        return;
      }

      switch (this.state) {
        case 'idle': {
          this.facing = U.lerpAngle(this.facing, angToP, dt * 1.4);
          if (d < def.aggro) { this.state = 'chase'; this.stateT = 0; }
          break;
        }

        case 'chase': {
          this.facing = U.lerpAngle(this.facing, angToP, dt * def.turn * 0.25);
          if (this.rooted <= 0) {
            const want = def.attackRange * 0.82;
            if (d > want) this.moveToward(p.x, p.y, def.speed, dt);
            else if (this.cooldown <= 0) this.beginWindup(game);
          }
          if (d > def.aggro * 1.7) { this.state = 'idle'; this.stateT = 0; }
          break;
        }

        case 'windup': {
          if (this.rooted <= 0 && this.attack) {
            this.facing = U.lerpAngle(this.facing, angToP, dt * (this.attack.dash ? 0.6 : 1.6));
          }
          if (this.stateT >= this.attack.windup) this.beginActive(game);
          break;
        }

        case 'active': {
          if (this.attack.dash) {
            this.x += Math.cos(this.dashDir) * this.attack.dashSpeed * dt;
            this.y += Math.sin(this.dashDir) * this.attack.dashSpeed * dt;
            if (!this.didHit) this.tryHitPlayer(game);
          }
          if (this.stateT >= this.attack.active) {
            this.state = 'recover';
            this.stateT = 0;
          }
          break;
        }

        case 'recover': {
          if (this.stateT >= this.attack.recovery) {
            this.state = 'chase';
            this.stateT = 0;
            this.cooldown = U.rand(def.cooldown[0], def.cooldown[1]);
          }
          break;
        }

        default:
          break;
      }

      this.resolveWorld();
    }

    beginWindup(game) {
      const def = this.def;
      this.attack = {
        windup: def.windup,
        active: def.active,
        recovery: def.recovery,
        reach: def.reach,
        arc: def.arc,
        damage: def.damage,
        dash: !!def.lunge,
        dashSpeed: def.lunge || 0,
        kind: this.kind,
      };
      this.state = 'windup';
      this.stateT = 0;
      this.didHit = false;
      this.dashDir = this.facing;
      if (this.def.elite) AC.Audio.swing(false);
    }

    beginActive(game) {
      this.state = 'active';
      this.stateT = 0;

      if (this.attack.dash) {
        this.dashDir = this.facing;
        AC.Audio.swing(false);
        return;
      }

      this.tryHitPlayer(game);

      if (this.def.slam) {
        game.shockwaves.push(new Shockwave({
          x: this.x, y: this.y, r: 30, maxR: 155,
          speed: 520, damage: 14, color: '#c9a45c', width: 5,
        }));
        game.spawnParticles(this.x, this.y, 14, '#c9a45c', {
          speed: 180, life: 0.5, glow: true, size: 2.2, gravity: 90,
        });
        if (game.cam) game.cam.shake = Math.max(game.cam.shake, 5);
      }
    }

    tryHitPlayer(game) {
      const p = game.player;
      if (!p || p.dead) return false;
      if ((p.z || 0) > AIR_CLEAR_HEIGHT - 2) return false;
      const d = U.dist(this.x, this.y, p.x, p.y);
      const reach = this.attack.reach + p.radius;
      if (d > reach) return false;
      const ang = U.angleTo(this.x, this.y, p.x, p.y);
      if (Math.abs(U.angleDiff(ang, this.facing)) > this.attack.arc / 2 + 0.18) return false;
      p.takeDamage(this.attack.damage, game, {
        parryable: true, attacker: this,
        angle: ang,
        sourceX: this.x,
        sourceY: this.y,
      });
      this.didHit = true;
      return true;
    }

    moveToward(tx, ty, speed, dt) {
      const a = U.angleTo(this.x, this.y, tx, ty);
      this.x += Math.cos(a) * speed * dt;
      this.y += Math.sin(a) * speed * dt;
    }

    resolveWorld() {
      const res = AC.World.resolveCircle(this.x, this.y, this.radius);
      this.x = res.x;
      this.y = res.y;
    }

    takeDamage(amount, game, opts = {}) {
      if (!this.alive) return;

      let dmg = Math.max(1, amount);
      let blocked = false;

      if (this.def.shield && this.state !== 'stunned') {
        const sx = opts.sourceX !== undefined ? opts.sourceX : this.x;
        const sy = opts.sourceY !== undefined ? opts.sourceY : this.y;
        const ang = U.angleTo(this.x, this.y, sx, sy);
        if (Math.abs(U.angleDiff(ang, this.facing)) < 1.15) {
          dmg *= 0.45;
          blocked = true;
        }
      }

      this.hp -= dmg;
      this.hitFlash = 0.16;
      this.hpVisible = 3;

      if (!this.def.noStagger) {
        this.poise += opts.poise || 0;
        if (this.poise >= this.def.poise) {
          this.poise = 0;
          this.stun = Math.max(this.stun, 0.42);
        }
      }

      if (opts.angle !== undefined) {
        const kb = this.def.noStagger ? 0.05 : this.def.elite ? 0.3 : 1;
        this.knockX += Math.cos(opts.angle) * 95 * kb;
        this.knockY += Math.sin(opts.angle) * 95 * kb;
      }

      game.addText(
        this.x + U.rand(-8, 8),
        this.y - this.radius - 12,
        `${Math.round(dmg)}`,
        opts.crit ? '#ffd98a' : '#e9e2d2',
        { size: opts.crit ? 17 : 13, bold: !!opts.crit }
      );
      game.spawnParticles(this.x, this.y - 4, opts.crit ? 10 : 6, blocked ? '#9db7c8' : this.def.accent, {
        speed: 150, life: 0.35, size: 2,
      });
      if (blocked) AC.Audio.block();

      if (this.hp <= 0) this.die(game);
    }

    die(game) {
      if (!this.alive) return;
      this.alive = false;
      this.deadT = 0;
      this.state = 'dead';
      this.attack = null;

      game.spawnParticles(this.x, this.y, 24, this.def.accent, {
        speed: 200, life: 0.9, glow: true, size: 2.6, gravity: 40,
      });
      game.spawnParticles(this.x, this.y, 16, '#2a2531', {
        speed: 110, life: 1.1, size: 4,
      });
      AC.Audio.sentinelDown();
      game.onEnemyKilled(this);
    }
  }

  /* ═══════════════════════════ BOSS ════════════════════════════ */

  const BOSS_ACTIONS = {
    cleave: { windup: 0.55, active: 0.26, recovery: 0.7, reach: 154, arc: 2.3, damage: 30, kind: 'cleave' },
    slam: { windup: 0.8, active: 0.3, recovery: 0.85, maxR: 430, damage: 26, kind: 'slam' },
    charge: { windup: 0.6, active: 0.5, recovery: 0.9, reach: 110, damage: 24, kind: 'charge', dash: true, dashSpeed: 800 },
    storm: { windup: 0.9, active: 0.6, recovery: 1.0, maxR: 540, damage: 22, kind: 'storm' },
    summon: { windup: 0.7, active: 0.3, recovery: 0.8, kind: 'summon' },
  };

  class Boss extends Enemy {
    constructor(x, y) {
      super('boss', x, y);
      this.isBoss = true;
      this.dormant = true;
      this.awake = false;
      this.state = 'dormant';
      this.stateT = 0;
      this.phase = 1;
      this.transitioned = false;
      this.cooldown = 2.4;
      this.action = null;
      this.didHit = false;
      this.lastAction = null;
    }

    awaken(game) {
      this.dormant = false;
      this.awake = true;
      this.state = 'intro';
      this.stateT = 0;
      AC.Audio.bossRoar();
      game.cam.shake = 18;
      game.hitstop = Math.max(game.hitstop, 0.12);
      game.spawnParticles(this.x, this.y, 40, '#c9a45c', {
        speed: 260, life: 1.2, glow: true, size: 3, gravity: -20,
      });
    }

    update(dt, game) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      if (!this.alive) {
        this.deadT += dt;
        return;
      }

      const p = game.player;
      if (this.dormant) {
        if (p && !p.dead && U.dist(this.x, this.y, p.x, p.y) < 360) this.awaken(game);
        return;
      }

      this.stateT += dt;
      this.hpVisible = Math.max(0, this.hpVisible - dt);
      const d = p ? U.dist(this.x, this.y, p.x, p.y) : 999;
      const angToP = p ? U.angleTo(this.x, this.y, p.x, p.y) : this.facing;

      // phase two
      if (!this.transitioned && this.hp <= this.maxHp * 0.5) {
        this.transitioned = true;
        this.phase = 2;
        this.state = 'phase';
        this.stateT = 0;
        this.attack = null;
        AC.Audio.bossRoar();
        game.cam.shake = 20;
        game.hitstop = Math.max(game.hitstop, 0.14);
        game.shockwaves.push(new Shockwave({
          x: this.x, y: this.y, r: 40, maxR: 460, speed: 620,
          damage: 20, color: '#c9a45c', width: 9,
        }));
        game.spawnParticles(this.x, this.y, 46, '#c9a45c', {
          speed: 320, life: 1.3, glow: true, size: 3.2,
        });
        AC.UI.toast('THE HOLLOW KING UNBINDS', 'The god rune within him burns brighter.', 3.6);
        return;
      }

      if (this.stun > 0) this.stun = Math.max(0, this.stun - dt);

      switch (this.state) {
        case 'dormant':
          break;

        case 'intro': {
          this.facing = U.lerpAngle(this.facing, angToP, dt * 2);
          if (Math.random() < dt * 20) {
            game.spawnParticles(this.x + U.rand(-50, 50), this.y + U.rand(-50, 50), 1, '#c9a45c', {
              vx: U.rand(-10, 10), vy: U.rand(-50, -20), life: U.rand(0.5, 1), glow: true, size: 2.4,
            });
          }
          if (this.stateT >= 2.0) {
            this.state = 'chase';
            this.stateT = 0;
            this.cooldown = 0.9;
          }
          break;
        }

        case 'phase': {
          if (this.stateT >= 1.7) {
            this.state = 'chase';
            this.stateT = 0;
            this.cooldown = 0.7;
          }
          break;
        }

        case 'chase': {
          this.facing = U.lerpAngle(this.facing, angToP, dt * 2.4);
          if (d > 145) this.moveToward(p.x, p.y, this.speed * (this.phase === 2 ? 1.18 : 1), dt);
          this.cooldown -= dt;
          if (this.cooldown <= 0 && d < 620 && p && !p.dead) this.chooseAction(d, game);
          break;
        }

        case 'windup': {
          const act = this.action;
          if (!act) { this.state = 'chase'; break; }
          const track = act.kind === 'cleave' || act.kind === 'slam' ? 1.1 : 0.25;
          this.facing = U.lerpAngle(this.facing, angToP, dt * track);
          if (this.stateT >= act.windup) {
            this.state = 'active';
            this.stateT = 0;
            this.performAction(game);
          }
          break;
        }

        case 'active': {
          const act = this.action;
          if (!act) { this.state = 'chase'; break; }

          if (act.kind === 'charge') {
            this.x += Math.cos(this.dashDir) * act.dashSpeed * dt;
            this.y += Math.sin(this.dashDir) * act.dashSpeed * dt;
            if (!this.didHit && p && !p.dead) {
              if (U.dist(this.x, this.y, p.x, p.y) < this.radius + p.radius + 14) {
                p.takeDamage(act.damage, game, {
                  angle: this.dashDir,
                  sourceX: this.x - Math.cos(this.dashDir) * 40,
                  sourceY: this.y - Math.sin(this.dashDir) * 40,
                });
                this.didHit = true;
                game.cam.shake = 12;
              }
            }
          }

          if (this.stateT >= act.active) {
            this.state = 'recover';
            this.stateT = 0;
            this.didHit = false;
          }
          break;
        }

        case 'recover': {
          if (this.stateT >= this.action.recovery) {
            this.state = 'chase';
            this.stateT = 0;
            this.cooldown = this.phase === 2 ? U.rand(0.7, 1.15) : U.rand(1.15, 1.75);
            this.attack = null;
            this.action = null;
          }
          break;
        }

        default:
          break;
      }

      this.resolveWorld();
    }

    chooseAction(d, game) {
      const roll = Math.random();
      let type;

      if (this.phase === 2 && roll < 0.16 && this.countAdds(game) < 5) {
        type = 'summon';
      } else if (this.phase === 2 && roll < 0.4) {
        type = 'storm';
      } else if (d > 250) {
        type = 'charge';
      } else if (d < 190 && roll < 0.62) {
        type = 'cleave';
      } else if (roll < 0.82) {
        type = 'slam';
      } else {
        type = 'cleave';
      }

      if (type === this.lastAction && type !== 'cleave' && Math.random() < 0.5) {
        type = type === 'slam' ? 'cleave' : 'slam';
      }
      this.lastAction = type;

      this.action = { ...BOSS_ACTIONS[type], type };
      this.attack = this.action;
      this.state = 'windup';
      this.stateT = 0;
      this.didHit = false;
      this.dashDir = this.facing;
      AC.Audio.swing(true);
    }

    performAction(game) {
      const act = this.action;
      const p = game.player;
      if (!act) return;

      if (act.kind === 'cleave') {
        if (p && !p.dead && (p.z || 0) <= AIR_CLEAR_HEIGHT) {
          const d = U.dist(this.x, this.y, p.x, p.y);
          const ang = U.angleTo(this.x, this.y, p.x, p.y);
          if (d < act.reach + p.radius && Math.abs(U.angleDiff(ang, this.facing)) < act.arc / 2 + 0.2) {
            p.takeDamage(act.damage, game, { parryable: true, attacker: this, angle: ang, sourceX: this.x, sourceY: this.y });
            this.didHit = true;
          }
        }
        game.cam.shake = Math.max(game.cam.shake, 8);
        game.spawnParticles(
          this.x + Math.cos(this.facing) * 70,
          this.y + Math.sin(this.facing) * 70,
          14, '#c9a45c', { speed: 180, life: 0.45, glow: true, size: 2.6 }
        );
      }

      else if (act.kind === 'slam') {
        game.shockwaves.push(new Shockwave({
          x: this.x, y: this.y, r: 56, maxR: act.maxR, speed: 560,
          damage: act.damage, color: '#c9a45c', width: 9,
        }));
        game.cam.shake = Math.max(game.cam.shake, 15);
        game.spawnParticles(this.x, this.y, 30, '#c9a45c', {
          speed: 300, life: 0.8, glow: true, size: 3, gravity: 120,
        });
      }

      else if (act.kind === 'charge') {
        this.dashDir = this.facing;
        AC.Audio.swing(true);
      }

      else if (act.kind === 'storm') {
        for (let i = 0; i < 3; i++) {
          game.shockwaves.push(new Shockwave({
            x: this.x, y: this.y, r: 30, maxR: act.maxR,
            speed: 500, damage: act.damage, color: i % 2 ? '#e05663' : '#c9a45c',
            width: 7, delay: i * 0.32,
          }));
        }
        game.cam.shake = Math.max(game.cam.shake, 16);
        game.spawnParticles(this.x, this.y, 40, '#c9a45c', {
          speed: 340, life: 1, glow: true, size: 3,
        });
      }

      else if (act.kind === 'summon') {
        const count = Math.random() < 0.4 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const a = U.rand(0, TAU);
          const r = U.rand(130, 220);
          const x = this.x + Math.cos(a) * r;
          const y = this.y + Math.sin(a) * r;
          game.spawnEnemy('hollow', x, y);
          game.spawnParticles(x, y, 16, '#a5333f', {
            speed: 130, life: 0.8, glow: true, size: 2.4,
          });
        }
        game.addText(this.x, this.y - 70, 'RISE', '#e05663', { size: 16, life: 1.1 });
        AC.Audio.cast('karn');
      }
    }

    countAdds(game) {
      let n = 0;
      for (const e of game.enemies) {
        if (e.alive && !e.isBoss && (e.kind === 'hollow' || e.kind === 'hound')) n++;
      }
      return n;
    }

    die(game) {
      if (!this.alive) return;
      this.alive = false;
      this.deadT = 0;
      this.state = 'dead';
      this.attack = null;
      AC.Audio.bossDie();
      game.spawnParticles(this.x, this.y, 70, '#c9a45c', {
        speed: 320, life: 1.8, glow: true, size: 3.4, gravity: -12,
      });
      game.spawnParticles(this.x, this.y, 40, '#a5333f', {
        speed: 180, life: 1.6, size: 3, gravity: 60,
      });
      game.cam.shake = 22;
      game.hitstop = Math.max(game.hitstop, 0.2);
      game.onEnemyKilled(this);
    }
  }

  /* ═══════════════ FIELD BOSS — the ones that walk the valley ══
     A field boss is not a throne-piece. It holds a stretch of the
     open world, wanders it, sleeps until the pilgrim comes near, and
     — unlike the King — can be met again. It has a second phase
     that it enters at half health, gaining speed and reach. */

  const FIELD_ACTIONS = {
    cleave: { windup: 0.62, active: 0.24, recovery: 0.7, reach: 128, arc: 2.0, damage: 26, kind: 'cleave' },
    slam: { windup: 0.78, active: 0.3, recovery: 0.8, maxR: 400, damage: 22, kind: 'slam' },
    charge: { windup: 0.58, active: 0.46, recovery: 0.86, reach: 104, damage: 24, kind: 'charge', dash: true, dashSpeed: 700 },
    storm: { windup: 0.86, active: 0.6, recovery: 0.95, maxR: 470, damage: 20, kind: 'storm' },
  };

  class FieldBoss extends Enemy {
    constructor(kind, x, y, denX, denY, roam) {
      super(kind, x, y);
      // NOT `isBoss`: that flag means the Hollow King, and the game
      // ends when it falls. A field boss is `fieldBoss` — big, and
      // worth a big health bar, but the road goes on after.
      this.isBoss = false;
      this.fieldBoss = true;
      this.denX = denX !== undefined ? denX : x;
      this.denY = denY !== undefined ? denY : y;
      this.roam = roam || 420;
      this.state = 'sleep';
      this.stateT = 0;
      this.phase = 1;
      this.transitioned = false;
      this.action = null;
      this.didHit = false;
      this.lastAction = null;
      this.anchorX = x;
      this.anchorY = y;
      this.wanderT = U.rand(0, 3);
      this.wanderX = x;
      this.wanderY = y;
      this.homeX = x;
      this.homeY = y;
      this.cooldown = 1.6;
    }

    /** Wake: the ground is not safe any more. */
    awaken(game) {
      this.state = 'intro';
      this.stateT = 0;
      this.awake = true;
      AC.Audio.bossRoar();
      game.cam.shake = Math.max(game.cam.shake, 12);
      game.hitstop = Math.max(game.hitstop, 0.09);
      game.spawnParticles(this.x, this.y, 34, this.def.accent, {
        speed: 230, life: 1.1, glow: true, size: 3, gravity: -16,
      });
      AC.UI.toast(this.def.name.toUpperCase(), 'It has been waiting a long time for you.', 3.4);
    }

    update(dt, game) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      if (!this.alive) {
        this.deadT += dt;
        return;
      }

      const p = game.player;
      const d = p ? U.dist(this.x, this.y, p.x, p.y) : 9999;
      const angToP = p ? U.angleTo(this.x, this.y, p.x, p.y) : this.facing;

      /* ── asleep: a slow patrol of its own ground ── */
      if (this.state === 'sleep') {
        this.stateT += dt;
        this.wanderT -= dt;
        if (this.wanderT <= 0) {
          this.wanderT = U.rand(3.5, 8);
          const a = U.rand(0, TAU);
          const r = U.rand(this.roam * 0.25, this.roam);
          this.wanderX = this.denX + Math.cos(a) * r;
          this.wanderY = this.denY + Math.sin(a) * r;
        }
        const dd = U.dist(this.x, this.y, this.wanderX, this.wanderY);
        if (dd > 12) {
          const a = U.angleTo(this.x, this.y, this.wanderX, this.wanderY);
          const step = Math.min(this.speed * 0.5 * dt, dd);
          this.x += Math.cos(a) * step;
          this.y += Math.sin(a) * step;
          this.facing = U.lerpAngle(this.facing, a, dt * 1.6);
        }
        if (p && !p.dead && d < 420) this.awaken(game);
        this.resolveWorld();
        return;
      }

      this.stateT += dt;
      this.hpVisible = Math.max(0, this.hpVisible - dt);

      /* ── phase two: it stops holding back ── */
      if (!this.transitioned && this.hp <= this.maxHp * 0.5) {
        this.transitioned = true;
        this.phase = 2;
        this.state = 'phase';
        this.stateT = 0;
        this.attack = null;
        this.action = null;
        AC.Audio.bossRoar();
        game.cam.shake = Math.max(game.cam.shake, 14);
        game.hitstop = Math.max(game.hitstop, 0.1);
        game.shockwaves.push(new Shockwave({
          x: this.x, y: this.y, r: 34, maxR: 380, speed: 560,
          damage: 16, color: this.def.accent, width: 7,
        }));
        game.spawnParticles(this.x, this.y, 40, this.def.accent, {
          speed: 280, life: 1.2, glow: true, size: 3.2,
        });
        AC.UI.toast(this.def.name.toUpperCase() + ' UNBOUND', 'It stops walking like a thing and starts walking like a hunter.', 3.4);
        return;
      }

      if (this.stun > 0) this.stun = Math.max(0, this.stun - dt);

      switch (this.state) {
        case 'intro': {
          this.facing = U.lerpAngle(this.facing, angToP, dt * 1.8);
          if (this.stateT >= 1.5) {
            this.state = 'chase';
            this.stateT = 0;
            this.cooldown = 0.7;
          }
          break;
        }

        case 'phase': {
          if (this.stateT >= 1.4) {
            this.state = 'chase';
            this.stateT = 0;
            this.cooldown = 0.5;
          }
          break;
        }

        case 'chase': {
          this.facing = U.lerpAngle(this.facing, angToP, dt * 2.2);
          const spd = this.speed * (this.phase === 2 ? 1.22 : 1);
          if (d > 130) this.moveToward(p.x, p.y, spd, dt);
          this.cooldown -= dt;
          if (this.cooldown <= 0 && p && !p.dead) this.chooseAction(d, game);
          break;
        }

        case 'windup': {
          const act = this.action;
          if (!act) { this.state = 'chase'; break; }
          const track = act.kind === 'cleave' || act.kind === 'slam' ? 1.0 : 0.22;
          this.facing = U.lerpAngle(this.facing, angToP, dt * track);
          if (this.stateT >= act.windup) {
            this.state = 'active';
            this.stateT = 0;
            this.performAction(game);
          }
          break;
        }

        case 'active': {
          const act = this.action;
          if (!act) { this.state = 'chase'; break; }
          if (act.kind === 'charge') {
            this.x += Math.cos(this.dashDir) * act.dashSpeed * dt;
            this.y += Math.sin(this.dashDir) * act.dashSpeed * dt;
            if (!this.didHit && p && !p.dead) {
              if (U.dist(this.x, this.y, p.x, p.y) < this.radius + p.radius + 16) {
                p.takeDamage(act.damage, game, {
                  angle: this.dashDir,
                  sourceX: this.x - Math.cos(this.dashDir) * 40,
                  sourceY: this.y - Math.sin(this.dashDir) * 40,
                });
                this.didHit = true;
                game.cam.shake = Math.max(game.cam.shake, 10);
              }
            }
          }
          if (this.stateT >= act.active) {
            this.state = 'recover';
            this.stateT = 0;
            this.didHit = false;
          }
          break;
        }

        case 'recover': {
          if (this.stateT >= (this.action ? this.action.recovery : 0.7)) {
            this.state = 'chase';
            this.stateT = 0;
            this.cooldown = this.phase === 2 ? U.rand(0.6, 1.0) : U.rand(1.0, 1.6);
            this.attack = null;
            this.action = null;
          }
          break;
        }

        default:
          break;
      }

      this.resolveWorld();
    }

    chooseAction(d, game) {
      const roll = Math.random();
      let type;
      if (this.phase === 2 && roll < 0.24) {
        type = 'storm';
      } else if (d > 260) {
        type = 'charge';
      } else if (d < 170 && roll < 0.66) {
        type = 'cleave';
      } else if (roll < 0.84) {
        type = 'slam';
      } else {
        type = 'cleave';
      }
      if (type === this.lastAction && type !== 'cleave' && Math.random() < 0.5) {
        type = type === 'slam' ? 'cleave' : 'slam';
      }
      this.lastAction = type;

      const act = { ...FIELD_ACTIONS[type], type };
      if (this.phase === 2) {
        act.windup *= 0.78;
        act.recovery *= 0.8;
        act.damage = Math.round(act.damage * 1.22);
      }
      this.action = act;
      this.attack = act;
      this.state = 'windup';
      this.stateT = 0;
      this.didHit = false;
      this.dashDir = this.facing;
      AC.Audio.swing(true);
    }

    performAction(game) {
      const act = this.action;
      const p = game.player;
      if (!act) return;
      const accent = this.def.accent;

      if (act.kind === 'cleave') {
        if (p && !p.dead && (p.z || 0) <= AIR_CLEAR_HEIGHT) {
          const d = U.dist(this.x, this.y, p.x, p.y);
          const ang = U.angleTo(this.x, this.y, p.x, p.y);
          if (d < act.reach + p.radius && Math.abs(U.angleDiff(ang, this.facing)) < act.arc / 2 + 0.2) {
            p.takeDamage(act.damage, game, { parryable: true, attacker: this, angle: ang, sourceX: this.x, sourceY: this.y });
            this.didHit = true;
          }
        }
        game.cam.shake = Math.max(game.cam.shake, 7);
        game.spawnParticles(
          this.x + Math.cos(this.facing) * 62,
          this.y + Math.sin(this.facing) * 62,
          12, accent, { speed: 160, life: 0.45, glow: true, size: 2.6 }
        );
      } else if (act.kind === 'slam') {
        game.shockwaves.push(new Shockwave({
          x: this.x, y: this.y, r: 48, maxR: act.maxR, speed: 520,
          damage: act.damage, color: accent, width: 8,
        }));
        game.cam.shake = Math.max(game.cam.shake, 13);
        game.spawnParticles(this.x, this.y, 26, accent, {
          speed: 260, life: 0.75, glow: true, size: 2.8, gravity: 110,
        });
      } else if (act.kind === 'charge') {
        this.dashDir = this.facing;
        AC.Audio.swing(true);
      } else if (act.kind === 'storm') {
        for (let i = 0; i < 3; i++) {
          game.shockwaves.push(new Shockwave({
            x: this.x, y: this.y, r: 26, maxR: act.maxR,
            speed: 460, damage: act.damage, color: i % 2 ? accent : '#e05663',
            width: 6, delay: i * 0.28,
          }));
        }
        game.cam.shake = Math.max(game.cam.shake, 14);
        game.spawnParticles(this.x, this.y, 34, accent, {
          speed: 300, life: 0.95, glow: true, size: 2.8,
        });
      }
    }

    die(game) {
      if (!this.alive) return;
      this.alive = false;
      this.deadT = 0;
      this.state = 'dead';
      this.attack = null;
      this.action = null;
      AC.Audio.bossDie();
      game.spawnParticles(this.x, this.y, 56, this.def.accent, {
        speed: 280, life: 1.6, glow: true, size: 3.2, gravity: -10,
      });
      game.spawnParticles(this.x, this.y, 30, '#2a2531', {
        speed: 160, life: 1.5, size: 3, gravity: 50,
      });
      game.cam.shake = 18;
      game.hitstop = Math.max(game.hitstop, 0.16);
      game.onEnemyKilled(this);
    }
  }

  AC.Particle = Particle;
  AC.FloatText = FloatText;
  AC.Projectile = Projectile;
  AC.Shockwave = Shockwave;
  AC.Player = Player;
  AC.Enemy = Enemy;
  AC.Boss = Boss;
  AC.FieldBoss = FieldBoss;
})(window.AC);
