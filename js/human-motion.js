/* Anatomical geometry + contact-based locomotion. Blender meshes stay in
   classic scripts so file:// play needs no loader or network request. */
(function (AC) {
  'use strict';
  const U = AC.U;
  const cache = new Map();
  const Motion = {
    geometry(name, fallback) {
      const data = AC.CharacterMeshes && AC.CharacterMeshes[name];
      if (!data || !window.THREE) return fallback;
      if (cache.has(name)) { if (fallback) fallback.dispose(); return cache.get(name); }
      const T = window.THREE, g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(data.positions, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(data.normals, 3));
      g.setIndex(data.indices);
      const uv = [], heights = data.positions.filter((_, i) => i % 3 === 1);
      const min = Math.min(...heights), max = Math.max(...heights);
      for (let i = 0; i < data.positions.length; i += 3) {
        uv.push(.5 + Math.atan2(data.positions[i], data.positions[i + 2]) / U.TAU, (data.positions[i + 1] - min) / Math.max(.1, max - min));
      }
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.computeBoundingSphere(); g.userData.characterShared = true; cache.set(name, g);
      if (fallback) fallback.dispose();
      return g;
    },
    prepare(model, e, dt, dx, dz) {
      const T = window.THREE;
      const distance = Math.hypot(dx, dz);
      const teleported = !model.motion || distance > 45;
      if (teleported) {
        model.motion = { speed: 0, phase: 0, heading: e.facing || 0, settle: 0, feet: [], falls: 0, bodyYaw: model.root.rotation.y, lean: 0, capeClock: 0 };
      }
      const m = model.motion;
      const physical = teleported ? 0 : Math.min(180, distance / Math.max(dt, .001));
      m.speed = U.damp(m.speed, physical, 12, dt);
      const yawTravel = Math.abs(U.angleDiff(model.root.rotation.y, m.bodyYaw));
      m.bodyYaw = model.root.rotation.y;
      const turning = yawTravel > .002 && physical < 7 && !e.attack;
      if (physical > 1) { m.heading = Math.atan2(dz, dx); m.settle = .35; m.settling = true; }
      else if (turning) { m.heading = e.facing || 0; m.settle = .35; m.settling = true; }
      else {
        m.settle = Math.max(0, m.settle - dt);
        if (m.settle <= 0 && m.phase < .64 && (m.phase + .5) % 1 < .64) m.settling = false;
      }
      const air = (e.z || 0) > .1 || e.grounded === false;
      const suspended = air || e.dead || e.alive === false || e.dodgeTimer > 0 || e.dashTimer > 0;
      const walk = 1 - U.smooth(U.clamp((m.speed - 32) / 25, 0, 1));
      const sprint = U.smooth(U.clamp((m.speed - 75) / 40, 0, 1));
      const lateral = Math.abs(Math.sin(m.heading - (e.facing || 0)));
      const stride = U.lerp(U.lerp(32, 42, 1 - walk), 54, sprint) * (1 - .25 * lateral);
      const stance = U.lerp(U.lerp(.64, .44, 1 - walk), .36, sprint);
      const active = !suspended && (physical > 1 || turning || m.settle > 0 || m.settling);
      if (active && !m.active && physical > 1) m.phase = .82;
      if (active) {
        const step = physical > 1 ? distance / stride : turning ? yawTravel * model.hipSpread * 2 / stride : dt * .8;
        m.phase = (m.phase + step) % 1;
      }
      model.walkPhase = m.phase * U.TAU;
      const amp = U.clamp(m.speed / 66, 0, 1);
      const bob = (1 - Math.cos(m.phase * U.TAU * 2)) * .5;
      const hipY = model.hipHeight - 1.95 * Math.min(1, m.speed / 18) - sprint * .1 - bob * .65 * amp;
      const targetLean = .03 * amp + sprint * .09 + U.clamp((e.motion && e.motion.accelForward || 0) * .00025, -.06, .08);
      m.lean = U.damp(m.lean, targetLean, 8, dt);
      Object.assign(m, { active, air, suspended, walk, sprint, stride, stance, amp, hipY, physical, turning });
      return m;
    },
    feet(model, e, dt) {
      const T = window.THREE, m = model.motion;
      if (!m || !model.ankleL || !model.ankleR) return;
      if (e.dead || e.alive === false || e.dodgeTimer > 0 || e.dashTimer > 0) {
        m.feet.length = 0;
        if (e.dodgeTimer > 0) {
          for (const s of ['L','R']) { model['legPitch'+s].rotation.x = -1.05; model['knee'+s].rotation.x = 1.8; model['ankle'+s].rotation.x = -.4; }
          model.armR.rotation.x = -1.0; model.elbowR.rotation.x = -1.3;
          model.armL.rotation.x = -1.0; model.elbowL.rotation.x = -1.3;
        } else if (e.dashTimer > 0) {
          model.legPitchL.rotation.x = -.6; model.kneeL.rotation.x = .65;
          model.legPitchR.rotation.x = .45; model.kneeR.rotation.x = .8;
        }
        return;
      }
      if (m.air) {
        m.feet.length = 0;
        for (const side of ['L', 'R']) {
          model['legPitch' + side].rotation.set(-.35, 0, side === 'L' ? -.04 : .04, 'ZXY');
          model['knee' + side].rotation.x = .85 + Math.min(.45, (e.z || 0) * .012);
          model['ankle' + side].rotation.x = -.35;
        }
        return;
      }
      const angle = m.heading, fx = Math.cos(angle), fz = Math.sin(angle);
      // The renderer maps local +Z to the heading; local +X is the
      // clockwise tangent (sin heading, -cos heading), not its inverse.
      const rx = Math.cos(model.root.rotation.y), rz = -Math.sin(model.root.rotation.y);
      const spread = model.hipSpread * model.root.scale.x;
      const half = m.stride * m.stance * .5;
      const neutral = (side, ahead) => {
        const v = new T.Vector3(e.x + rx * side * spread + fx * ahead, 0, e.y + rz * side * spread + fz * ahead);
        v.y = AC.World.terrainHeight(v.x, v.z);
        return v;
      };
      model.root.updateMatrixWorld(true);
      for (let index = 0; index < 2; index++) {
        const side = index ? 1 : -1, suffix = index ? 'R' : 'L';
        const phase = (m.phase + index * .5) % 1;
        const stance = phase < m.stance || !m.active;
        let foot = m.feet[index];
        if (!foot) {
          const offset = m.active && stance ? half - phase * m.stride : 0;
          const pos = neutral(side, offset);
          foot = { pos, anchor: pos.clone(), start: pos.clone(), landing: pos.clone(), stance, phase, yaw: Math.PI / 2 - (e.facing || angle), lift: 0 };
          m.feet[index] = foot;
        }
        const wrapped = phase < foot.phase && m.active;
        // A sudden turn or speed change can put an old plant outside
        // the leg's reach. Take a short recovery step instead of skating
        // the sole along the ground or stretching the shin.
        const hipJoint = model['leg' + suffix];
        const canReach = pos => {
          const ankleGoal = pos.clone().add(new T.Vector3(0, 1.4 * model.root.scale.y, 0));
          const local = hipJoint.worldToLocal(ankleGoal);
          return local.length() <= 19.94;
        };
        if (!foot.recovery && foot.stance && m.active && !canReach(foot.pos)) {
          foot.recovery = { start: foot.pos.clone(), t: 0 };
        }
        if (foot.recovery) {
          const r = foot.recovery;
          r.t = Math.min(1, r.t + dt / .18);
          const goal = neutral(side, m.physical > 4 ? half * .65 : 0);
          foot.pos.copy(r.start).lerp(goal, U.smooth(r.t));
          foot.lift = Math.sin(r.t * Math.PI) * 2.1;
          foot.pos.y = AC.World.terrainHeight(foot.pos.x, foot.pos.z) + foot.lift;
          foot.stance = false; foot.phase = phase;
          if (r.t >= 1) { foot.anchor.copy(goal); foot.recovery = null; foot.stance = true; }
          this.solveLeg(model, suffix, foot);
          continue;
        }
        if (stance) {
          if (!foot.stance || wrapped) {
            const landing = m.physical > 4 ? neutral(side, half) : neutral(side, 0);
            foot.anchor.copy(!foot.stance && m.physical > 4 ? foot.landing : landing);
            foot.yaw = Math.PI / 2 - (AC.Game.lockTarget ? e.facing : m.physical > 4 ? angle : e.facing || angle) + side * .035;
            if (m.physical > 8) {
              m.falls++;
              if (model.isPlayer && AC.Audio.footstep) AC.Audio.footstep(m.sprint > .5, AC.World.regionAt(e.x, e.y));
            }
          }
          foot.pos.copy(foot.anchor); foot.lift = 0;
        } else {
          const q = U.clamp((phase - m.stance) / (1 - m.stance), 0, 1);
          if (foot.stance) { foot.start.copy(foot.pos); foot.landing.copy(neutral(side, m.physical > 4 ? half + m.stride * (1 - m.stance) : 0)); }
          // Replan the early swing when turning, then commit to touchdown.
          if (q < .9) {
            const prediction = m.physical > 4 ? half + m.stride * (1 - m.stance) * (1 - q) : 0;
            foot.landing.lerp(neutral(side, prediction), 1 - Math.exp(-18 * dt));
          }
          const eased = q * q * (3 - 2 * q);
          foot.pos.copy(foot.start).lerp(foot.landing, eased);
          foot.lift = Math.sin(q * Math.PI) * U.lerp(1.7, 4.6, 1 - m.walk) * (1 + m.sprint * .3);
          foot.pos.y = AC.World.terrainHeight(foot.pos.x, foot.pos.z) + foot.lift;
          foot.yaw = U.lerpAngle(foot.yaw, Math.PI / 2 - (AC.Game.lockTarget ? e.facing : m.physical > 4 ? angle : e.facing || angle), 1 - Math.exp(-10 * dt));
        }
        // An idle pivot is a footstep, not a twist of glued-down ankles.
        // Break an overextended old contact rather than hyperextending a knee.
        const horizontal = Math.hypot(foot.pos.x - e.x, foot.pos.z - e.y);
        if (horizontal > 16 * model.root.scale.x && foot.stance && !stance) foot.start.copy(foot.pos);
        foot.stance = stance; foot.phase = phase;
        // Touchdown must also be reachable after an acceleration or a
        // change in heading. Defer an impossible plant into an air step.
        if (foot.stance && m.active && !canReach(foot.pos)) {
          foot.recovery = { start: foot.pos.clone(), t: 0 };
          foot.stance = false;
        }
        this.solveLeg(model, suffix, foot);
      }
      model.root.updateMatrixWorld(true);
    },
    solveLeg(model, suffix, foot) {
      const T = window.THREE;
      const hip = model['leg' + suffix], pitch = model['legPitch' + suffix], knee = model['knee' + suffix], ankle = model['ankle' + suffix];
      hip.rotation.set(0, -model.pelvis.rotation.y, 0);
      pitch.rotation.set(0, 0, 0, 'ZXY'); knee.rotation.x = 0;
      hip.updateWorldMatrix(true, false);
      const yaw = foot.yaw;
      const forward = { x: Math.sin(yaw), z: Math.cos(yaw) };
      const ground = (x,z) => AC.World.terrainHeight(x,z);
      const slope = foot.stance ? -Math.atan2(ground(foot.pos.x + forward.x * 2, foot.pos.z + forward.z * 2) - ground(foot.pos.x - forward.x * 2, foot.pos.z - forward.z * 2), 4) : -.15 * Math.sin(foot.phase * U.TAU);
      const worldFoot = new T.Quaternion().setFromEuler(new T.Euler(U.clamp(slope, -.32, .32), yaw, 0, 'YXZ'));
      const soleOffset = new T.Vector3(0, 1.4 * model.root.scale.y, 0).applyQuaternion(worldFoot);
      const target = hip.worldToLocal(foot.pos.clone().add(soleOffset));
      const down = Math.max(.3, -target.y), lateral = target.x;
      const flatDown = Math.hypot(down, lateral);
      const A = 10.4, B = 9.6;
      const r = U.clamp(Math.hypot(flatDown, target.z), .5, A + B - .035);
      const alpha = Math.acos(U.clamp((A*A+r*r-B*B)/(2*A*r), -1, 1));
      const beta = Math.acos(U.clamp((A*A+B*B-r*r)/(2*A*B), -1, 1));
      pitch.rotation.set(-(Math.atan2(target.z, flatDown) + alpha), 0, Math.atan2(lateral, down), 'ZXY');
      knee.rotation.x = Math.PI - beta;
      knee.updateWorldMatrix(true, false);
      const parentQ = knee.getWorldQuaternion(new T.Quaternion()).invert();
      ankle.quaternion.copy(parentQ.multiply(worldFoot));
      foot.reachError = Math.max(0, Math.hypot(flatDown, target.z) - (A + B - .035));
    },
    finish(model, e, dt) {
      const m = model.motion;
      if (!m) return;
      // Breathing and gaze belong above the pelvis, not in the foot chain.
      model.spine.scale.y = 1 + Math.sin((AC.Game.time || 0) * 1.8 + model.phase) * .004 * (1 - m.amp);
      const aim = AC.Game.mouseWorld;
      if (model.isPlayer && aim && !e.attack) {
        const gaze = U.angleDiff(U.angleTo(e.x,e.y,aim.x,aim.y), e.facing);
        model.head.rotation.y += U.clamp(-gaze, -.42, .42) * (1 - m.sprint * .65);
      }
      if (!e.attack) {
        model.armR.rotation.z = U.damp(model.armR.rotation.z, -.06, 9, dt);
      }
      if (model.isPlayer && e.parryTimer > 0) {
        model.armL.rotation.x = -1.05; model.armL.rotation.z = -.26;
        model.elbowL.rotation.x = -1.1;
      }
      if (model.cape) {
        const desired = .055 + m.amp * .1 + m.sprint * .2;
        m.capeFlare = U.damp(m.capeFlare || .055, desired, 5, dt);
        model.cape.rotation.x = m.capeFlare;
        model.cape.position.y = 25.6 - 16;
        model.cape.position.z = -4.2 - m.amp * .6;
        const cloth = model.cape.getObjectByName('pilgrim-cloak');
        if (cloth && !(AC.Options && AC.Options.values.reducedMotion)) {
          if (!m.clothRest) m.clothRest = new Float32Array(cloth.geometry.attributes.position.array);
          const a = cloth.geometry.attributes.position.array, rest = m.clothRest;
          const t = AC.Game.time || 0;
          for (let i = 0; i < a.length; i += 3) {
            const weight = U.clamp(-rest[i + 1] / 19, 0, 1);
            a[i + 2] = rest[i + 2] + Math.sin(t * 3.2 + rest[i] * .7 + weight * 5) * weight * (.22 + m.amp * .52);
          }
          cloth.geometry.attributes.position.needsUpdate = true;
          m.capeClock += dt;
          if (m.capeClock > .12) { cloth.geometry.computeVertexNormals(); m.capeClock = 0; }
        }
      }
      this.feet(model, e, dt);
    },
  };
  AC.HumanMotion = Motion;
})(window.AC);
