/* The Unbroken Dawn — story, exploration, journal and equipment.
   No renderer dependencies: the same pilgrimage works in both realms. */
(function (AC) {
  'use strict';
  const U = AC.U;
  const $ = id => document.getElementById(id);
  const CHAPTERS = [
    { title: 'I · A Debt to the Living', text: 'For three hundred years the crown has kept the sun returning. Now every dawn costs a memory. You came to the valley carrying a letter in your own handwriting. It says: do not become the next king.', objective: 'Speak to Sister Malva in Hearthglen Village.', target: () => AC.World.npcs.find(n => n.id === 'alchemist') },
    { title: 'II · The Gate of Borrowed Light', text: 'Malva remembers your face from a pilgrimage you cannot remember. The king did not steal the dawn. He bound himself to it, and the binding is starving the valley. Find the guide beyond the Ashen Gate.', objective: 'Enter the Ashen Gate and speak to the hooded guide.', target: g => g.ringEntered ? AC.World.guide : AC.World.portal },
    { title: 'III · Three Names Erased', text: 'The Sentinels were once the king’s companions. Each surrendered a name to keep the crown burning. Their fragments are not keys to a throne. They are the last words of people who wanted to go home.', objective: 'Defeat the three Ashen Sentinels.', target: g => AC.World.camps.find(c => !g.slainSentinels.has(c.id)) },
    { title: 'IV · The Man Beneath the Crown', text: 'The three names return: Edda, Orin, Sere. The Godflame opens. Beneath the crown there is no god, only a tired person who has forgotten why the morning mattered.', objective: 'Touch the Godflame, then defeat the Hollow King.', target: g => g.boss && g.boss.alive ? g.boss : AC.World.godflame },
    { title: 'V · An Unwritten Morning', text: 'The crown falls silent. For the first time in centuries the dawn belongs to nobody. What comes next is yours to choose.', objective: 'Choose the fate of the crown.', target: () => AC.World.godflame },
  ];
  const MEMORIES = [
    { id: 'letter', title: 'A Letter to Yourself', region: null, x: 95, y: 2040, text: 'If you are reading this, the road has taken my name again. Malva will know you. Tell her I kept the promise. Tell her I was frightened, and went anyway.' },
    { id: 'vigil', title: 'The Fourth Chair', region: null, x: 115, y: -600, text: 'Four chairs stood by the fire. Edda left first. Orin never said goodbye. Sere took the long watch. The fourth chair belongs to the king. Nobody has moved it.' },
    { id: 'reeds', title: 'The Reed-Singer', region: 'cinderfen', text: 'Before it became the Mire Warden, it sang to children lost in the reeds. The crown took the words. It still follows the sound of footsteps, hoping somebody will teach it the song.' },
    { id: 'bones', title: 'A Census of the Missing', region: 'bonefields', text: 'The Bone Reader counts the valley’s dead. Every dawn it finds one more name scraped from its book. It has forgotten the word for grief. Its hands have not.' },
    { id: 'prayer', title: 'The Last Prayer', region: 'emberpeak', text: 'The Cinder Saint asked for a light that would never die. The king answered. There is a difference between an answered prayer and mercy.' },
    { id: 'silence', title: 'What the Silence Kept', region: 'far_silence', text: 'Beyond the reach of the crown, the stars are still themselves. The Hollow Silence guards no treasure. It guards the one place in the valley where forgetting is not compulsory.' },
  ];
  const NPC_LINES = {
    alchemist: ['You came back. Last time you asked me to remember your name. I could not. I can still remember your kindness. Go through the gate; the guide knows what the crown is doing.', 'The king is not the only person keeping the valley alive. Find the old memories. A world is more than its sunrise.'],
    pilgrim: ['Three pilgrimages. Three names. I kept the knees and lost the rest. Take my runes. If you find a page with my name on it, leave it somewhere the sun can see.', 'Edda, Orin, Sere. The Sentinels were people before they were locks. Remember that when you strike.'],
    smith: ['I forged the king’s crown when I still had a name. I cannot unmake it with a hammer. Take the flintlock; keep your own blade too. You will need more than one answer.', 'You have my thunder and your own steel. Change your armament in the journal. No road asks the same question twice.'],
    hermit: ['I was the fourth companion. I ran. This fragment is what remains of the promise I broke. Do what I could not: hear the king before you end him.', 'There are six memories scattered along the roads. Gather them and you will know what a crown cannot tell you.'],
  };
  const Chronicle = {
    game: null, state: null, tab: 'story', hudTimer: 0,
    reset() {
      this.state = { guideMet: false, memories: [], fieldKills: [], rewards: [], ending: null };
      this.hudTimer = 0;
    },
    init(game) {
      this.game = game;
      this.reset();
      this.memories = MEMORIES.map(m => {
        const stone = m.region && AC.World.waystones.find(w => w.regionId === m.region);
        const pos = AC.World.resolveCircle(stone ? stone.x + 60 : m.x, stone ? stone.y + 30 : m.y, 18);
        return Object.assign({}, m, pos);
      });
      $('btn-journal-close').addEventListener('click', () => this.close());
      document.querySelectorAll('[data-journal-tab]').forEach(b => b.addEventListener('click', () => {
        this.tab = b.dataset.journalTab; this.render();
      }));
      $('journal-content').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.equip) this.equip(b.dataset.equip);
        if (b.dataset.travel) this.travel(b.dataset.travel);
      });
      $('btn-ending-dawn').addEventListener('click', () => this.end('dawn'));
      $('btn-ending-keeper').addEventListener('click', () => this.end('keeper'));
      $('btn-explore').addEventListener('click', () => this.explore());
    },
    chapter(g = this.game) {
      if (g.bossDefeated) return 4;
      if (g.sentinelsDown >= 3) return 3;
      if (g.ringEntered && this.state.guideMet) return 2;
      if (g.npcGifts.has('alchemist')) return 1;
      return 0;
    },
    objective(g = this.game) {
      const c = CHAPTERS[this.chapter(g)];
      if (this.state.ending) return 'Explore the valley. The road is yours.';
      return c.objective + (this.chapter(g) === 2 ? ` (${g.sentinelsDown} / 3)` : '');
    },
    target(g = this.game) { return this.state.ending ? null : CHAPTERS[this.chapter(g)].target(g); },
    nearby(g = this.game) {
      if (!g.player || g.player.dead) return null;
      return this.memories.find(m => !this.state.memories.includes(m.id) && U.dist(m.x, m.y, g.player.x, g.player.y) < 78);
    },
    readNearby(g = this.game) {
      const m = this.nearby(g);
      if (!m) return false;
      this.state.memories.push(m.id);
      AC.UI.dialogue(m.title, m.text, '#ecd39a');
      g.player.runes += 80;
      g.player.gainXp(100);
      g.spawnParticles(m.x, m.y, 20, '#ecd39a', { speed: 100, size: 2, glow: true, life: 0.9 });
      AC.Audio.pickup();
      this.checkRewards();
      AC.Save.write(g);
      return true;
    },
    npcLine(npc) {
      const lines = NPC_LINES[npc.id];
      return lines ? lines[this.game.npcGifts.has(npc.id) ? 1 : 0] : npc.greet;
    },
    guide(g = this.game) {
      this.state.guideMet = true;
      AC.UI.dialogue('The Last Witness', 'I kept the names that the crown erased. Edda. Orin. Sere. Break their vigils, gather the fragments, and touch the Godflame. The king will fight you because the crown has forgotten how to let go. L locks a target; B parries a frontal melee strike. N opens your journal.', '#c9a45c');
      AC.Save.write(g);
    },
    killed(e) {
      if (e.fieldBoss && !this.state.fieldKills.includes(e.spotId || e.kind)) {
        this.state.fieldKills.push(e.spotId || e.kind);
      }
      this.checkRewards();
    },
    checkRewards() {
      const g = this.game, s = this.state;
      if (!g || !g.player) return;
      const quests = [
        ['memories', s.memories.length >= 6, 1200, 'THE VALLEY REMEMBERS'],
        ['wardens', s.fieldKills.length >= 4, 1600, 'THE LONG WATCH ENDS'],
        ['roads', AC.World.waystones.every(w => g.merchantGifts.has(w.id)), 900, 'EVERY ROAD HAS A NAME'],
      ];
      for (const [id, done, runes, title] of quests) {
        if (!done || s.rewards.includes(id)) continue;
        s.rewards.push(id); g.player.runes += runes; g.player.gainXp(runes);
        AC.UI.toast(title, `A vow fulfilled. +${runes} runes and experience.`, 5);
        AC.Audio.levelup();
      }
    },
    update(dt, g) {
      this.hudTimer -= dt;
      if (!g.player || this.hudTimer > 0) return;
      this.hudTimer = 0.15;
      const c = CHAPTERS[this.chapter(g)];
      $('quest-chapter').textContent = this.state.ending ? 'THE ROAD GOES ON' : c.title;
      $('quest-objective').textContent = this.objective(g);
      const t = this.target(g), p = g.player;
      if (t) {
        const distance = Math.round(U.dist(p.x, p.y, t.x, t.y) / 20);
        const angle = U.angleTo(p.x, p.y, t.x, t.y) - AC.Views.aimAngle();
        $('quest-bearing').textContent = `${distance} m · N journal`;
        $('quest-arrow').style.transform = `rotate(${angle * 180 / Math.PI}deg)`;
      } else $('quest-bearing').textContent = 'N journal · Explore freely';
      const target = g.lockTarget;
      $('target-status').classList.toggle('hidden', !target);
      if (target) $('target-status').textContent = `◎ ${target.def.name} · ${Math.max(0, Math.ceil(target.hp))} HP · E switch`;
      if (g.state === 'playing' && this.nearby(g)) {
        $('hint').textContent = 'F · Read the memory';
        $('hint').classList.remove('hidden');
      }
    },
    open(tab = 'story') {
      const g = this.game;
      if (!['playing', 'paused', 'monolith'].includes(g.state) || !g.player) return;
      this.returnState = g.state; this.tab = tab; g.state = 'journal'; AC.Input.clear();
      AC.UI.closeScreens();
      $('overlay').classList.add('solid', 'active');
      $('screen-journal').classList.add('active'); this.render();
    },
    close() {
      const g = this.game;
      if (g.state !== 'journal') return;
      AC.UI.closeScreens(); g.state = 'playing'; AC.Input.clear();
      if (this.returnState === 'paused') g.pause();
      else if (this.returnState === 'monolith') g.openMonolith();
    },
    render() {
      const g = this.game, p = g.player, s = this.state;
      document.querySelectorAll('[data-journal-tab]').forEach(b => {
        b.classList.toggle('selected', b.dataset.journalTab === this.tab);
        b.setAttribute('aria-pressed', String(b.dataset.journalTab === this.tab));
      });
      let html = '';
      if (this.tab === 'story') {
        const current = this.chapter(g);
        html = CHAPTERS.map((c, i) => `<article class="journal-card ${i === current ? 'current' : ''}"><p class="eyebrow">${i < current ? 'REMEMBERED' : i === current ? 'CURRENT CHAPTER' : 'UNWRITTEN'}</p><h3>${i <= current ? c.title : 'A page not yet written'}</h3><p>${i <= current ? c.text : 'The road has not brought you here yet.'}</p>${i === current ? `<strong>${this.objective(g)}</strong>` : ''}</article>`).join('');
        html += `<article class="journal-card"><h3>Vows beyond the Ring</h3><p>Gather the six memories (${s.memories.length}/6) · 1,200 runes</p><p>Defeat the four roaming wardens (${s.fieldKills.length}/4) · 1,600 runes</p><p>Light every waystone (${AC.World.waystones.filter(w => g.merchantGifts.has(w.id)).length}/${AC.World.waystones.length}) · 900 runes</p><p>Rewards are granted once. Wardens return, but fulfilled vows remain.</p></article>`;
      } else if (this.tab === 'memories') {
        html = this.memories.map(m => `<article class="journal-card"><p class="eyebrow">${m.region ? AC.DATA.REGIONS_BY_ID[m.region].name : 'THE PILGRIM ROAD & RING'}</p><h3>${s.memories.includes(m.id) ? m.title : 'An unread memory'}</h3><p>${s.memories.includes(m.id) ? m.text : 'Look for a hovering gold crystal near the waystone, or along the village road and northern Ring.'}</p></article>`).join('');
      } else if (this.tab === 'equipment') {
        html = `<article class="journal-card"><h3>Your armaments</h3><p>Main hand: ${p.weapon.name} · Off-hand: ${p.secondary.name}</p><p>Change the main armament here. X trades the two hands during play. Gifted weapons never replace your collection.</p></article>`;
        html += (p.weapons || []).map(id => {
          const w = AC.DATA.WEAPONS.find(w => w.id === id);
          return w ? `<article class="journal-card gear-choice"><div><h3>${w.name}</h3><p>${w.blurb}</p><small>Light ${w.light.damage} · Heavy ${w.heavy.damage}</small></div><button class="btn" data-equip="${id}" ${p.weapon.id === id || p.secondary.id === id ? 'disabled' : ''}>${p.weapon.id === id ? 'Equipped' : p.secondary.id === id ? 'Off-hand' : 'Equip'}</button></article>` : '';
        }).join('');
      } else {
        html = '<article class="journal-card"><h3>The roads remember</h3><p>Travel to a lit waystone or the Ashen Monolith. Travel and resting are unavailable while an enemy is engaged nearby. Undiscovered destinations must be reached on foot.</p></article>';
        const stops = this.destinations();
        html += stops.map(w => `<article class="journal-card gear-choice"><div><h3>${w.name}</h3><p>${w.regionName || 'The Ashen Ring'}</p></div><button class="btn" data-travel="${w.id}">Travel</button></article>`).join('');
      }
      $('journal-content').innerHTML = html;
    },
    equip(id) {
      const g = this.game, p = g.player;
      if (!p || !p.weapons.includes(id) || p.secondary.id === id) return false;
      const w = AC.DATA.WEAPONS.find(w => w.id === id);
      if (!w) return false;
      p.weapon = w; p.attack = null; p.offAttack = null; p.buffered = null; p.offBuffered = null;
      p.recalcDerived(false); AC.Audio.click(); this.render(); AC.Save.write(g); return true;
    },
    destinations() {
      const g = this.game;
      return (g.ringEntered ? [Object.assign({ id: 'monolith', name: 'The Ashen Monolith' }, AC.World.monolith)] : [])
        .concat(AC.World.waystones.filter(w => g.merchantGifts.has(w.id)));
    },
    unsafe() {
      const g = this.game, p = g.player;
      return !p || p.dead || !!p.attack || !!p.offAttack || g.enemies.some(e => e.alive && U.dist(e.x, e.y, p.x, p.y) < 300 && (e.awake || ['chase', 'windup', 'active'].includes(e.state)));
    },
    travel(id) {
      const g = this.game, w = this.destinations().find(w => w.id === id);
      if (!w || this.unsafe()) { AC.UI.toast('THE ROAD IS NOT QUIET', 'Finish the nearby fight before travelling.', 3); return false; }
      const pos = AC.World.resolveCircle(w.x + 55, w.y + 55, g.player.radius);
      this.close(); g.state = 'playing'; AC.UI.closeScreens();
      g.player.x = pos.x; g.player.y = pos.y; g.player.vx = 0; g.player.vy = 0;
      g.player.attack = null; g.player.offAttack = null; g.player.knockX = 0; g.player.knockY = 0;
      g.player.lungeX = 0; g.player.lungeY = 0; g.player.dodgeTimer = 0; g.player.dashTimer = 0;
      g.player.z = 0; g.player.vz = 0; g.player.grounded = true; g.lockTarget = null;
      g.checkpoint = { x: pos.x, y: pos.y, name: w.name };
      g.rest(); g.cam.x = pos.x; g.cam.y = pos.y;
      AC.Views.reset(); if (AC.Render.resetCamera) AC.Render.resetCamera();
      AC.UI.zoneTitle(w.regionName || 'THE ASHEN RING'); AC.UI.flash('gold'); AC.Save.write(g);
      return true;
    },
    end(choice) {
      const g = this.game;
      if (!['dawn', 'keeper'].includes(choice)) return;
      if (!g.bossDefeated || this.state.ending) return;
      this.state.ending = choice;
      if (choice === 'dawn') {
        $('ending-title').textContent = 'THE UNBROKEN DAWN';
        $('ending-text').textContent = 'You break the crown. The sun does not rise at once. In the dark, Malva lights a lamp. The Ashwright lights another. By morning, the valley is a constellation of small, stubborn lights. Then the sun returns — owing nothing to a throne.';
      } else {
        $('ending-title').textContent = 'THE LAST KEEPER';
        $('ending-text').textContent = 'You take the crown, but not the throne. Each morning you speak the names you found along the road. The dawn returns without taking them. It is a promise, not a victory. For now, you remember how to keep it.';
      }
      $('ending-choices').classList.add('hidden'); $('btn-explore').classList.remove('hidden');
      AC.Save.write(g);
    },
    victory() {
      $('ending-choices').classList.toggle('hidden', !!this.state.ending);
      $('btn-explore').classList.toggle('hidden', !this.state.ending);
      $('ending-title').textContent = 'A CROWN WITHOUT A KING';
      $('ending-text').textContent = `The king whispers: “I only wanted one more morning.” ${this.state.memories.length >= 6 ? 'You carry the six memories. Whatever you choose, the valley’s names will not be lost again.' : 'There are names you have not found. The valley’s memories still wait beyond the Ring.'}`;
    },
    explore() {
      const g = this.game;
      if (!g.bossDefeated) return;
      g.state = 'playing'; g.player.dead = false; g.player.alive = true;
      g.rest(); AC.UI.beginRun(g, true); AC.Input.clear(); AC.Save.write(g);
      AC.UI.toast('THE ROAD GOES ON', 'The wardens, memories and distant waystones still await you.', 5);
    },
    // Called by both renderers. In 2D, points are drawn inside the world transform.
    draw2d(ctx, time) {
      for (const m of this.memories || []) {
        if (this.state.memories.includes(m.id)) continue;
        const bob = Math.sin(time * 2 + m.x) * 4;
        ctx.save(); ctx.translate(m.x, m.y - 12 + bob); ctx.rotate(Math.PI / 4);
        ctx.shadowBlur = 18; ctx.shadowColor = '#ecd39a'; ctx.fillStyle = '#ecd39a'; ctx.fillRect(-5, -5, 10, 10); ctx.restore();
      }
    },
    CHAPTERS, MEMORIES,
  };
  AC.Chronicle = Chronicle;
})(window.AC);
