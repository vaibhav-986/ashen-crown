/* ══════════════════════════════════════════════════════════════
   data.js — all game content: bloodlines, armaments,
             god runes, and enemy archetypes
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  /* ─────────────────────────── RACES ─────────────────────────── */

  /* ────────────────────────── RACES ────────────────────────────
     Each race carries a `look` block: what the 3D realm draws. A race
     that only differs in a stat card is not a race you can SEE, and
     the pilgrim spends the whole game looking at their own body.

     So every race gets its own skin, its own build — how wide the
     shoulders are, how thick the limbs, how long the neck — and its
     own face. Two races should be tellable apart from the back of
     the head at fifty paces. */
  const RACES = [
    {
      id: 'human',
      name: 'Human',
      title: 'The Ashen Pilgrim',
      accent: '#c9a45c',
      blurb: 'The last mortal kingdom is ash, yet its wanderers still carry the old vows.',
      passive: 'Sovereign Will',
      passiveDesc: '+10% runes gathered · +5% weapon damage',
      look: {
        skin: '#8a7259', hair: '#3a2b22', eye: '#d8c48a',
        build: 1, limb: 1, neck: 1, headScale: 1,
        cloak: '#2d2439',
      },
      mods: {
        hp: 1, stamina: 1, fp: 1, speed: 1, damage: 1.05, defense: 0.04,
        crit: 0, staminaRegen: 1, fpRegen: 1, runeGain: 1.1,
        dodgeCost: 1, iframes: 1, hpRegen: 0, turn: 1,
      },
    },
    {
      id: 'elf',
      name: 'Elf',
      title: 'Sylvan Kin',
      accent: '#8fbe8a',
      blurb: 'They remember a forest that stood before the God Runes fell burning from the sky.',
      passive: 'Green Memory',
      passiveDesc: '+35% stamina recovery · +10% speed · +8% critical',
      look: {
        skin: '#c8bda4', hair: '#8fa86a', eye: '#a8e0b0',
        build: 0.9, limb: 0.86, neck: 1.12, headScale: 0.96,
        /* The long pointed ears are the whole point of an elf. */
        ears: 'pointed',
        cloak: '#25332d',
      },
      mods: {
        hp: 0.88, stamina: 1.1, fp: 1.15, speed: 1.1, damage: 1, defense: 0,
        crit: 0.08, staminaRegen: 1.35, fpRegen: 1.1, runeGain: 1,
        dodgeCost: 0.92, iframes: 1, hpRegen: 0, turn: 1.18,
      },
    },
    {
      id: 'dwarf',
      name: 'Dwarf',
      title: 'Stoneborn',
      accent: '#c98a5a',
      blurb: 'Their halls are buried, but the stone still answers when they strike it.',
      passive: 'Mountain Blood',
      passiveDesc: '+25% health · +15% damage reduction · -8% speed',
      look: {
        skin: '#a5764f', hair: '#6b4a2c', eye: '#f0b060',
        build: 1.28, limb: 1.32, neck: 0.72, headScale: 1.1,
        /* A dwarf is a barrel with a beard. */
        beard: true, broad: true,
        cloak: '#3b2c2a',
      },
      mods: {
        hp: 1.25, stamina: 1.15, fp: 0.9, speed: 0.92, damage: 1.05, defense: 0.15,
        crit: 0, staminaRegen: 0.95, fpRegen: 0.9, runeGain: 1,
        dodgeCost: 1.12, iframes: 0.9, hpRegen: 0, turn: 0.78,
      },
    },
    {
      id: 'orc',
      name: 'Orc',
      title: 'Bloodsworn',
      accent: '#b74b4b',
      blurb: 'Oathbreakers and oathkeepers both. The difference is only who is left standing.',
      passive: 'Red Fury',
      passiveDesc: '+18% weapon damage · +5% speed · -8% stamina',
      look: {
        skin: '#4a6b4c', hair: '#22301f', eye: '#ff8a5a',
        build: 1.18, limb: 1.22, neck: 0.82, headScale: 1.06,
        tusks: true, brow: true,
        cloak: '#332430',
      },
      mods: {
        hp: 1.12, stamina: 0.92, fp: 0.95, speed: 1.05, damage: 1.18, defense: 0.04,
        crit: 0.03, staminaRegen: 0.86, fpRegen: 1, runeGain: 1,
        dodgeCost: 1, iframes: 1, hpRegen: 0, turn: 0.92,
      },
    },
    {
      id: 'fae',
      name: 'Fae',
      title: 'Gloamkin',
      accent: '#a48cd8',
      blurb: 'A court of dusk and whispers. Death is only a door they have used before.',
      passive: 'Vesper Step',
      passiveDesc: 'Dodge costs 35% less · longer i-frames · -15% health',
      look: {
        skin: '#b7a6c9', hair: '#3a2f52', eye: '#c8a8ff',
        build: 0.86, limb: 0.84, neck: 1.2, headScale: 0.92,
        /* Fae are thin and wrong: narrow shoulders, long neck, and
           motes of light that trail off the shoulders. */
        motes: true, slender: true,
        cloak: '#2f2842',
      },
      mods: {
        hp: 0.85, stamina: 1.05, fp: 1.2, speed: 1.12, damage: 0.98, defense: 0,
        crit: 0.06, staminaRegen: 1.2, fpRegen: 1.2, runeGain: 1,
        dodgeCost: 0.65, iframes: 1.45, hpRegen: 0, turn: 1.3,
      },
    },
    {
      id: 'draconid',
      name: 'Draconid',
      title: 'Emberkin',
      accent: '#e08d4f',
      blurb: 'Scale, horn, and a heart that still remembers the first fire.',
      passive: 'Ember Heart',
      passiveDesc: 'Regenerate 1.6 health per second · +10% damage · -10% stamina',
      look: {
        skin: '#6e4a3c', hair: '#7a2f1c', eye: '#ffb040',
        build: 1.1, limb: 1.14, neck: 0.9, headScale: 1.04,
        horns: true, /* the scales down the back */
        scales: true,
        cloak: '#3a2a25',
      },
      mods: {
        hp: 1.05, stamina: 0.9, fp: 1.05, speed: 1, damage: 1.1, defense: 0.1,
        crit: 0.02, staminaRegen: 0.9, fpRegen: 1, runeGain: 1,
        dodgeCost: 1, iframes: 1, hpRegen: 1.6, turn: 1.05,
      },
    },
  ];

  /* ────────────────────────── WEAPONS ────────────────────────── */

  const WEAPONS = [
    {
      id: 'longsword',
      name: 'Wanderer’s Longsword',
      type: 'Balanced blade',
      glyph: '†',
      accent: '#c9a45c',
      blurb: 'Notched, honest steel. It has outlived three owners and never asked why.',
      speedLabel: 'Measured',
      tags: ['Balanced', 'Forgiving'],
      slow: 0,
      reach: 80,
      arc: 1.8,
      light: {
        damage: 24, windup: 0.11, active: 0.12, recovery: 0.20,
        stamina: 13, poise: 12, lunge: 26, reach: 80, arc: 1.8,
      },
      heavy: {
        damage: 44, windup: 0.28, active: 0.15, recovery: 0.36,
        stamina: 26, poise: 30, lunge: 38, reach: 90, arc: 2.3,
      },
    },
    {
      id: 'greatsword',
      name: 'Cinder Greatsword',
      type: 'Colossal blade',
      glyph: '‡',
      accent: '#e0704f',
      blurb: 'A slab of black iron that smoulders when it tastes blood. Slow, and merciless.',
      speedLabel: 'Heavy',
      tags: ['Wide arc', 'High stagger'],
      slow: 0.07,
      reach: 94,
      arc: 2.1,
      light: {
        damage: 34, windup: 0.22, active: 0.16, recovery: 0.32,
        stamina: 22, poise: 26, lunge: 30, reach: 94, arc: 2.1,
      },
      heavy: {
        damage: 66, windup: 0.48, active: 0.20, recovery: 0.52,
        stamina: 42, poise: 58, lunge: 50, reach: 108, arc: 2.6,
      },
    },
    {
      id: 'spear',
      name: 'Pilgrim’s Spear',
      type: 'Reach weapon',
      glyph: '↟',
      accent: '#9db7c8',
      blurb: 'Long, patient, and unkind. The pilgrims who carried it kept their distance from gods.',
      speedLabel: 'Quick',
      tags: ['Long reach', 'Narrow thrust'],
      slow: 0.02,
      reach: 122,
      arc: 0.75,
      light: {
        damage: 21, windup: 0.09, active: 0.10, recovery: 0.18,
        stamina: 11, poise: 8, lunge: 34, reach: 122, arc: 0.75,
      },
      heavy: {
        damage: 40, windup: 0.26, active: 0.12, recovery: 0.34,
        stamina: 24, poise: 24, lunge: 55, reach: 146, arc: 0.9,
      },
    },
    {
      id: 'daggers',
      name: 'Gloam Daggers',
      type: 'Twin knives',
      glyph: '✕',
      accent: '#a48cd8',
      blurb: 'Two teeth of dusk. They do not win battles so much as end them early.',
      speedLabel: 'Blistering',
      tags: ['Very fast', 'High crit'],
      crit: 0.1,
      slow: 0,
      reach: 56,
      arc: 1.35,
      light: {
        damage: 14, windup: 0.06, active: 0.08, recovery: 0.10,
        stamina: 7, poise: 4, lunge: 18, reach: 56, arc: 1.35,
      },
      heavy: {
        damage: 30, windup: 0.18, active: 0.10, recovery: 0.24,
        stamina: 16, poise: 14, lunge: 30, reach: 64, arc: 1.85,
      },
    },
    {
      id: 'greataxe',
      name: 'Stoneborn Greataxe',
      type: 'Colossal axe',
      glyph: '⌆',
      accent: '#c98a5a',
      blurb: 'Forged in a mountain that no longer exists. It still expects to be swung.',
      speedLabel: 'Ponderous',
      tags: ['Widest arc', 'Breaks poise'],
      slow: 0.1,
      reach: 88,
      arc: 2.5,
      light: {
        damage: 30, windup: 0.20, active: 0.16, recovery: 0.34,
        stamina: 20, poise: 30, lunge: 24, reach: 88, arc: 2.5,
      },
      heavy: {
        damage: 62, windup: 0.46, active: 0.22, recovery: 0.55,
        stamina: 44, poise: 62, lunge: 40, reach: 102, arc: 2.9,
      },
    },
    {
      id: 'censer',
      name: 'Censer of Vael',
      type: 'Ashen catalyst',
      glyph: '❂',
      accent: '#7fb8e0',
      blurb: 'A chained thurible that burns with trapped lightning. It fights at a distance.',
      speedLabel: 'Ritual',
      tags: ['Ranged', 'Piercing heavy'],
      ranged: true,
      slow: 0.03,
      reach: 20,
      arc: 1,
      light: {
        damage: 20, windup: 0.18, active: 0.06, recovery: 0.26,
        stamina: 12, poise: 6, lunge: 0,
        projectile: { speed: 540, radius: 8, life: 1.3, splash: 0, color: '#8fd3ff' },
      },
      heavy: {
        damage: 36, windup: 0.36, active: 0.08, recovery: 0.42,
        stamina: 24, poise: 16, lunge: 0,
        projectile: { speed: 430, radius: 14, life: 1.5, splash: 78, color: '#c9e8ff' },
      },
    },
    {
      id: 'flintlock',
      name: 'Ashen Flintlock',
      type: 'Blackpowder sidearm',
      glyph: '⌖',
      accent: '#e0a45f',
      blurb: 'One shot, honestly aimed. The smith who made it said a prayer into the barrel.',
      speedLabel: 'Deliberate',
      tags: ['Gun', 'High single-shot'],
      ranged: true, gun: true, crit: 0.04, slow: 0.02, reach: 20, arc: 1,
      light: {
        damage: 34, windup: 0.12, active: 0.04, recovery: 0.28,
        stamina: 11, poise: 16, lunge: 0,
        projectile: { speed: 1020, radius: 6, life: 0.95, splash: 0, color: '#ffd08a', count: 1, spread: 0, recoil: 90 },
      },
      heavy: {
        damage: 58, windup: 0.30, active: 0.05, recovery: 0.42,
        stamina: 22, poise: 36, lunge: 0,
        projectile: { speed: 1180, radius: 9, life: 1.05, splash: 38, color: '#ffb35a', count: 1, spread: 0, recoil: 150 },
      },
    },
    {
      id: 'repeater',
      name: 'Cinder Repeater',
      type: 'Repeating rifle',
      glyph: '⁙',
      accent: '#d98a4a',
      blurb: 'A brass repeater that cycles with a hungry clack. It makes lead feel cheap.',
      speedLabel: 'Rapid',
      tags: ['Gun', 'Three-round heavy'],
      ranged: true, gun: true, slow: 0.01, reach: 20, arc: 1,
      light: {
        damage: 19, windup: 0.075, active: 0.035, recovery: 0.15,
        stamina: 7, poise: 8, lunge: 0,
        projectile: { speed: 1080, radius: 5, life: 0.9, splash: 0, color: '#ffc46e', count: 1, spread: 0, recoil: 45 },
      },
      heavy: {
        damage: 17, windup: 0.16, active: 0.05, recovery: 0.34,
        stamina: 18, poise: 12, lunge: 0,
        projectile: { speed: 1120, radius: 5, life: 0.9, splash: 0, color: '#ffd88a', count: 3, spread: 0.055, recoil: 80 },
      },
    },
    {
      id: 'blunderbuss',
      name: 'Hollowmaw Blunderbuss',
      type: 'Scattergun',
      glyph: '✸',
      accent: '#c76b45',
      blurb: 'A bell-mouthed brute packed with nails, ash and bad intentions. Devastating close.',
      speedLabel: 'Crude',
      tags: ['Gun', 'Shot spread'],
      ranged: true, gun: true, slow: 0.05, reach: 20, arc: 1,
      light: {
        damage: 10, windup: 0.16, active: 0.04, recovery: 0.34,
        stamina: 14, poise: 10, lunge: 0,
        projectile: { speed: 760, radius: 4, life: 0.34, splash: 0, color: '#ffb066', count: 7, spread: 0.16, recoil: 120 },
      },
      heavy: {
        damage: 8, windup: 0.34, active: 0.05, recovery: 0.48,
        stamina: 26, poise: 14, lunge: 0,
        projectile: { speed: 720, radius: 4, life: 0.30, splash: 22, color: '#ff9450', count: 11, spread: 0.27, recoil: 220 },
      },
    },
    {
      id: 'handcannon',
      name: 'Warden Handcannon',
      type: 'Siege sidearm',
      glyph: '◉',
      accent: '#b95f6a',
      blurb: 'A length of iron that used to hold a gate shut. Now it holds a small thunderstorm.',
      speedLabel: 'Ponderous',
      tags: ['Gun', 'Splash damage'],
      ranged: true, gun: true, slow: 0.08, reach: 20, arc: 1,
      light: {
        damage: 52, windup: 0.24, active: 0.06, recovery: 0.40,
        stamina: 20, poise: 34, lunge: 0,
        projectile: { speed: 820, radius: 11, life: 0.9, splash: 62, color: '#ff9a6a', count: 1, spread: 0, recoil: 130 },
      },
      heavy: {
        damage: 88, windup: 0.55, active: 0.08, recovery: 0.62,
        stamina: 40, poise: 70, lunge: 0,
        projectile: { speed: 700, radius: 16, life: 1.0, splash: 128, color: '#ff7a4a', count: 1, spread: 0, recoil: 260 },
      },
    },
  ];

  /* ──────────────────────── SECONDARY WEAPONS ────────────────────
     The off-hand. A secondary is deliberately weaker than a primary —
     it is the answer to a fight the primary is too slow to answer, not
     a second primary. They are also shorter, so they do not fight the
     main weapon for space in the silhouette.

     Two families:
       sidearm — a quick close-range stab or bash, always available
       casting — a thrown or loosed thing that needs no aim

     A secondary that is ranged is fired from the LEFT hand, which is
     why the player's right arm can stay busy with the main armament. */

  const SECONDARIES = [
    {
      id: 'buckler',
      name: 'Ashwood Buckler',
      type: 'Bash guard',
      glyph: '◘',
      accent: '#9a8a6a',
      blurb: 'A disc of ashwood banded in iron. It does not cut. It stops things.',
      speedLabel: 'Instant',
      tags: ['Bash', 'Breaks poise'],
      family: 'sidearm',
      slow: 0,
      reach: 58,
      arc: 1.5,
      light: {
        damage: 12, windup: 0.07, active: 0.07, recovery: 0.12,
        stamina: 5, poise: 26, lunge: 6, reach: 58, arc: 1.5,
      },
      heavy: {
        damage: 22, windup: 0.18, active: 0.09, recovery: 0.22,
        stamina: 13, poise: 46, lunge: 16, reach: 66, arc: 1.9,
      },
    },
    {
      id: 'dirk',
      name: 'Pilgrim’s Dirk',
      type: 'Off-hand knife',
      glyph: '†',
      accent: '#b9c2cf',
      blurb: 'A long thin blade for the hand that has nothing to do. It ends arguments quietly.',
      speedLabel: 'Very fast',
      tags: ['Stab', 'Very fast'],
      family: 'sidearm',
      slow: 0,
      reach: 50,
      arc: 1.1,
      light: {
        damage: 13, windup: 0.05, active: 0.06, recovery: 0.09,
        stamina: 4, poise: 6, lunge: 12, reach: 50, arc: 1.1,
      },
      heavy: {
        damage: 24, windup: 0.14, active: 0.08, recovery: 0.18,
        stamina: 10, poise: 14, lunge: 22, reach: 58, arc: 1.4,
      },
    },
    {
      id: 'wand',
      name: 'Cinder Wand',
      type: 'Focus stave',
      glyph: '✵',
      accent: '#8fd3ff',
      blurb: 'A length of bound ashwood that throws a mote of trapped cold. Point and loose.',
      speedLabel: 'Ranged',
      tags: ['Ranged', 'Fast'],
      family: 'casting',
      ranged: true,
      slow: 0,
      reach: 20,
      arc: 1,
      light: {
        damage: 11, windup: 0.14, active: 0.05, recovery: 0.20,
        stamina: 6, poise: 6, lunge: 0,
        projectile: { speed: 620, radius: 7, life: 1.1, splash: 0, color: '#a8dcff' },
      },
      heavy: {
        damage: 20, windup: 0.26, active: 0.06, recovery: 0.30,
        stamina: 12, poise: 12, lunge: 0,
        projectile: { speed: 560, radius: 12, life: 1.2, splash: 52, color: '#c9e8ff' },
      },
    },
    {
      id: 'pistol',
      name: 'Pilgrim’s Pistol',
      type: 'Sidearm',
      glyph: '⌖',
      accent: '#e0a45f',
      blurb: 'One barrel, one shot, no room for argument. A good deal louder than it looks.',
      speedLabel: 'Ranged',
      tags: ['Gun', 'One shot'],
      family: 'casting',
      ranged: true, gun: true, slow: 0, reach: 20, arc: 1,
      light: {
        damage: 21, windup: 0.13, active: 0.04, recovery: 0.26,
        stamina: 8, poise: 12, lunge: 0,
        projectile: { speed: 900, radius: 6, life: 0.9, splash: 0, color: '#ffd08a', count: 1, spread: 0, recoil: 55 },
      },
      heavy: {
        damage: 34, windup: 0.28, active: 0.05, recovery: 0.40,
        stamina: 16, poise: 26, lunge: 0,
        projectile: { speed: 940, radius: 10, life: 1.0, splash: 30, color: '#ffb35a', count: 1, spread: 0, recoil: 95 },
      },
    },
  ];

  const SECONDARIES_BY_ID = {};
  for (const s of SECONDARIES) SECONDARIES_BY_ID[s.id] = s;

  /* ── how a thing is held and swung ──────────────────────────
     The renderer needs to know whether a weapon is swung, thrust,
     pointed or guarded, and it cannot infer that from the id alone
     — not once the two hands can trade what they hold. So every
     armament declares its own manner of use. */
  const POSES = {
    longsword: 'blade',
    greatsword: 'blade',
    greataxe: 'blade',
    daggers: 'blade',
    spear: 'spear',
    censer: 'censer',
    flintlock: 'gun',
    repeater: 'gun',
    blunderbuss: 'gun',
    handcannon: 'gun',
    buckler: 'buckler',
    dirk: 'dirk',
    wand: 'wand',
    pistol: 'gun',
  };
  const poseOf = (id) => POSES[id] || 'blade';

  /* ───────────────────────── GOD RUNES ───────────────────────── */

  const GOD_RUNES = [
    {
      id: 'rhoc',
      name: 'Ashen Step',
      god: 'RHOC, THE ASHEN',
      glyph: '✶',
      accent: '#ff8a3c',
      cost: 24,
      cooldown: 5,
      desc: 'Blink through the world, scorching everything in your wake.',
    },
    {
      id: 'vael',
      name: 'Storm Lance',
      god: 'VAEL, THE UNBOWED',
      glyph: 'ϟ',
      accent: '#8fd3ff',
      cost: 30,
      cooldown: 6,
      desc: 'Hurl a spear of trapped lightning that pierces all it touches.',
    },
    {
      id: 'mor',
      name: 'Hollow Ward',
      god: 'MOR, THE SILENT',
      glyph: '◈',
      accent: '#a48cd8',
      cost: 25,
      cooldown: 10,
      desc: 'Wrap yourself in a ward that drinks harm — and bursts when spent.',
    },
    {
      id: 'ithra',
      name: 'Ithra’s Bloom',
      god: 'ITHRA, THE GENTLE',
      glyph: '❀',
      accent: '#8fce8a',
      cost: 35,
      cooldown: 14,
      desc: 'A slow green mercy. Heal a third of your wounds over three seconds.',
    },
    {
      id: 'karn',
      name: 'Warden’s Grip',
      god: 'KARN, THE WARDEN',
      glyph: '⛓',
      accent: '#d8c06a',
      cost: 30,
      cooldown: 9,
      desc: 'Root every foe nearby in place, and crack the ground beneath them.',
    },
  ];

  /* ───────────────────────── THE GUIDE ───────────────────────── */

  const GUIDE_LINES = [
    {
      title: 'THE PILGRIM’S ROAD',
      sub: 'You are awake. The Ring remembers your name, even if you do not. Walk with <b>W A S D</b> — the mouse is your aim.',
    },
    {
      title: 'STEEL AND BREATH',
      sub: '<b>Left click</b> or <b>J</b> for a light strike, <b>right click</b> or <b>K</b> for a heavy blow. Every swing drinks stamina.',
    },
    {
      title: 'THE ROLL',
      sub: '<b>Z</b> to dodge-roll. For a heartbeat you cannot be touched. <b>Space</b> jumps; <b>Q</b> dashes forward, or back while holding S.',
    },
    {
      title: 'THE LONG WALK',
      sub: 'Hold <b>Shift</b> to <b>sprint</b> — faster, but it drinks your stamina. The world beyond the Ring is very wide; walk it.',
    },
    {
      title: 'THREE POINTS',
      sub: 'Every level grants <b>3 stat points</b>. Spend them in the <b>Character</b> panel, any time.',
    },
    {
      title: 'THE MERCHANTS',
      sub: 'Merchants keep stalls along the road and at the waystones. <b>F</b> opens a stall: armour, potions, and small mercies.',
    },
    {
      title: 'THE GOD RUNE',
      sub: '<b>T</b> calls the rune within you. Rest at the Monolith to bind a second; then <b>Y</b> will answer too. <b>L</b> locks an enemy; <b>B</b> parries a frontal melee strike.',
    },
    {
      title: 'THREE SENTINELS',
      sub: 'Three Ashen Sentinels hold the camps around the Ring. Fell all three, then touch the <b>Godflame</b> at its heart.',
    },
    {
      title: 'ASH AND RETURN',
      sub: 'Fall, and your runes wait where you fell. Return to them. Rest at the Monolith to mend, and to grow.',
    },
  ];

  /* ───────────────────────── ENEMIES ─────────────────────────── */

  const ENEMIES = {
    hollow: {
      name: 'Hollow',
      namePlural: 'Hollows',
      hp: 52,
      radius: 15,
      speed: 84,
      damage: 11,
      aggro: 430,
      attackRange: 46,
      windup: 0.46,
      active: 0.12,
      recovery: 0.5,
      reach: 54,
      arc: 1.3,
      runes: 16,
      poise: 18,
      turn: 5,
      cooldown: [0.7, 1.5],
      color: '#7c7584',
      accent: '#c0394a',
    },
    hound: {
      name: 'Ashen Hound',
      namePlural: 'Hounds',
      hp: 34,
      radius: 13,
      speed: 150,
      damage: 9,
      aggro: 580,
      attackRange: 128,
      windup: 0.36,
      active: 0.24,
      recovery: 0.5,
      reach: 52,
      arc: 1.2,
      runes: 11,
      poise: 8,
      turn: 8,
      cooldown: [0.8, 1.6],
      lunge: 540,
      color: '#4a4452',
      accent: '#e05663',
    },
    sentinel: {
      name: 'Ashen Sentinel',
      namePlural: 'Sentinels',
      hp: 210,
      radius: 22,
      speed: 66,
      damage: 22,
      aggro: 540,
      attackRange: 80,
      windup: 0.72,
      active: 0.2,
      recovery: 0.78,
      reach: 92,
      arc: 1.9,
      runes: 110,
      poise: 70,
      turn: 3.2,
      cooldown: [1.0, 1.8],
      elite: true,
      shield: true,
      slam: true,
      color: '#3b3544',
      accent: '#c9a45c',
    },
    boss: {
      name: 'The Hollow King',
      hp: 1150,
      radius: 44,
      speed: 100,
      damage: 30,
      aggro: 640,
      attackRange: 150,
      windup: 0.6,
      active: 0.25,
      recovery: 0.8,
      reach: 150,
      arc: 2.2,
      runes: 0,
      poise: 9999,
      turn: 2.6,
      cooldown: [1.0, 1.8],
      elite: true,
      noStagger: true,
      color: '#241d2b',
      accent: '#c9a45c',
    },

    /* ─────────── the three that walk the open valley ───────────
       Field bosses: bigger than a Sentinel, smaller than the King,
       and they hold a piece of the valley rather than a throne.
       They never sleep — they wander their own ground and wake
       when the pilgrim comes close. */

    mirewarden: {
      name: 'The Mire Warden',
      hp: 760,
      radius: 38,
      speed: 84,
      damage: 26,
      aggro: 560,
      attackRange: 128,
      windup: 0.68,
      active: 0.26,
      recovery: 0.72,
      reach: 128,
      arc: 2.0,
      runes: 420,
      poise: 190,
      turn: 2.6,
      cooldown: [0.9, 1.5],
      elite: true,
      noStagger: true,
      fieldBoss: true,
      slam: true,
      region: 'cinderfen',
      color: '#2f3a30',
      accent: '#7fa86a',
    },
    bonereader: {
      name: 'The Bone Reader',
      hp: 900,
      radius: 34,
      speed: 96,
      damage: 28,
      aggro: 620,
      attackRange: 116,
      windup: 0.6,
      active: 0.24,
      recovery: 0.66,
      reach: 116,
      arc: 1.8,
      runes: 560,
      poise: 160,
      turn: 3.4,
      cooldown: [0.8, 1.35],
      elite: true,
      noStagger: true,
      fieldBoss: true,
      region: 'bonefields',
      color: '#4a453f',
      accent: '#d9cfae',
    },
    voidwalker: {
      name: 'The Hollow Silence',
      hp: 1080,
      radius: 40,
      speed: 112,
      damage: 32,
      aggro: 700,
      attackRange: 140,
      windup: 0.5,
      active: 0.22,
      recovery: 0.6,
      reach: 140,
      arc: 2.2,
      runes: 780,
      poise: 220,
      turn: 3.8,
      cooldown: [0.7, 1.2],
      elite: true,
      noStagger: true,
      fieldBoss: true,
      slam: true,
      region: 'far_silence',
      color: '#1d1b28',
      accent: '#a48cd8',
    },
    cindersaint: {
      name: 'The Cinder Saint',
      hp: 980,
      radius: 36,
      speed: 104,
      damage: 30,
      aggro: 660,
      attackRange: 132,
      windup: 0.56,
      active: 0.24,
      recovery: 0.64,
      reach: 132,
      arc: 2.0,
      runes: 680,
      poise: 200,
      turn: 3.2,
      cooldown: [0.75, 1.25],
      elite: true,
      noStagger: true,
      fieldBoss: true,
      slam: true,
      region: 'emberpeak',
      color: '#4a2418',
      accent: '#ff9a4a',
    },
  };

  const LEVEL_BASE = 50;
  const LEVEL_STEP = 35;
  const levelCost = (level) => LEVEL_BASE + LEVEL_STEP * level;

  /* ───────────────────── progression curve ─────────────────────
     Levelling is separate from the Monolith: every level grants three
     free stat points to spend anywhere, while runes buy Boons. */
  const XP_BASE = 90;
  const XP_STEP = 55;
  const xpForLevel = (level) => Math.round(XP_BASE + XP_STEP * level);
  const STAT_POINTS_PER_LEVEL = 3;

  const STATS = [
    { key: 'vigor', name: 'Vigor', desc: '+18 max health. The body endures.' },
    { key: 'endurance', name: 'Endurance', desc: '+10 stamina, +0.6% damage reduction.' },
    { key: 'might', name: 'Might', desc: '+6% weapon damage.' },
    { key: 'finesse', name: 'Finesse', desc: '+4% attack speed, +2% critical chance.' },
    { key: 'spirit', name: 'Spirit', desc: '+12 focus, faster focus recovery.' },
  ];

  /* ───────────────────────── ARMOUR ─────────────────────────────
     Three slots: chest, head, charm. Each grants flat or scaled
     modifiers that recalcDerived() folds into the pilgrim.

     `style` is what the renderer draws. Without it the armour would be
     a number on a stat card and nothing on the body — and an armour
     you cannot see is an armour the player never believes they are
     wearing. Each piece names its own metal, its own cloth and its
     own trim, so two chest pieces look as different as they read. */
  const ARMOURS = [
    {
      id: 'ashmail', slot: 'chest', name: 'Ashen Mail', glyph: '▣', accent: '#9db7c8',
      price: 420,
      desc: 'Riveted rings over a leather gambeson. Turns a killing blow into a bruise.',
      mods: { defense: 0.04, hp: 30 },
      style: {
        metal: '#8fa4b4', metalDark: '#5b6a78', cloth: '#3c4550', trim: '#9db7c8',
        kind: 'mail', rivets: true,
      },
    },
    {
      id: 'wardrobe', slot: 'chest', name: 'Cloak of Warding', glyph: '▤', accent: '#a48cd8',
      price: 880,
      desc: 'Woven with thread that remembers every ward ever spoken over it.',
      mods: { defense: 0.07, hp: 10, maxStamina: 20 },
      style: {
        metal: '#7d6ea6', metalDark: '#4b4166', cloth: '#6b5d94', trim: '#c8b4ff',
        kind: 'robe', runes: true,
      },
    },
    {
      id: 'sentinelplate', slot: 'chest', name: 'Sentinel Plate', glyph: '▦', accent: '#c9a45c',
      price: 1900,
      desc: 'A Sentinel’s breastplate. It still fits a pilgrim, if a little loosely.',
      mods: { defense: 0.13, hp: 70, moveSpeed: -0.07 },
      style: {
        metal: '#b8b2a4', metalDark: '#6e6a62', cloth: '#2e2a24', trim: '#c9a45c',
        kind: 'plate', heavy: true, skirt: true,
      },
    },
    {
      id: 'greyhood', slot: 'head', name: 'Hood of the Grey Vigil', glyph: '◑', accent: '#8fbe8a',
      price: 320,
      desc: 'A hood that keeps the ash out of your eyes and the fear out of your head.',
      mods: { defense: 0.02, maxFp: 18 },
      style: { kind: 'hood', cloth: '#4a5a52', clothDark: '#2c3733', trim: '#8fbe8a' },
    },
    {
      id: 'waelcirclet', slot: 'head', name: 'Circlet of Wael', glyph: '◔', accent: '#8fd3ff',
      price: 760,
      desc: 'Cold to the touch, even in the forge-fire of a god rune.',
      mods: { defense: 0.03, crit: 0.06 },
      style: { kind: 'circlet', metal: '#a8c4d4', metalDark: '#5d6f7d', trim: '#8fd3ff', glow: '#8fd3ff' },
    },
    {
      id: 'emberheart', slot: 'charm', name: 'Emberheart Locket', glyph: '❂', accent: '#ff8a3c',
      price: 820,
      desc: 'Something inside it still burns, and it is slowly mending you.',
      mods: { hpRegen: 1.1 },
      style: { kind: 'locket', metal: '#c98a4a', metalDark: '#6d4520', trim: '#ff8a3c', glow: '#ff8a3c' },
    },
    {
      id: 'ashstep', slot: 'charm', name: 'Sigil of the Ashen Step', glyph: '✶', accent: '#d8c06a',
      price: 1150,
      desc: 'The ground gives you a little less to worry about.',
      mods: { dodgeCost: -0.22 },
      style: { kind: 'sigil', metal: '#b8a86a', metalDark: '#6b5f34', trim: '#d8c06a', glow: '#d8c06a' },
    },
    {
      id: 'godsedge', slot: 'charm', name: 'God’s Edge Token', glyph: '⛓', accent: '#e0704f',
      price: 1450,
      desc: 'A god once held this. It lends a fraction of the favour.',
      mods: { damage: 0.05, maxFp: 20 },
      style: { kind: 'token', metal: '#c06048', metalDark: '#6b3226', trim: '#e0704f', glow: '#e0704f' },
    },
  ];

  /* ────────────────────── CONSUMABLES ────────────────────────── */
  const CONSUMABLES = [
    {
      id: 'potion_health', name: 'Vial of Red Ash', glyph: '♥', accent: '#e05663',
      price: 110, kind: 'heal', amount: 70,
      desc: 'Restores 70 health.',
    },
    {
      id: 'potion_stamina', name: 'Bitter Draught', glyph: '≋', accent: '#8fce8a',
      price: 85, kind: 'stamina', amount: 60,
      desc: 'Restores 60 stamina.',
    },
    {
      id: 'potion_focus', name: 'Clearwater Phial', glyph: '✧', accent: '#8fd3ff',
      price: 95, kind: 'focus', amount: 45,
      desc: 'Restores 45 focus.',
    },
    {
      id: 'flask_extra', name: 'Crimson Tear Vial', glyph: '✦', accent: '#c0394a',
      price: 520, kind: 'flask', amount: 1,
      desc: 'Carries one more Crimson Tear. Rest at the Monolith to fill them.',
    },
    {
      id: 'whetstone', name: 'Rite Whetstone', glyph: '◤', accent: '#c9a45c',
      price: 480, kind: 'whetstone', amount: 3,
      desc: 'Permanently sharpens the pilgrim’s arm: +3 weapon damage.',
    },
    {
      id: 'luckcoin', name: 'Worn Lucky Coin', glyph: '◉', accent: '#d8c06a',
      price: 430, kind: 'luckcoin', amount: 2,
      desc: 'Permanently sharpens the pilgrim’s aim: +2% critical chance.',
    },
    {
      id: 'emberdraught', name: 'Ember Draught', glyph: '❂', accent: '#ff8a3c',
      price: 260, kind: 'buff', buff: 'ember', duration: 22,
      desc: 'For 22 seconds, the pilgrim strikes for +25% damage.',
    },
  ];

  /* ───────────────────────── BOONS ──────────────────────────────
     Bought with runes at the Monolith — the other half of the
     economy, alongside gear from the merchants. */
  const BOONS = [
    { id: 'flask', name: 'Crimson Reserve', desc: '+1 maximum Crimson Tear', max: 5, cost: 520, step: 430 },
    { id: 'damage', name: 'Whetstone Rite', desc: '+6% weapon damage', max: 12, cost: 640, step: 520 },
    { id: 'health', name: 'Hardened Vow', desc: '+25 maximum health', max: 12, cost: 600, step: 480 },
    { id: 'focus', name: 'Stillness', desc: '+25 maximum focus', max: 10, cost: 520, step: 420 },
    { id: 'stamina', name: 'Deep Lungs', desc: '+25 maximum stamina', max: 10, cost: 480, step: 400 },
    { id: 'dodge', name: 'Reflex', desc: 'Dodge costs 12% less stamina', max: 4, cost: 700, step: 580 },
    { id: 'ward', name: 'Hollow Ward', desc: 'Survive one fatal blow per pilgrimage', max: 1, cost: 2600, step: 0 },
  ];

  /* ──────────────────────── REGIONS ────────────────────────────
     The open world beyond the Ring. Each region is a named place
     with its own ground, its own dangers, and usually a waystone. */
  const REGIONS = [
    { id:'road', name:'Hearthglen Village', x:0, y:1900, r:900, biome:'road', species:'blossom', danger:0, tint:'#89aa61', desc:'Painted cottages, orchard trees and garden paths beside the Willowrun.' },
    { id:'cinderfen', name:'Reedwater Fen', x:-1550, y:1100, r:740, biome:'marsh', species:'willow', danger:1, tint:'#4e8d71', desc:'A living wetland of silver water, green reeds and leaning willows.' },
    { id:'hollowmere', name:'Lake Azure', x:1700, y:1300, r:900, biome:'water', species:'oak', danger:2, tint:'#5baab8', desc:'Blue water below grassy banks, with a lakeside road and quiet fishing grounds.' },
    { id:'bonefields', name:'Bellflower Downs', x:-1450, y:-1100, r:950, biome:'meadow', species:'oak', danger:2, tint:'#91ad60', desc:'Rolling green meadows, bluebells and old stones hidden beneath wildflowers.' },
    { id:'thornwood', name:'Greenwood Forest', x:450, y:-2050, r:1000, biome:'forest', species:'oak', danger:3, tint:'#3c8053', desc:'Deep green crowns shelter ferny trails and ancient woodland ruins.' },
    { id:'wraithmoor', name:'Silver Birch Grove', x:2350, y:-1150, r:900, biome:'forest', species:'birch', danger:3, tint:'#83b28b', desc:'White-barked trees and a mirrored pond, with sunlight falling through pale leaves.' },
    { id:'sunkenroad', name:'The Old River Road', x:-2400, y:-2250, r:850, biome:'road', species:'pine', danger:4, tint:'#789e69', desc:'An old bridge road climbing above the river between pines and mossy stones.' },
    { id:'emberpeak', name:'Highwatch Mountains', x:900, y:-3450, r:1050, biome:'alpine', species:'pine', danger:5, tint:'#83a59b', desc:'Pine-covered highlands and cold, pale peaks beneath a clear northern sky.' },
    { id:'far_silence', name:'Amberwood', x:-3100, y:1550, r:1050, biome:'autumn', species:'autumn', danger:5, tint:'#b7aa68', desc:'Gold and rust-coloured leaves gather along the quiet western trails.' },
  ];

  const ARMOURS_BY_ID = {};
  for (const a of ARMOURS) ARMOURS_BY_ID[a.id] = a;
  const CONSUMABLES_BY_ID = {};
  for (const c of CONSUMABLES) CONSUMABLES_BY_ID[c.id] = c;
  const BOONS_BY_ID = {};
  for (const b of BOONS) BOONS_BY_ID[b.id] = b;
  const REGIONS_BY_ID = {};
  for (const r of REGIONS) REGIONS_BY_ID[r.id] = r;

  AC.DATA = {
    RACES, WEAPONS, SECONDARIES, SECONDARIES_BY_ID, GOD_RUNES, GUIDE_LINES, ENEMIES, STATS,
    POSES, poseOf,
    ARMOURS, ARMOURS_BY_ID, CONSUMABLES, CONSUMABLES_BY_ID,
    BOONS, BOONS_BY_ID, REGIONS, REGIONS_BY_ID,
    levelCost, LEVEL_BASE, LEVEL_STEP,
    xpForLevel, XP_BASE, XP_STEP, STAT_POINTS_PER_LEVEL,
  };
})(window.AC);
