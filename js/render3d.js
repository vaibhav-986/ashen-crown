/* ══════════════════════════════════════════════════════════════
   render3d.js — a real 3D renderer for the same game logic.
   Low-poly procedural characters, animation, shadows, ground decals.
   Requires Three.js (vendor/three.min.js).

   Game coordinates stay 2D (x, y). In 3D they become (x, 0, y),
   so every existing combat/system module works unchanged.
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  const U = AC.U;
  const TAU = U.TAU;
  const THREE = window.THREE;

  if (!THREE) {
    console.error('Ashen Crown: Three.js could not be loaded.');
    return;
  }

  /* ───────────────────────── state ───────────────────────── */

  let renderer, scene, camera, fx, fxCtx;
  let W = 1, H = 1, dpr = 1;
  let time = 0;
  let gameRef = null;
  let initialized = false;
  let lastRenderedState = null;
  let lastRenderWidth = 0;
  let lastRenderHeight = 0;
  let webglFailed = false;

  const camPos = new THREE.Vector3(0, 220, 380);
  const camLook = new THREE.Vector3(0, 30, 0);
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const radialDir = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  const CAM_OFFSET = new THREE.Vector3(0, 150, 200);
  const CAM_LOOK_Y = 25;
  const CAM_LOOK_AHEAD = 120;

  /* Free view — an orbit camera around the pilgrim. */
  let camYaw = 0;
  let camPitch = 0.52;
  let camDist = 330;
  const CAM_MIN_DIST = 150;
  const CAM_MAX_DIST = 760;
  const CAM_MIN_PITCH = 0.16;
  const CAM_MAX_PITCH = 1.25;

  const models = new Map();          // enemy entity -> model
  let playerModel = null;
  const telegraphs = new Map();
  const waveMeshes = new Map();
  const projMeshes = new Map();
  const sectorCache = new Map();

  let sun, sunTarget, playerLight, rimLight, hemiLight, fillLight;
  let envMapTexture = null;
  let godflameGroup, godflameLight, godflameFire, godflameRing;
  let monolithGroup, monolithLight;
  let titleSword;
  let lostGroup;
  let reticle;
  let emberGeo, emberPos, emberData, emberPoints;
  let particleGeo, particlePos, particleCol, particlePoints;
  let groundTex;
  let mountainRock, mountainSnow;
  let guideModel, guideLantern, guideMarker, guideLight;
  let npcModels = [];
  let waystoneModels = [];
  let merchantModels = [];
  let regionModels = [];

  /* ── point-light pool ────────────────────────────────────────
     Every lantern, stall and waystone wants to be a real light, but a
     forward renderer evaluates every point light for every lit
     fragment, and each one adds a branch to the shader. Forty of
     them cost more than the rest of the scene put together. So the
     emitters are collected here and only the handful nearest the
     pilgrim are given a live light each frame; the rest keep their
     emissive meshes and glow sprites, which cost nothing per
     fragment. */
  const LIGHT_POOL_SIZE = 10;
  let lightPool = [];
  let lightSources = [];
  const _lvA = new THREE.Vector3();
  const _lvB = new THREE.Vector3();

  /* Village, portal and atmosphere handles. */
  let portalGroup, portalDisc, portalDiscBack, portalLight, portalBeacon, portalMotes = [];
  let portalRing;
  let windowGlows = [];
  let lampLights = [];
  let smokePuffs = [];
  let starPoints, moonSprite, moonDisc;
  let skyMesh, skyCanvas, skyCtx, skyTexture, skyPaintTimer = 0;
  let skyLastPhase = null;
  let skyDome, domeCanvas, domeCtx, domeTexture;
  let sunSprite, sunDisc;
  let rainLines, rainPositions, rainDrops;
  const RAIN_COUNT = 700;
  let vignetteEl = null;

  const MAX_PARTICLES = 1000;
  const MAX_EMBERS = 520;

  const playerColor = new THREE.Color();

  /* ───────────────────────── helpers ─────────────────────── */

  function std(color, opts = {}) {
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness: opts.roughness !== undefined ? opts.roughness : (opts.surface ? 1 : 0.9),
      metalness: opts.metalness !== undefined ? opts.metalness : 0.04,
      flatShading: !!opts.flatShading,
      emissive: new THREE.Color(opts.emissive || '#000000'),
      emissiveIntensity: opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 1,
      transparent: !!opts.transparent,
      opacity: opts.opacity !== undefined ? opts.opacity : 1,
      side: opts.side || THREE.FrontSide,
      envMapIntensity: opts.envMapIntensity !== undefined ? opts.envMapIntensity : 0.8,
      vertexColors: !!opts.vertexColors,
      // An alpha-tested material must be told so at construction: a
      // quad with a painted alpha map but no alphaTest renders as a
      // solid silhouette, which is how the grass tufts became black
      // rectangles.
      alphaTest: opts.alphaTest !== undefined ? opts.alphaTest : 0,
      depthWrite: opts.depthWrite !== undefined ? opts.depthWrite : true,
    });
    if (opts.alphaMap) {
      m.alphaMap = opts.alphaMap;
      m.transparent = false;
    }
    if (envMapTexture && (opts.envMap || m.metalness >= 0.45)) m.envMap = envMapTexture;
    if (opts.surface) {
      const rep = opts.repeat || [1, 1];
      const maps = mapsFor(opts.surface, rep[0], rep[1]);
      m.map = maps.map;
      m.normalMap = maps.normalMap;
      m.roughnessMap = maps.roughnessMap;
      const ns = opts.normalScale !== undefined ? opts.normalScale : 0.7;
      m.normalScale.set(ns, ns);
    }
    m.userData.baseEmissive = m.emissive.getHex();
    m.userData.baseEmissiveIntensity = m.emissiveIntensity;
    return m;
  }

  function basic(color, opts = {}) {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      map: opts.map || null,
      transparent: opts.transparent !== undefined ? !!opts.transparent : false,
      opacity: opts.opacity !== undefined ? opts.opacity : 1,
      blending: opts.blending || THREE.NormalBlending,
      depthWrite: opts.depthWrite !== undefined ? opts.depthWrite : true,
      side: opts.side || THREE.FrontSide,
      toneMapped: opts.toneMapped !== undefined ? opts.toneMapped : true,
    });
    m.userData.glow = true;
    return m;
  }

  function addMesh(parent, geo, material, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = !material.userData.glow;
    m.receiveShadow = !material.userData.glow;
    parent.add(m);
    return m;
  }

  function sectorGeometry(arc, inner, outer, segs = 26) {
    const key = `${arc.toFixed(3)}_${inner.toFixed(2)}_${outer.toFixed(1)}_${segs}`;
    if (sectorCache.has(key)) return sectorCache.get(key);

    const pos = [];
    for (let i = 0; i <= segs; i++) {
      const a = -arc / 2 + (arc * i) / segs;
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(c * inner, 0, s * inner);
      pos.push(c * outer, 0, s * outer);
    }
    const idx = [];
    for (let i = 0; i < segs; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    sectorCache.set(key, geo);
    return geo;
  }

  let cachedGlowTex = null;
  function glowTexture() {    if (cachedGlowTex) return cachedGlowTex;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,235,200,.85)');
    grad.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    cachedGlowTex = t;
    return t;
  }

  let cachedMoonTex = null;
  function moonTexture() {
    if (cachedMoonTex) return cachedMoonTex;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const disc = g.createRadialGradient(64, 64, 0, 64, 64, 60);
    disc.addColorStop(0, 'rgba(245,247,255,1)');
    disc.addColorStop(0.72, 'rgba(225,231,250,1)');
    disc.addColorStop(0.9, 'rgba(190,200,230,.55)');
    disc.addColorStop(1, 'rgba(160,172,215,0)');
    g.fillStyle = disc;
    g.beginPath(); g.arc(64, 64, 60, 0, TAU); g.fill();
    const rand = rng(1234);
    for (let i = 0; i < 22; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand()) * 46;
      const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
      g.fillStyle = `rgba(160,170,200,${0.06 + rand() * 0.14})`;
      g.beginPath(); g.arc(x, y, 1.5 + rand() * 5, 0, TAU); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    cachedMoonTex = t;
    return t;
  }

  let cachedSunTex = null;
  function sunTexture() {
    if (cachedSunTex) return cachedSunTex;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const disc = g.createRadialGradient(64, 64, 0, 64, 64, 62);
    disc.addColorStop(0, 'rgba(255,252,238,1)');
    disc.addColorStop(0.55, 'rgba(255,238,196,1)');
    disc.addColorStop(0.82, 'rgba(255,206,130,.75)');
    disc.addColorStop(1, 'rgba(255,180,90,0)');
    g.fillStyle = disc;
    g.beginPath(); g.arc(64, 64, 62, 0, TAU); g.fill();
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    cachedSunTex = t;
    return t;
  }

  /* ─────────────────── dynamic sky ────────────────────────────
     The sky dome's canvas is repainted a few times a second from the
     shared AC.Weather phase, so day, dusk and night blend smoothly in
     both renderers without any external textures. */

  const SKY_STOPS = [0, 0.34, 0.56, 0.7, 0.8, 0.87, 0.94, 1];
  const SKY_NIGHT = ['#020106', '#070510', '#0e0a18', '#1b1324', '#2a1d2b', '#3a2830', '#160f18', '#08060b'];
  const SKY_DAY = ['#2369b2', '#498ecd', '#70add9', '#a0cbe7', '#bedfef', '#cae6f0', '#82a5b2', '#395860'];
  const SKY_DAWN = ['#151129', '#2a2145', '#523a5a', '#96616a', '#d38f68', '#e4a56e', '#5c3c46', '#241923'];
  const SKY_DUSK = ['#120e22', '#291d3d', '#4a2d4e', '#8a4a55', '#c9705a', '#d68a63', '#4f333d', '#1f161f'];

  /* The sky is drawn as a dome, not a full sphere, so the gradient can
     have a real horizon: haze where the world meets the sky, then the
     blue above it. A full sphere puts the same colour band all the
     way round, which reads as a giant bubble over the world.

     The stops are bunched towards the bottom on purpose. A dome is
     ninety degrees from horizon to zenith, and a third-person camera
     only ever sees the bottom THIRD of it — so if the warm horizon
     band is spread evenly up the dome, the player never sees any blue
     at all, and the sky is a flat cream field. */
  const SKY_DOME_STOPS = [0, 0.45, 0.62, 0.74, 0.84, 0.93, 1];
  const SKY_DOME_NIGHT = ['#020106', '#05040e', '#0a0714', '#120d1e', '#1d1424', '#2c1d27', '#150e17'];
  const SKY_DOME_DAY = ['#256cb3', '#3f88c8', '#65a7d6', '#8fc3e2', '#aed8eb', '#c6e4ee', '#d6ebf0'];
  const SKY_DOME_DAWN = ['#0f0b1e', '#1d1633', '#3a2a4c', '#634257', '#96616a', '#c2825f', '#e0a56e'];
  const SKY_DOME_DUSK = ['#0d0919', '#1c142e', '#37223f', '#5c3449', '#8a4a55', '#b8645a', '#cf8560'];

  function paintSky() {
    if (!skyCtx) return;
    const W = AC.Weather;
    const day = W ? W.daylight() : 0;
    const tw = W ? W.twilight() : 0;
    const rain = W ? W.rain() : 0;
    const twilightPal = W && W.phase >= 0.5 ? SKY_DUSK : SKY_DAWN;

    const grad = skyCtx.createLinearGradient(0, 0, 0, 512);
    const c = new THREE.Color();
    const t = new THREE.Color();
    for (let i = 0; i < SKY_STOPS.length; i++) {
      c.set(SKY_NIGHT[i]).lerp(t.set(SKY_DAY[i]), day);
      if (tw > 0) c.lerp(t.set(twilightPal[i]), tw * 0.75);
      if (rain > 0) c.lerp(t.set('#3b414a'), rain * 0.28);
      grad.addColorStop(SKY_STOPS[i], '#' + c.getHexString());
    }
    skyCtx.fillStyle = grad;
    skyCtx.fillRect(0, 0, 32, 512);
    if (skyTexture) skyTexture.needsUpdate = true;

    if (!domeCtx) return;
    const domePal = W && W.phase >= 0.5 ? SKY_DOME_DUSK : SKY_DOME_DAWN;
    const dg = domeCtx.createLinearGradient(0, 0, 0, 256);
    for (let i = 0; i < SKY_DOME_STOPS.length; i++) {
      c.set(SKY_DOME_NIGHT[i]).lerp(t.set(SKY_DOME_DAY[i]), day);
      if (tw > 0) c.lerp(t.set(domePal[i]), tw * 0.8);
      if (rain > 0) c.lerp(t.set('#454c56'), rain * 0.34);
      dg.addColorStop(SKY_DOME_STOPS[i], '#' + c.getHexString());
    }
    domeCtx.fillStyle = dg;
    domeCtx.fillRect(0, 0, 64, 256);
    // a band of pale haze right at the horizon, so the ridgeline sits
    // in something rather than being cut out of a flat field
    const hz = domeCtx.createLinearGradient(0, 196, 0, 256);
    hz.addColorStop(0, 'rgba(255,255,255,0)');
    hz.addColorStop(1, 'rgba(255,246,232,.22)');
    domeCtx.fillStyle = hz;
    domeCtx.fillRect(0, 196, 64, 60);
    if (domeTexture) domeTexture.needsUpdate = true;

    /* The fog has to be the colour of the sky it sits against, or the
       far ridges read as pale cut-outs pasted over a warm sky rather
       than as mountains standing in the air.

       The horizon band of the dome is exactly that colour, so the fog
       takes its colour from the dome. One sky, one air. */
    const hzPix = domeCtx.getImageData(32, 246, 1, 1).data;
    horizonColor.setRGB(hzPix[0] / 255, hzPix[1] / 255, hzPix[2] / 255);
  }

  /* The colour of the air at the horizon, taken from the sky itself. */
  const horizonColor = new THREE.Color('#b3a693');

  let cachedWindowTex = null;
  function windowTexture() {
    if (cachedWindowTex) return cachedWindowTex;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 62, 4, 64, 64, 80);
    grad.addColorStop(0, '#ffdca8');
    grad.addColorStop(0.55, '#e8a95c');
    grad.addColorStop(1, '#8d5426');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    // panes and mullions
    g.fillStyle = '#241a14';
    g.fillRect(0, 0, 128, 9);
    g.fillRect(0, 119, 128, 9);
    g.fillRect(0, 0, 9, 128);
    g.fillRect(119, 0, 9, 128);
    g.fillRect(60, 0, 8, 128);
    g.fillRect(0, 58, 128, 8);
    // a hint of curtain
    g.fillStyle = 'rgba(60,30,20,.35)';
    g.fillRect(9, 9, 22, 110);
    g.fillRect(97, 9, 22, 110);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    cachedWindowTex = t;
    return t;
  }

  function runeTexture() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 192;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 128, 192);
    g.strokeStyle = '#ffe0a0';
    g.lineWidth = 5;
    g.shadowColor = '#ffb45a';
    g.shadowBlur = 14;
    g.beginPath();
    g.moveTo(64, 12);
    g.lineTo(108, 72);
    g.lineTo(64, 150);
    g.lineTo(20, 72);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.moveTo(64, 44);
    g.lineTo(64, 120);
    g.moveTo(42, 82);
    g.lineTo(86, 82);
    g.stroke();
    g.beginPath();
    g.arc(64, 164, 9, 0, TAU);
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* ────────────── procedural PBR surface textures ─────────────
     No external assets. Each surface is drawn once onto a canvas as
     a neutral-grey albedo, a normal map derived from its height
     field, and a roughness map. Material colours tint the albedo, so
     the existing palette still drives every hue. */

  const SURFACE_SIZE = 256;
  const surfaceCache = new Map();
  const surfaceMaps = new Map();

  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  /** Tileable value noise on a `cells × cells` lattice. */
  function valueNoise(size, cells, rand) {
    const grid = new Float32Array(cells * cells);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();
    const out = new Float32Array(size * size);
    const step = cells / size;
    const smooth = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++) {
      const fy = y * step;
      const y0 = Math.floor(fy);
      const ty = smooth(fy - y0);
      const ya = ((y0 % cells) + cells) % cells;
      const yb = (ya + 1) % cells;
      for (let x = 0; x < size; x++) {
        const fx = x * step;
        const x0 = Math.floor(fx);
        const tx = smooth(fx - x0);
        const xa = ((x0 % cells) + cells) % cells;
        const xb = (xa + 1) % cells;
        const a = grid[ya * cells + xa];
        const b = grid[ya * cells + xb];
        const c = grid[yb * cells + xa];
        const d = grid[yb * cells + xb];
        const top = a + (b - a) * tx;
        const bot = c + (d - c) * tx;
        out[y * size + x] = top + (bot - top) * ty;
      }
    }
    return out;
  }

  function fbm(size, baseCells, octaves, seed, gain) {
    const rand = rng(seed * 2654435761);
    const out = new Float32Array(size * size);
    let amp = 1, total = 0, cells = baseCells;
    for (let o = 0; o < octaves; o++) {
      const n = valueNoise(size, cells, rand);
      for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
      total += amp;
      amp *= gain;
      cells *= 2;
      if (cells > size) cells = size;
    }
    for (let i = 0; i < out.length; i++) out[i] /= total;
    return out;
  }

  function valuesToCanvas(size, values, lo, hi) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const img = g.createImageData(size, size);
    for (let i = 0; i < values.length; i++) {
      const v = Math.max(0, Math.min(1, values[i]));
      const p = (lo + (hi - lo) * v) * 255;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = p;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  /** Sobel-style normal map from a greyscale height canvas. */
  function normalMapFromHeight(canvas, strength) {
    const size = canvas.width;
    const src = canvas.getContext('2d').getImageData(0, 0, size, size).data;
    const h = (x, y) => src[((((y % size) + size) % size) * size + (((x % size) + size) % size)) * 4] / 255;
    const out = document.createElement('canvas');
    out.width = size; out.height = size;
    const g = out.getContext('2d');
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
        const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
        const len = Math.sqrt(dx * dx + dy * dy + 1);
        const i = (y * size + x) * 4;
        img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
        img.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
        img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return out;
  }

  function canvasTexture(canvas, srgb) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
    if (renderer) t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  function strokePath(g, points, style, width) {
    g.strokeStyle = style;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]);
    g.stroke();
  }

  function drawSurfaceDetail(kind, ag, hg, S, rand) {
    if (kind === 'stone') {
      for (let i = 0; i < 110; i++) {
        const x = rand() * S, y = rand() * S, r = 2 + rand() * 11;
        const dark = rand() < 0.55;
        const g = ag.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, dark ? 'rgba(34,32,38,.22)' : 'rgba(255,255,255,.10)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ag.fillStyle = g;
        ag.beginPath(); ag.arc(x, y, r, 0, TAU); ag.fill();
      }
      for (let i = 0; i < 8; i++) {
        const pts = [[rand() * S, rand() * S]];
        let x = pts[0][0], y = pts[0][1];
        for (let k = 0; k < 7; k++) {
          x += (rand() - 0.5) * 34;
          y += (rand() - 0.5) * 34;
          pts.push([x, y]);
        }
        strokePath(ag, pts, 'rgba(26,24,30,.55)', 0.8 + rand() * 1.2);
        strokePath(hg, pts, 'rgba(0,0,0,.8)', 1);
      }
    } else if (kind === 'wood') {
      for (let i = 0; i < 55; i++) {
        const x = rand() * S;
        const shade = rand() < 0.5 ? 'rgba(36,30,26,.26)' : 'rgba(255,255,255,.07)';
        const pts = [];
        for (let y = -8; y <= S + 8; y += 16) {
          pts.push([x + Math.sin(y * 0.045 + i) * (2 + rand() * 4), y]);
        }
        strokePath(ag, pts, shade, 0.5 + rand() * 1.4);
        strokePath(hg, pts, shade.startsWith('rgba(36') ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.28)', 0.7 + rand() * 1.2);
      }
      for (let i = 0; i < 5; i++) {
        const x = rand() * S, y = rand() * S;
        ag.strokeStyle = 'rgba(30,24,20,.55)';
        ag.lineWidth = 1.2;
        for (let r = 2; r < 9; r += 2.4) {
          ag.beginPath();
          ag.ellipse(x, y, r, r * 1.6, 0, 0, TAU);
          ag.stroke();
        }
      }
    } else if (kind === 'plaster') {
      for (let i = 0; i < 80; i++) {
        const x = rand() * S, y = rand() * S, r = 4 + rand() * 15;
        const g = ag.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, rand() < 0.6 ? 'rgba(70,62,52,.10)' : 'rgba(255,255,255,.07)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ag.fillStyle = g;
        ag.beginPath(); ag.arc(x, y, r, 0, TAU); ag.fill();
      }
      for (let i = 0; i < 30; i++) {
        const x = rand() * S, y = rand() * S * 0.4, h = 24 + rand() * 90;
        const g = ag.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, 'rgba(48,42,34,.12)');
        g.addColorStop(1, 'rgba(48,42,34,0)');
        ag.fillStyle = g;
        ag.fillRect(x, y, 1 + rand() * 2.5, h);
      }
    } else if (kind === 'shingle') {
      const rowH = 32, tileW = 32;
      for (let row = 0; row * rowH < S; row++) {
        const y = row * rowH;
        const offset = (row % 2) * (tileW / 2);
        for (let x = -tileW; x < S + tileW; x += tileW) {
          const px = x + offset + rand() * 1.5;
          ag.fillStyle = `rgba(${18 + rand() * 22 | 0},${16 + rand() * 20 | 0},${20 + rand() * 24 | 0},.3)`;
          ag.fillRect(px, y, tileW - 2, rowH - 3);
          ag.fillStyle = 'rgba(255,255,255,.05)';
          ag.fillRect(px + 1, y + 1, tileW - 6, 2);
          hg.fillStyle = 'rgba(255,255,255,.7)';
          hg.fillRect(px, y, tileW - 3, rowH - 6);
          hg.fillStyle = 'rgba(0,0,0,.8)';
          hg.fillRect(px + tileW - 3, y, 3, rowH);
          hg.fillRect(px, y + rowH - 5, tileW, 5);
        }
      }
    } else if (kind === 'cloth') {
      for (let y = 0; y < S; y += 4) {
        ag.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.07)';
        ag.fillRect(0, y, S, 1);
      }
      for (let x = 0; x < S; x += 4) {
        ag.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.06)';
        ag.fillRect(x, 0, 1, S);
      }
    } else if (kind === 'dirt') {
      for (let i = 0; i < 240; i++) {
        const x = rand() * S, y = rand() * S, r = 1 + rand() * 3.4;
        const dark = rand() < 0.5;
        ag.fillStyle = dark ? `rgba(24,22,26,${0.12 + rand() * 0.24})` : `rgba(230,225,220,${0.05 + rand() * 0.16})`;
        ag.beginPath();
        ag.ellipse(x, y, r, r * (0.55 + rand() * 0.6), rand() * TAU, 0, TAU);
        ag.fill();
        hg.fillStyle = dark ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.55)';
        hg.beginPath();
        hg.ellipse(x, y, r, r * (0.55 + rand() * 0.6), 0, 0, TAU);
        hg.fill();
      }
    } else if (kind === 'leaf') {
      /* Foliage is a fine, high-frequency thing: hundreds of small
         leaves catching light, with deep shadow between them. Big
         blobs read as mould, so the detail is kept small and dense. */
      // the base mottle, kept tight
      for (let i = 0; i < 500; i++) {
        const x = rand() * S, y = rand() * S, r = 1 + rand() * 3.2;
        const dark = rand() < 0.62;
        ag.fillStyle = dark ? `rgba(10,15,8,${0.08 + rand() * 0.16})` : `rgba(176,196,160,${0.04 + rand() * 0.1})`;
        ag.beginPath(); ag.arc(x, y, r, 0, TAU); ag.fill();
        hg.fillStyle = dark ? 'rgba(0,0,0,.4)' : 'rgba(255,255,255,.28)';
        hg.beginPath(); hg.arc(x, y, r * 0.7, 0, TAU); hg.fill();
      }
      // individual leaves: small, angled, overlapping
      for (let i = 0; i < 420; i++) {
        const x = rand() * S, y = rand() * S;
        const len = 3.5 + rand() * 5.5;
        const wid = 1.1 + rand() * 1.9;
        const a = rand() * TAU;
        const shade = rand();
        const tone = shade < 0.45
          ? `rgba(12,18,10,${0.22 + rand() * 0.3})`
          : shade < 0.8
            ? `rgba(150,172,132,${0.12 + rand() * 0.22})`
            : `rgba(206,222,182,${0.1 + rand() * 0.2})`;
        ag.save();
        ag.translate(x, y);
        ag.rotate(a);
        ag.fillStyle = tone;
        ag.beginPath();
        ag.ellipse(0, 0, len, wid, 0, 0, TAU);
        ag.fill();
        ag.restore();
        hg.save();
        hg.translate(x, y);
        hg.rotate(a);
        hg.fillStyle = shade < 0.45 ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.4)';
        hg.beginPath();
        hg.ellipse(0, 0, len * 0.8, wid * 0.8, 0, 0, TAU);
        hg.fill();
        hg.restore();
      }
      // a few bare twigs showing through the mass
      for (let i = 0; i < 18; i++) {
        const x = rand() * S, y = rand() * S, len = 10 + rand() * 34;
        const a = rand() * TAU;
        strokePath(ag, [[x, y], [x + Math.cos(a) * len, y + Math.sin(a) * len]],
          'rgba(24,18,12,.4)', 0.8 + rand() * 0.8);
        strokePath(hg, [[x, y], [x + Math.cos(a) * len, y + Math.sin(a) * len]],
          'rgba(0,0,0,.4)', 1);
      }
    } else if (kind === 'metal') {
      for (let i = 0; i < 220; i++) {
        const y = rand() * S;
        ag.fillStyle = rand() < 0.5 ? `rgba(255,255,255,${0.02 + rand() * 0.05})` : `rgba(0,0,0,${0.02 + rand() * 0.05})`;
        ag.fillRect(0, y, S, 0.6 + rand() * 1.2);
      }
      for (let i = 0; i < 40; i++) {
        const x = rand() * S, y = rand() * S, len = 6 + rand() * 40;
        ag.strokeStyle = `rgba(240,240,245,${0.05 + rand() * 0.12})`;
        ag.lineWidth = 0.6;
        ag.beginPath(); ag.moveTo(x, y); ag.lineTo(x + len, y + (rand() - 0.5) * 3); ag.stroke();
      }
    } else if (kind === 'leather') {
      // Hide: a fine pebble grain, a few deeper creases, and the scars
      // that come from a long life of being worn.
      for (let i = 0; i < 900; i++) {
        const x = rand() * S, y = rand() * S, r = 0.8 + rand() * 2.6;
        const dark = rand() < 0.55;
        ag.fillStyle = dark ? `rgba(30,20,14,${0.06 + rand() * 0.16})` : `rgba(255,226,190,${0.03 + rand() * 0.09})`;
        ag.beginPath(); ag.arc(x, y, r, 0, TAU); ag.fill();
        hg.fillStyle = dark ? 'rgba(0,0,0,.42)' : 'rgba(255,255,255,.3)';
        hg.beginPath(); hg.arc(x, y, r * 0.8, 0, TAU); hg.fill();
      }
      for (let i = 0; i < 26; i++) {
        const x = rand() * S, y = rand() * S;
        const len = 12 + rand() * 46;
        const a = rand() * TAU;
        const pts = [[x, y]];
        for (let k = 1; k < 5; k++) {
          pts.push([x + Math.cos(a) * len * (k / 5) + (rand() - 0.5) * 6,
                    y + Math.sin(a) * len * (k / 5) + (rand() - 0.5) * 6]);
        }
        strokePath(ag, pts, 'rgba(26,16,10,.34)', 0.7 + rand());
        strokePath(hg, pts, 'rgba(0,0,0,.5)', 0.8 + rand() * 0.8);
      }
    }
  }

  function buildSurface(kind) {
    const S = SURFACE_SIZE;
    const cfg = {
      stone:   { base: 5,  oct: 6, gain: 0.55, lo: 0.58, hi: 1.0, rough: [0.70, 0.96], normal: 2.6 },
      plaster: { base: 4,  oct: 5, gain: 0.55, lo: 0.66, hi: 1.0, rough: [0.80, 0.98], normal: 1.0 },
      wood:    { base: 3,  oct: 4, gain: 0.50, lo: 0.50, hi: 1.0, rough: [0.52, 0.86], normal: 1.1 },
      shingle: { base: 6,  oct: 5, gain: 0.50, lo: 0.56, hi: 1.0, rough: [0.68, 0.95], normal: 2.0 },
      cloth:   { base: 14, oct: 3, gain: 0.50, lo: 0.74, hi: 1.0, rough: [0.86, 1.00], normal: 1.2 },
      dirt:    { base: 8,  oct: 6, gain: 0.55, lo: 0.52, hi: 1.0, rough: [0.82, 1.00], normal: 3.2 },
      leaf:    { base: 9,  oct: 5, gain: 0.55, lo: 0.48, hi: 1.0, rough: [0.70, 0.95], normal: 2.2 },
      metal:   { base: 3,  oct: 3, gain: 0.40, lo: 0.78, hi: 1.0, rough: [0.22, 0.52], normal: 1.0 },
      leather: { base: 6,  oct: 4, gain: 0.45, lo: 0.70, hi: 1.0, rough: [0.56, 0.88], normal: 1.4 },
    }[kind];
    const seed = { stone: 7, plaster: 31, wood: 19, shingle: 43, cloth: 59, dirt: 71, leaf: 83, metal: 97, leather: 113 }[kind] || 5;

    const n = fbm(S, cfg.base, cfg.oct, seed, cfg.gain);
    const heightC = valuesToCanvas(S, n, 0.0, 1.0);
    const albedoC = valuesToCanvas(S, n, cfg.lo, cfg.hi);
    const roughC = valuesToCanvas(S, n, cfg.rough[0], cfg.rough[1]);
    const rand = rng(seed * 7919);
    drawSurfaceDetail(kind, albedoC.getContext('2d'), heightC.getContext('2d'), S, rand);

    return {
      map: canvasTexture(albedoC, true),
      normalMap: canvasTexture(normalMapFromHeight(heightC, cfg.normal), false),
      roughnessMap: canvasTexture(roughC, false),
    };
  }

  /** Cached, repeat-configured maps for one surface. */
  function mapsFor(kind, rx = 1, ry = 1) {
    const key = kind + ':' + rx + ':' + ry;
    if (surfaceMaps.has(key)) return surfaceMaps.get(key);
    if (!surfaceCache.has(kind)) surfaceCache.set(kind, buildSurface(kind));
    const base = surfaceCache.get(kind);
    const out = {};
    for (const k of ['map', 'normalMap', 'roughnessMap']) {
      const t = base[k].clone();
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.encoding = k === 'map' ? THREE.sRGBEncoding : THREE.LinearEncoding;
      t.anisotropy = base[k].anisotropy;
      t.needsUpdate = true;
      out[k] = t;
    }
    surfaceMaps.set(key, out);
    return out;
  }

  /* ───────────────────────── boot ────────────────────────── */

  function init(canvas) {
    if (initialized) return;
    initialized = true;

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      webglFailed = true;
      showWebGLFallback(err);
      return;
    }

    dpr = AC.Graphics ? AC.Graphics.pixelRatio() : Math.min(window.devicePixelRatio || 1, 1.8);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setClearColor(0x07060a, 1);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07060a);
    scene.fog = new THREE.FogExp2(0x0d0a15, 0.00032);

    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 1, 6200);
    camera.position.copy(camPos);

    fx = document.getElementById('fx2d');
    if (fx) fxCtx = fx.getContext('2d');
    vignetteEl = document.getElementById('vignette3d');

    buildEnvironment();
    buildLights();
    buildWorld();
    buildEmbers();
    buildParticleSystem();
    buildRain();
    if (AC.Graphics) AC.Graphics.init(renderer, scene, camera, sun);

    resize();
    window.addEventListener('resize', resize);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  function showWebGLFallback(err) {
    console.error('Ashen Crown: WebGL unavailable —', err);
    const d = document.createElement('div');
    d.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:40', 'display:flex',
      'align-items:center', 'justify-content:center', 'flex-direction:column',
      'gap:16px', 'background:#07060a', 'color:#e9e2d2',
      'font-family:Cinzel,Georgia,serif', 'text-align:center', 'padding:30px',
    ].join(';');
    d.innerHTML = `
      <div style="font-size:26px;letter-spacing:.18em;color:#c9a45c">THE 3D REALM WILL NOT OPEN</div>
      <div style="font-family:Georgia,serif;font-style:italic;color:#9a93a5;max-width:520px">
        Your browser could not create a WebGL context. Enable hardware acceleration,
        or return to the classic realm.
      </div>
      <a href="index.html?render=2d" style="color:#ecd39a;border:1px solid rgba(201,164,92,.5);padding:12px 24px;text-decoration:none;letter-spacing:.14em;font-size:12px">RETURN TO THE 2D REALM</a>`;
    document.body.appendChild(d);
  }

  function resize() {
    if (!renderer) return;
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    dpr = AC.Graphics ? AC.Graphics.pixelRatio() : Math.min(window.devicePixelRatio || 1, 1.8);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    if (AC.Graphics) AC.Graphics.resize();
    if (fx) {
      fx.width = Math.floor(W * dpr);
      fx.height = Math.floor(H * dpr);
      fx.style.width = W + 'px';
      fx.style.height = H + 'px';
    }
  }

  /** Restore the default over-the-shoulder view for a new run. */
  function resetCamera() {
    camYaw = 0;
    camPitch = 0.52;
    camDist = 330;
  }

  function screenToWorld(sx, sy) {    if (!camera) return { x: 0, y: 0 };
    const ndc = { x: (sx / W) * 2 - 1, y: -(sy / H) * 2 + 1 };
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      return { x: hit.x, y: hit.z };
    }
    const p = gameRef && gameRef.player;
    return { x: p ? p.x : 0, y: p ? p.y : 0 };
  }

  /* ───────────────────────── world ───────────────────────── */

  /** Image-based lighting: a tiny procedural sky is filtered into an
      environment map, so metal and smooth stone pick up real reflections
      and shadows stop looking like flat paint. */
  function buildEnvironment() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#04030a');
    grad.addColorStop(0.32, '#090613');
    grad.addColorStop(0.47, '#181021');
    grad.addColorStop(0.53, '#2b1e2c');
    grad.addColorStop(0.60, '#3b2a31');
    grad.addColorStop(0.68, '#120d18');
    grad.addColorStop(1, '#05040a');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);

    // The moon is the dominant specular source at night.
    const moon = g.createRadialGradient(196, 30, 0, 196, 30, 30);
    moon.addColorStop(0, 'rgba(220,228,255,.95)');
    moon.addColorStop(0.22, 'rgba(170,184,235,.55)');
    moon.addColorStop(1, 'rgba(110,120,180,0)');
    g.fillStyle = moon;
    g.fillRect(0, 0, 256, 128);

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.encoding = THREE.sRGBEncoding;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromEquirectangular(tex);
    // Applied only to metals (see std) — filtering the environment for every
    // rough surface costs a lot on software renderers and barely shows.
    envMapTexture = rt.texture;
    tex.dispose();
    pmrem.dispose();
  }

  function buildLights() {
    hemiLight = new THREE.HemisphereLight(0x3c3954, 0x0a0810, 0.34);
    scene.add(hemiLight);

    sun = new THREE.DirectionalLight(0xafbbe6, 0.92);
    sun.position.set(-260, 480, 200);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    /* The shadow frustum has to cover what the camera can see of the
       ground, and it has to be big enough for the sun's angle to
       throw a shadow the length of a man rather than a puddle.

       It also has to be wide enough that its EDGE never shows. The
       terrain shadows itself, and that self-shadowing stops dead at
       the frustum boundary — so a narrow frustum draws a hard
       diagonal line across the ground where the hill stops casting
       on itself. Nothing in a valley is that straight.

       The trade is texel size: a 1000-unit span over a 4096 map is
       half a unit per texel, which is fine for a pilgrim and too
       coarse for grass. Widening the span pushes the edge past the
       visible ground; narrowing it sharpens the shadow. */
    sun.shadow.camera.left = -1000;
    sun.shadow.camera.right = 1000;
    sun.shadow.camera.top = 1000;
    sun.shadow.camera.bottom = -1000;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 4000;
    /* The bias has to scale with the texel, or the shadow detaches
       from the ground it is lying on. */
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 1.0;
    scene.add(sun);
    sunTarget = new THREE.Object3D();
    scene.add(sunTarget);
    sun.target = sunTarget;

    fillLight = new THREE.DirectionalLight(0x75689c, 0.12);
    fillLight.position.set(180, 220, -260);
    scene.add(fillLight);

    rimLight = new THREE.DirectionalLight(0xffce9c, 0.36);
    rimLight.position.set(0, 200, 300);
    scene.add(rimLight);

    playerLight = makeSource('#ffbe74', 240, 0, 48, 0);

    buildLightPool();
  }

  /* The pool itself: a fixed set of point lights that get re-aimed at
     whichever emitters are nearest the pilgrim. The count is what
     matters — it is baked into the fragment shader as a loop bound,
     and every light added to that bound costs a full frame's worth of
     lighting work on every lit pixel in the scene. */
  function buildLightPool() {
    for (let i = 0; i < LIGHT_POOL_SIZE; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 200, 2);
      /* Never toggled. three.js drops invisible lights from the render
         state, which would change the light count and force the
         shader to recompile — the very cost the pool exists to avoid.
         An unused slot simply sits at zero intensity. */
      l.visible = true;
      scene.add(l);
      lightPool.push(l);
    }
  }

  /** Register a light emitter with the pool. The owner writes `intensity`,
      `color` and the world position each frame; the pool decides which
      emitters actually get a light. */
  function makeSource(color, distance, x, y, z) {
    const s = {
      color: new THREE.Color(color),
      intensity: 0,
      distance,
      x, y, z,
      dist2: 0,
    };
    lightSources.push(s);
    return s;
  }

  /** Aim the pool at the nearest lit emitters. */
  const liveSources = [];
  function updateLightPool(px, py) {
    if (!lightPool.length) return;
    liveSources.length = 0;
    for (const s of lightSources) {
      if (s.intensity <= 0.002) continue;
      const dx = s.x - px, dy = s.y - py, dz = s.z - py;
      s.dist2 = dx * dx + dy * dy + dz * dz;
      liveSources.push(s);
    }
    liveSources.sort((a, b) => a.dist2 - b.dist2);

    // The pilgrim's own lantern always keeps the first slot, so it is
    // never crowded out by a stall light.
    let slot = 0;
    if (playerLight && playerLight.intensity > 0.002) {
      const l = lightPool[0];
      l.position.set(playerLight.x, playerLight.y, playerLight.z);
      l.color.copy(playerLight.color);
      l.intensity = playerLight.intensity;
      l.distance = playerLight.distance;
      slot = 1;
    }

    for (let i = slot; i < lightPool.length; i++) {
      const l = lightPool[i];
      const s = liveSources[i - slot];
      if (!s) { l.intensity = 0; continue; }
      l.position.set(s.x, s.y, s.z);
      l.color.copy(s.color);
      l.intensity = s.intensity;
      l.distance = s.distance;
    }
  }

  /* A grid of ground that follows the world's height field, built as
     a single indexed buffer so the whole valley floor is one draw
     call. `lift` raises it off the true surface, which is how the
     grain overlay sits just above the ground without z-fighting.

     The grid is graded: dense near the middle of the world, where the
     pilgrim actually walks, and coarse at the rim, where the
     mountains are anyway. A uniform grid over 9600 units would spend
     most of its triangles 4000 units from anything you can see. */
  function terrainGrid(span, segs, segsZ, base = 0, lift = 0, warped = true, uvSpan = 0) {
    const nz = segsZ || segs;
    const half = span / 2;
    /* The texture span can differ from the geometry span, for a map
       that covers a wider area than the piece of ground it is painted
       on. Zero means "the same as the geometry". */
    const texSpan = uvSpan || span;
    const texHalf = texSpan / 2;
    const pos = new Float32Array((segs + 1) * (nz + 1) * 3);
    const uv = new Float32Array((segs + 1) * (nz + 1) * 2);
    const idx = [];
    let p = 0, u = 0;
    /* A warped parameter: the middle of the range gets half the
       samples, so the ground near the pilgrim is finely subdivided
       and the far rim is not. */
    const warp = (t) => {
      if (!warped) return t;
      const s = t * 2 - 1;
      return Math.sign(s) * Math.pow(Math.abs(s), 2.1) * 0.5 + 0.5;
    };
    for (let j = 0; j <= nz; j++) {
      const tz = warp(j / nz);
      const wz = (tz - 0.5) * span;
      for (let i = 0; i <= segs; i++) {
        const tx = warp(i / segs);
        const wx = (tx - 0.5) * span;
        pos[p++] = wx;
        pos[p++] = AC.World.terrainHeight(wx, wz) + base + lift;
        pos[p++] = wz;
        // The texture coordinates stay linear in WORLD space, so the
        // biome map is not stretched by the warp.
        uv[u++] = (wx + texHalf) / texSpan;
        uv[u++] = (wz + texHalf) / texSpan;
      }
    }
    const row = segs + 1;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * row + i;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        // Wound so the face normal points up.
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /* The ground height at a point. Everything that stands on the
     earth — the pilgrim, the monsters, the trees, the stones, the
     clutter — has to stand on the SAME ground, or the world reads as
     a set of cut-outs pasted onto a plane.

     The `sink` argument pushes a thing down into the earth. A prop
     placed on the exact height of the ground floats above it as soon
     as the ground curves, because the height is only sampled at one
     point; sinking it a little buries its base, which is what a
     thing that grew there or lay there would have done. */
  function groundAt(x, z, sink = 0) {
    return AC.World.terrainHeight(x, z) - sink;
  }

  function buildWorld() {
    if (AC.Verdant) AC.Verdant.configure(scene, std);
    // ground — the existing procedural floor art, used as a texture
    groundTex = new THREE.CanvasTexture(AC.World.buildTexture());
    groundTex.encoding = THREE.sRGBEncoding;
    groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    /* The dark backdrop under everything. It follows the same height
       field as the ground, a few units lower, so it never pokes
       through the ground where the valley dips into a basin — which
       is exactly what a flat backdrop plane does.

       It is a plain grid rather than a warped one, because it never
       has to be looked at closely; it only has to be BELOW. */
    const under = new THREE.Mesh(
      terrainGrid(14000, 200, 200, -6, 0, false),
      new THREE.MeshStandardMaterial({ color: 0x07060a, roughness: 1, metalness: 0 })
    );
    under.receiveShadow = true;
    scene.add(under);

    /* The valley floor.

       The biome map is one 4096px image stretched over 9600 units, so
       on its own it can only say "this is the bonefields", never what
       the ground is made of. A second surface just above it carries a
       tightly tiled grain, so the earth reads as ground at walking
       distance and the big biome stain still reads from the
       ridgeline.

       The two share ONE geometry — the ground and its grain are the
       same surface, so there is no reason to pay for two grids. */
    const outskirtsTex = new THREE.CanvasTexture(AC.World.buildOutskirtsTexture());
    outskirtsTex.encoding = THREE.sRGBEncoding;
    outskirtsTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    // The valley now spans 9600 units, so the detail maps have to be
    // tiled far more finely or the ground reads as a smooth blur.
    const earthDetail = mapsFor('dirt', 300, 300);
    const valleyGeo = terrainGrid(AC.World.OUTSKIRT_SPAN, 220, 220, -0.8);
    const outskirts = new THREE.Mesh(
      valleyGeo,
      new THREE.MeshStandardMaterial({
        map: outskirtsTex,
        normalMap: earthDetail.normalMap,
        roughnessMap: earthDetail.roughnessMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 1,
        metalness: 0,
        color: 0xffffff,
        envMapIntensity: 0.35,
      })
    );
    outskirts.receiveShadow = true;
    scene.add(outskirts);

    /* The grain overlay. It rides the SAME height field, lifted a
       hair, so it never z-fights with the ground and never floats
       above it. */
    const grain = mapsFor('dirt', 260, 260);
    const detail = new THREE.Mesh(
      valleyGeo.clone(),
      new THREE.MeshStandardMaterial({
        map: grain.map,
        normalMap: grain.normalMap,
        roughnessMap: grain.roughnessMap,
        normalScale: new THREE.Vector2(1.5, 1.5),
        roughness: 1,
        metalness: 0,
        color: 0x91ac79,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        envMapIntensity: 0.2,
      })
    );
    detail.position.y = 0.3;
    detail.receiveShadow = true;
    scene.add(detail);

    /* The Ring's own floor.

       This used to be a flat plane, and a flat plane has no form: the
       pilgrim stood on it without a shadow, the ground read as a
       painted backdrop, and the whole arena looked like a stage set.

       It is a terrain grid now, so the floor rolls with the rest of
       the world and the raking sun finds the relief. It sits a
       little BELOW the valley grid so it still covers the valley
       texture inside the walls, and it lifts off the terrain by a
       hand's breadth so the two never z-fight.

       The Ring is a built place, so the ground under it is level —
       which the height field already knows, because the arena is
       inside the flat radius. */
    const arenaDetail = mapsFor('dirt', 30, 30);
    /* The Ring's floor art is a world map centred on the origin, and
       it covers the whole world radius, not just the Ring — so the
       texture span is the world, and the geometry span is the Ring.
       The V axis is flipped to match the orientation the floor art
       was drawn in, which is the same way round as the old plane. */
    const arenaGeo = terrainGrid(1840, 96, 96, -0.2, 0.05, false, AC.World.RADIUS * 2 + 240);
    const ground = new THREE.Mesh(
      arenaGeo,
      new THREE.MeshStandardMaterial({
        map: groundTex,
        normalMap: arenaDetail.normalMap,
        roughnessMap: arenaDetail.roughnessMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughness: 1,
        metalness: 0.02,
        color: 0xffffff,
        envMapIntensity: 0.4,
      })
    );
    ground.receiveShadow = true;
    scene.add(ground);

    buildRoadMesh();
    buildRingWall();

    // pillars
    const pillarMats = [
      std('#8b9f89', { surface: 'stone', repeat: [1, 2] }),
      std('#748874', { surface: 'stone', repeat: [1, 1] }),
    ];
    for (const p of AC.World.pillars) {
      const h = p.broken ? 58 : 124;
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(p.r * 0.82, p.r, h, 7, 1),
        pillarMats[p.broken ? 1 : 0]
      );
      col.position.set(p.x, h / 2 - 2, p.y);
      col.rotation.z = U.rand(-0.04, 0.04);
      col.rotation.x = U.rand(-0.04, 0.04);
      col.castShadow = true;
      col.receiveShadow = true;
      scene.add(col);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(p.r * 1.25, p.r * 1.4, 12, 8),
        pillarMats[1]
      );
      base.position.set(p.x, 5, p.y);
      base.castShadow = true;
      base.receiveShadow = true;
      scene.add(base);

      if (!p.broken) {
        const band = new THREE.Mesh(
          new THREE.CylinderGeometry(p.r * 0.84, p.r * 0.84, 2.2, 7, 1, true),
          basic('#c9a45c', { transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        band.position.set(p.x, 78, p.y);
        scene.add(band);
      }
    }

    // monolith
    monolithGroup = new THREE.Group();
    monolithGroup.position.set(AC.World.monolith.x, 0, AC.World.monolith.y);
    scene.add(monolithGroup);

    const monoStone = std('#211b2c', { surface: 'stone', repeat: [2, 4], flatShading: true });
    const monoBase = new THREE.Mesh(
      new THREE.CylinderGeometry(38, 48, 14, 12),
      std('#15111b', { surface: 'stone', repeat: [3, 1] })
    );
    monoBase.position.y = 7;
    monoBase.castShadow = true; monoBase.receiveShadow = true;
    monolithGroup.add(monoBase);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(10, 22, 150, 4, 1), monoStone);
    shaft.position.y = 86;
    shaft.rotation.y = Math.PI / 4;
    shaft.castShadow = true; shaft.receiveShadow = true;
    monolithGroup.add(shaft);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(11, 22, 4), monoStone);
    cap.position.y = 172;
    cap.rotation.y = Math.PI / 4;
    cap.castShadow = true;
    monolithGroup.add(cap);

    const rune = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 42),
      new THREE.MeshBasicMaterial({
        map: runeTexture(), transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      })
    );
    rune.position.set(0, 96, 17.5);
    monolithGroup.add(rune);

    monolithLight = makeSource('#ffc36a', 340, AC.World.monolith.x, 100, AC.World.monolith.y + 10);

    // godflame
    godflameGroup = new THREE.Group();
    godflameGroup.position.set(AC.World.godflame.x, 0, AC.World.godflame.y);
    scene.add(godflameGroup);

    const floorRune = new THREE.Mesh(
      new THREE.RingGeometry(30, 44, 48),
      basic('#c9a45c', { transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    floorRune.rotation.x = -Math.PI / 2;
    floorRune.position.y = 0.4;
    godflameGroup.add(floorRune);
    godflameRing = floorRune;

    const emberRing = new THREE.Mesh(
      new THREE.RingGeometry(60, 64, 64),
      basic('#c9a45c', { transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    emberRing.rotation.x = -Math.PI / 2;
    emberRing.position.y = 0.35;
    godflameGroup.add(emberRing);

    godflameFire = new THREE.Group();
    godflameGroup.add(godflameFire);
    const glowTex = glowTexture();
    const flameSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color('#ff8a34'), transparent: true,
      opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flameSprite.position.y = 28;
    flameSprite.scale.set(56, 92, 1);
    godflameFire.add(flameSprite);
    const flameCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color('#ffe3ad'), transparent: true,
      opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flameCore.position.y = 15;
    flameCore.scale.set(26, 46, 1);
    godflameFire.add(flameCore);
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3, 1),
      basic('#ffd18a', { transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    core.position.y = 10;
    godflameFire.add(core);

    godflameLight = makeSource('#ff9c46', 480, AC.World.godflame.x, 32, AC.World.godflame.y);

    // title sword
    titleSword = makeTitleSword();
    titleSword.visible = false;
    scene.add(titleSword);

    // lost runes
    lostGroup = new THREE.Group();
    const lostRing = new THREE.Mesh(
      new THREE.RingGeometry(12, 26, 32),
      basic('#ffd98a', { transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    lostRing.rotation.x = -Math.PI / 2;
    lostRing.position.y = 1;
    lostGroup.add(lostRing);
    const lostOrb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(5, 0),
      basic('#ffe6ad', { transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    lostOrb.position.y = 10;
    lostGroup.add(lostOrb);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 8, 90, 8, 1, true),
      basic('#ffd98a', { transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    beam.position.y = 46;
    lostGroup.add(beam);
    lostGroup.visible = false;
    scene.add(lostGroup);

    // aim reticle
    reticle = new THREE.Group();
    const retMat = basic('#ffe2a0', { transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const retRing = new THREE.Mesh(new THREE.RingGeometry(9, 11, 24), retMat);
    retRing.rotation.x = -Math.PI / 2;
    reticle.add(retRing);
    const retDot = new THREE.Mesh(new THREE.CircleGeometry(2, 10), retMat);
    retDot.rotation.x = -Math.PI / 2;
    reticle.add(retDot);
    reticle.position.y = 0.6;
    scene.add(reticle);

    buildSky();
    buildMountains();
    buildGuide();
    buildVillage();
    buildPortal();
    buildNPCs();
    if (AC.Verdant) AC.Verdant.build(scene);
    else buildClutter();
  }

  /* ─────────────────── road, ring wall, village ───────────── */

  function buildRoadTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 1024;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 1024);

    const grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, 'rgba(18,15,20,0)');
    grad.addColorStop(0.12, 'rgba(46,40,42,.75)');
    grad.addColorStop(0.5, 'rgba(64,56,55,.95)');
    grad.addColorStop(0.88, 'rgba(46,40,42,.75)');
    grad.addColorStop(1, 'rgba(18,15,20,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 1024);

    // wheel ruts
    g.strokeStyle = 'rgba(20,17,21,.45)';
    g.lineWidth = 5;
    for (const x of [84, 172]) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + U.rand(-6, 6), 1024);
      g.stroke();
    }

    // stones, pocks, scattered ash
    for (let i = 0; i < 700; i++) {
      const x = U.rand(0, 256);
      const y = U.rand(0, 1024);
      const edge = Math.abs(x - 128) / 128;
      if (Math.random() < edge * 0.8) continue;
      const light = Math.random() < 0.45;
      g.fillStyle = light
        ? `rgba(146,134,128,${U.rand(0.06, 0.22)})`
        : `rgba(10,8,13,${U.rand(0.12, 0.42)})`;
      const w = U.rand(1, 4);
      g.fillRect(x, y, w, w * U.rand(0.6, 2));
    }
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  function buildRoadMesh() {
    if (AC.World.REVISION >= 2) return; // The new curved routes are painted into the terrain.
    const road = AC.World.road;
    const len = road.to - road.from;
    /* The road is a strip of ground, not a decal on a plane: it is
       built as a narrow grid that follows the same height field, so
       where the valley rolls the road rolls with it and never floats
       above or sinks below the earth. */
    const wSegs = 4;
    const lSegs = 40;
    const halfW = (road.width + 22) / 2;
    const pos = new Float32Array((wSegs + 1) * (lSegs + 1) * 3);
    const uv = new Float32Array((wSegs + 1) * (lSegs + 1) * 2);
    const idx = [];
    let p = 0, u = 0;
    for (let j = 0; j <= lSegs; j++) {
      const wz = road.from + (len * j) / lSegs;
      for (let i = 0; i <= wSegs; i++) {
        const wx = road.x - halfW + (halfW * 2 * i) / wSegs;
        pos[p++] = wx;
        pos[p++] = AC.World.terrainHeight(wx, wz) + 0.35;
        pos[p++] = wz;
        uv[u++] = i / wSegs;
        uv[u++] = j / lSegs;
      }
    }
    const row = wSegs + 1;
    for (let j = 0; j < lSegs; j++) {
      for (let i = 0; i < wSegs; i++) {
        const a = j * row + i;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        map: buildRoadTexture(),
        transparent: true,
        roughness: 1,
        metalness: 0,
        color: 0xc0b3aa,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    scene.add(mesh);
  }

  /** A broken stone ring with a gate facing the village. */
  function buildRingWall() {
    const segs = 88;
    const mats = [
      std('#879080', { surface: 'stone', repeat: [1, 2] }),
      std('#6f7d70', { surface: 'stone', repeat: [1, 1] }),
      std('#9d9b87', { surface: 'stone', repeat: [2, 1] }),
      std('#718579', { surface: 'stone', repeat: [1, 1] }),
    ];
    const GATE = AC.World.GATE;
    const gateHalf = GATE.halfWidth / AC.World.WALL_R + 0.006;

    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * TAU;
      if (Math.abs(U.angleDiff(a, GATE.angle)) < gateHalf) continue;

      const r = AC.World.WALL_R + U.rand(-4, 4);
      const h = U.rand(36, 74);
      const w = (TAU * AC.World.WALL_R) / segs + U.rand(1, 5);
      const stone = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, AC.World.WALL_THICKNESS + U.rand(-3, 5)),
        mats[(Math.random() * mats.length) | 0]
      );
      stone.position.set(Math.cos(a) * r, h / 2 - 5, Math.sin(a) * r);
      stone.rotation.y = -a - Math.PI / 2 + U.rand(-0.03, 0.03);
      stone.rotation.z = U.rand(-0.035, 0.035);
      stone.castShadow = true;
      stone.receiveShadow = true;
      scene.add(stone);

      // crenellations on the taller stretches
      if (h > 52 && i % 2 === 0) {
        const top = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.34, U.rand(8, 15), AC.World.WALL_THICKNESS * 0.62),
          mats[1]
        );
        top.position.set(Math.cos(a) * r, h - 4 + U.rand(0, 3), Math.sin(a) * r);
        top.rotation.y = -a - Math.PI / 2;
        top.castShadow = true;
        scene.add(top);
      }
    }

    // gate towers, taller than the wall and rune-lit
    const towerMat = std('#241d2c', { surface: 'stone', repeat: [3, 2] });
    const trimMat = std('#c9a45c', {
      surface: 'metal', repeat: [4, 1],
      emissive: '#6b4b18', emissiveIntensity: 0.65, metalness: 0.5, roughness: 0.5,
    });
    for (const t of AC.World.gateTowers) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.9, t.r * 1.12, t.h, 16), towerMat);
      tower.position.set(t.x, t.h / 2 - 4, t.y);
      tower.castShadow = true;
      tower.receiveShadow = true;
      scene.add(tower);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 1.15, t.r * 1.0, 9, 16), towerMat);
      cap.position.set(t.x, t.h + 2, t.y);
      cap.castShadow = true;
      scene.add(cap);

      for (const y of [t.h * 0.4, t.h * 0.76]) {
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(t.r * 0.93, 1.1, 5, 24),
          trimMat
        );
        band.rotation.x = Math.PI / 2;
        band.position.set(t.x, y, t.y);
        scene.add(band);
      }

      const brazier = new THREE.Mesh(
        new THREE.ConeGeometry(5, 12, 6),
        basic('#ffb45a', {
          transparent: true, opacity: 0.7,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      brazier.position.set(t.x, t.h + 12, t.y);
      scene.add(brazier);

      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffa54e, transparent: true,
        opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      glow.position.set(t.x, t.h + 12, t.y);
      glow.scale.set(70, 70, 1);
      scene.add(glow);
    }
  }

  /* ───────────────────────── the village ──────────────────── */

  function gableRoofGeometry(w, d, h) {
    const hw = w / 2;
    const hd = d / 2;
    const pos = [
      // north-facing slope (z from -hd up to ridge)
      -hw, 0, -hd,  hw, h, 0,   hw, 0, -hd,
      -hw, 0, -hd, -hw, h, 0,   hw, h, 0,
      // south-facing slope
      hw, 0, hd,   -hw, h, 0,  -hw, 0, hd,
      hw, 0, hd,    hw, h, 0,   -hw, h, 0,
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const uv = [];
    for (let i = 0; i < pos.length; i += 3) {
      uv.push((pos[i] + hw) / w, (pos[i + 2] + hd) / d);
    }
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return geo;
  }

  /** The two triangular gable ends, closed with the wall material. */
  function gableEndGeometry(w, d, h) {
    const hw = w / 2;
    const hd = d / 2;
    const pos = [
      -hw, 0, hd, -hw, h, 0, -hw, 0, -hd,
      hw, 0, -hd,  hw, h, 0,  hw, 0, hd,
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const uv = [
      0, 0, 0.5, 1, 1, 0,
      0, 0, 0.5, 1, 1, 0,
    ];
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return geo;
  }

  /** Bakes a cheap vertical ambient-occlusion gradient into a box's
      vertex colours — darkens the foot of a wall where light cannot reach. */
  function addVerticalAO(geo, low) {
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const span = Math.max(0.001, bb.max.y - bb.min.y);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = U.clamp((pos.getY(i) - bb.min.y) / span, 0, 1);
      const v = low + (1 - low) * Math.pow(t, 0.65);
      colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = v;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }

  function buildHouse(h, shared) {
    const g = new THREE.Group();
    g.position.set(h.x, groundAt(h.x, h.y), h.y);

    // foundation
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(h.w + 12, 9, h.d + 12),
      shared.stone
    );
    base.position.y = 3.5;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // walls
    const walls = new THREE.Mesh(
      addVerticalAO(new THREE.BoxGeometry(h.w, h.h, h.d), 0.62),
      shared.wall[h.style % shared.wall.length]
    );
    walls.position.y = 8 + h.h / 2;
    walls.castShadow = true;
    walls.receiveShadow = true;
    g.add(walls);

    // corner timbers and a mid beam
    const beam = new THREE.BoxGeometry(5, h.h, 5);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(beam, shared.timber);
        post.position.set(sx * (h.w / 2 - 1), 8 + h.h / 2, sz * (h.d / 2 - 1));
        post.castShadow = true;
        g.add(post);
      }
    }
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(h.w + 1.5, 4.5, h.d + 1.5),
      shared.timber
    );
    band.position.y = 8 + h.h * 0.56;
    band.castShadow = true;
    g.add(band);

    // gable roof
    const roof = new THREE.Mesh(
      gableRoofGeometry(h.w + 16, h.d + 18, h.roofH),
      shared.roof[h.style % shared.roof.length]
    );
    roof.position.y = 8 + h.h;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    const gable = new THREE.Mesh(
      gableEndGeometry(h.w + 16, h.d + 18, h.roofH),
      shared.timber
    );
    gable.position.y = 8 + h.h;
    gable.castShadow = true;
    gable.receiveShadow = true;
    g.add(gable);

    // chimney
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(10, h.roofH + 12, 10),
      shared.stone
    );
    chimney.position.set(h.w * 0.28, 8 + h.h + h.roofH * 0.55, -h.d * 0.16);
    chimney.castShadow = true;
    g.add(chimney);

    // door + windows face the road
    const side = h.x < 0 ? 1 : -1;
    const faceX = side * (h.w / 2 + 0.7);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 29, 15), shared.door);
    door.position.set(faceX, 8 + 14.5, 0);
    door.castShadow = true;
    g.add(door);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3, 18), shared.timber);
    frame.position.set(faceX, 8 + 29.5, 0);
    g.add(frame);

    const winGeo = new THREE.BoxGeometry(0.8, 9, 7);
    for (const z of [-h.d * 0.28, h.d * 0.28]) {
      const win = new THREE.Mesh(winGeo, h.lit ? shared.window : shared.windowDark);
      win.position.set(faceX, 8 + h.h * 0.63, z);
      g.add(win);

      if (h.lit) {
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTexture(), color: 0xffb45a, transparent: true,
          opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        glow.position.set(faceX + side * 3, 8 + h.h * 0.63, z);
        glow.scale.set(30, 30, 1);
        windowGlows.push({ sprite: glow, phase: U.rand(0, TAU), base: U.rand(0.2, 0.36) });
        g.add(glow);
      }
    }

    scene.add(g);
    return g;
  }

  /* A tree is a trunk that branches into boughs, and the boughs carry
     the leaf mass. A single ball on a stick reads as a lollipop; the
     fix is to branch first, then hang the canopy off the branches so
     the silhouette has gaps and a ragged edge. */
  function makeTree(scale, species) {
    if (AC.Verdant) return AC.Verdant.tree(scale, species || 'oak');
    const g = new THREE.Group();
    const trunkMat = std('#211a1c', { surface: 'wood', repeat: [1, 3] });
    const leafMats = [
      std('#20261f', { surface: 'leaf', repeat: [2, 2] }),
      std('#262b23', { surface: 'leaf', repeat: [2, 2] }),
      std('#1a201c', { surface: 'leaf', repeat: [2, 2] }),
    ];

    // The trunk leans a little and tapers; a dead-straight cylinder
    // with nothing on it is the other half of the lollipop problem.
    const lean = U.rand(-0.09, 0.09);
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9 * scale, 4.4 * scale, 44 * scale, 12),
      trunkMat
    );
    trunk.position.y = 22 * scale;
    trunk.rotation.z = lean;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    // A root flare, so the trunk does not just meet the ground.
    const flare = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4 * scale, 7.2 * scale, 6 * scale, 12),
      trunkMat
    );
    flare.position.y = 3 * scale;
    flare.castShadow = true;
    g.add(flare);

    /* Boughs: each one starts partway up the trunk and rises at a
       steep angle — a real crown reaches upward, it does not fan out
       like a wheel. The leaf mass hangs at the top of each bough, so
       the silhouette is a vertical mass with a ragged edge. */
    const boughs = [
      { a: 0.62, len: 16, up: 0.95, y: 30, r: 1.0 },
      { a: 2.35, len: 14, up: 0.92, y: 27, r: 0.85 },
      { a: 4.05, len: 15, up: 0.94, y: 28, r: 0.9 },
      { a: 5.55, len: 12, up: 0.90, y: 25, r: 0.72 },
    ];
    const tips = [];
    for (const b of boughs) {
      const bough = new THREE.Mesh(
        new THREE.CylinderGeometry(0.6 * scale * b.r, 1.7 * scale * b.r, b.len * scale, 8),
        trunkMat
      );
      // The bough leans out by (1 - up) and rises by up.
      const lean = (1 - b.up) * 0.9;
      const reach = b.len * 0.5 * lean;
      const rise = b.len * 0.5 * b.up;
      bough.position.set(
        Math.cos(b.a) * reach * scale,
        (b.y + rise) * scale,
        Math.sin(b.a) * reach * scale
      );
      // stand the cylinder along the bough's own direction
      bough.rotation.z = Math.cos(b.a) * (Math.PI / 2 - Math.atan2(rise, reach || 0.001));
      bough.rotation.x = -Math.sin(b.a) * (Math.PI / 2 - Math.atan2(rise, reach || 0.001));
      bough.castShadow = true;
      g.add(bough);
      tips.push({
        x: Math.cos(b.a) * reach * 2 * scale,
        y: (b.y + rise * 2) * scale,
        z: Math.sin(b.a) * reach * 2 * scale,
        r: b.r,
      });
    }

    /* Leaf mass: several overlapping lumps, each squashed and offset,
       hung off a bough tip. Overlapping lumps with varied scales give
       the canopy a broken edge instead of a smooth ball. */
    for (const tip of tips) {
      const clumps = 2 + (Math.random() * 2 | 0);
      for (let i = 0; i < clumps; i++) {
        const rad = (4.5 + Math.random() * 3.4) * scale * tip.r;
        const lump = new THREE.Mesh(
          new THREE.IcosahedronGeometry(rad, 1),
          leafMats[(Math.random() * leafMats.length) | 0]
        );
        lump.position.set(
          tip.x + U.rand(-3.5, 3.5) * scale,
          tip.y + U.rand(-2, 4) * scale,
          tip.z + U.rand(-3.5, 3.5) * scale
        );
        lump.scale.set(1 + Math.random() * 0.3, 0.62 + Math.random() * 0.24, 1 + Math.random() * 0.3);
        lump.rotation.y = Math.random() * TAU;
        lump.castShadow = true;
        lump.receiveShadow = true;
        g.add(lump);
      }
    }

    // A crown of smaller clumps at the very top, so the tree closes
    // overhead instead of ending in four separate arms.
    for (let i = 0; i < 3; i++) {
      const rad = (5 + Math.random() * 2.6) * scale;
      const lump = new THREE.Mesh(
        new THREE.IcosahedronGeometry(rad, 1),
        leafMats[i % leafMats.length]
      );
      lump.position.set(
        U.rand(-4, 4) * scale,
        (44 + i * 5 + Math.random() * 3) * scale,
        U.rand(-4, 4) * scale
      );
      lump.scale.set(1.1, 0.7, 1.1);
      lump.castShadow = true;
      g.add(lump);
    }
    return g;
  }

  function makeLamp() {
    const g = new THREE.Group();
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 2.2, 58, 10),
      std('#241d20', { surface: 'metal', repeat: [1, 2], roughness: 0.6 })
    );
    post.position.y = 29;
    post.castShadow = true;
    g.add(post);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(14, 1.8, 1.8), std('#2c2326', { surface: 'metal', repeat: [2, 1], roughness: 0.6 }));
    arm.position.set(6, 56, 0);
    g.add(arm);

    const cage = new THREE.Group();
    cage.position.set(12, 50, 0);
    const ironMat = std('#1d1714', { surface: 'metal', repeat: [1, 1], roughness: 0.5 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 12, 1.1), ironMat);
        bar.position.set(sx * 3.9, 0, sz * 3.9);
        bar.castShadow = true;
        cage.add(bar);
      }
    }
    for (const y of [-5.6, 5.6]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(9, 1.2, 9), ironMat);
      rim.position.y = y;
      rim.castShadow = true;
      cage.add(rim);
    }
    g.add(cage);

    const flame = new THREE.Mesh(
      new THREE.BoxGeometry(5.4, 7.5, 5.4),
      basic('#ffd28c')
    );
    flame.position.set(12, 50, 0);
    g.add(flame);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xffb45a, transparent: true,
      opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.position.set(12, 50, 0);
    glow.scale.set(90, 90, 1);
    g.add(glow);
    windowGlows.push({ sprite: glow, phase: U.rand(0, TAU), base: 0.55 });

    return g;
  }

  function makeWell() {
    const g = new THREE.Group();
    const stone = std('#2b2530', { surface: 'stone', repeat: [2, 1] });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(20, 22, 22, 20, 1, true), stone);
    ring.position.y = 11;
    ring.castShadow = true;
    ring.receiveShadow = true;
    g.add(ring);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(18, 32),
      std('#1c2a33', { metalness: 0.35, roughness: 0.04, envMapIntensity: 1.8, envMap: true })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 16;
    g.add(water);

    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(3, 46, 3), std('#2e2422', { surface: 'wood', repeat: [1, 2] }));
      post.position.set(sx * 17, 23, 0);
      post.castShadow = true;
      g.add(post);
    }
    const roof = new THREE.Mesh(gableRoofGeometry(52, 34, 14), std('#33272a', { surface: 'shingle', repeat: [1, 1] }));
    roof.position.y = 46;
    roof.castShadow = true;
    g.add(roof);
    return g;
  }

  function makeCart() {
    const g = new THREE.Group();
    const wood = std('#33251f', { surface: 'wood', repeat: [2, 1] });
    const bed = new THREE.Mesh(new THREE.BoxGeometry(34, 7, 18), wood);
    bed.position.y = 16;
    bed.castShadow = true;
    g.add(bed);
    const sides = new THREE.Mesh(new THREE.BoxGeometry(34, 10, 2), wood);
    sides.position.set(0, 22, 9);
    g.add(sides);
    const back = new THREE.Mesh(new THREE.BoxGeometry(34, 10, 2), wood);
    back.position.set(0, 22, -9);
    g.add(back);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 2.4, 18), std('#241b18', { surface: 'wood', repeat: [2, 1] }));
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(sx * 17, 9, sz * 10);
        wheel.castShadow = true;
        g.add(wheel);
      }
    }
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(30, 2.4, 2.4), wood);
    shaft.position.set(30, 12, 0);
    g.add(shaft);
    return g;
  }

  function buildVillage() {
    const shared = {
      stone: std('#839384', { surface: 'stone', repeat: [2, 1] }),
      timber: std('#68442e', { surface: 'wood', repeat: [1, 1] }),
      door: std('#91643b', { surface: 'wood', repeat: [1, 1] }),
      wall: AC.World.housePalette.map(p => std(p.wall, { surface: 'plaster', repeat: [2, 2], vertexColors: true })),
      roof: AC.World.housePalette.map(p => std(p.roof, { surface: 'shingle', repeat: [4, 3] })),
      window: basic('#ffffff', { map: windowTexture() }),
      windowDark: std('#0d0b12', { roughness: 0.16, metalness: 0.25, envMapIntensity: 1.3, envMap: true }),
    };

    for (const h of AC.World.houses) buildHouse(h, shared);

    for (const p of AC.World.props) {
      let obj = null;
      const gy = groundAt(p.x, p.y);
      if (p.type === 'tree') {
        obj = makeTree(p.scale || 1, p.species);
        // Sunk so the root flare is buried and the tree grows out of
        // the ground rather than resting on it.
        obj.position.set(p.x, gy - 1.5, p.y);
        obj.rotation.y = U.rand(0, TAU);
      } else if (p.type === 'lamp') {
        obj = makeLamp();
        obj.position.set(p.x, gy, p.y);
        obj.rotation.y = p.x < 0 ? 0 : Math.PI;
        // Every lamp is a pooled emitter; the pool gives real light to
        // the few nearest the pilgrim and the rest keep their glow
        // sprites, so the shader stays cheap while the village still
        // reads as lantern-lit.
        const src = makeSource('#ffa54e', 230, p.x + (p.x < 0 ? 12 : -12), 52 + gy, p.y);
        lampLights.push({ light: src, phase: U.rand(0, TAU), base: 0.45 });
      } else if (p.type === 'well') {
        obj = makeWell();
        obj.position.set(p.x, gy, p.y);
      } else if (p.type === 'cart') {
        obj = makeCart();
        obj.position.set(p.x, gy, p.y);
        obj.rotation.y = p.rot || 0;
      } else if (p.type === 'barrel') {
        obj = new THREE.Mesh(
          new THREE.CylinderGeometry(6, 6, 15, 14),
          std('#35261f', { surface: 'wood', repeat: [2, 1] })
        );
        obj.position.set(p.x, gy + 7.5, p.y);
        obj.castShadow = true;
        scene.add(obj);
      } else if (p.type === 'crate') {
        obj = new THREE.Mesh(
          new THREE.BoxGeometry(14, 14, 14),
          std('#3a2c22', { surface: 'wood', repeat: [1, 1] })
        );
        obj.position.set(p.x, gy + 7, p.y);
        obj.rotation.y = 0.4;
        obj.castShadow = true;
        scene.add(obj);
      } else if (p.type === 'rock') {
        obj = new THREE.Mesh(
          new THREE.IcosahedronGeometry(p.r, 1),
          std('#221c27', { surface: 'stone', repeat: [1, 1] })
        );
        obj.position.set(p.x, gy + p.r * 0.35, p.y);
        obj.scale.y = 0.62;
        obj.rotation.y = U.rand(0, TAU);
        obj.castShadow = true;
        obj.receiveShadow = true;
        scene.add(obj);
      } else if (p.type === 'grave') {
        obj = new THREE.Group();
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(11, 17, 3),
          std('#2c2631', { roughness: 1 })
        );
        slab.position.y = 8.5;
        slab.rotation.z = U.rand(-0.08, 0.08);
        slab.castShadow = true;
        obj.add(slab);
        // A headstone is set in the earth, not balanced on it.
        obj.position.set(p.x, gy - 2.2, p.y);
        obj.rotation.y = U.rand(-0.3, 0.3);
      }
      if (obj) {
        if (p.type === 'tree' || p.type === 'lamp' || p.type === 'well' ||
            p.type === 'cart' || p.type === 'barrel' || p.type === 'crate' ||
            p.type === 'rock' || p.type === 'grave') {
          scene.add(obj);
        }
      }
    }

    buildVillageFences();
    buildOpenWorld();
  }

  /* ─────────────────────── the open world ──────────────────────
     Waystones, merchant stalls, and the biome props that dress the
     nine named regions. Built once at load; they never move. */
  function buildOpenWorld() {
    const stoneMat = std('#2a2431', { surface: 'stone', repeat: [1, 3] });
    const stoneDark = std('#1b1622', { surface: 'stone', repeat: [2, 1] });
    const plankMat = std('#3a2c22', { surface: 'wood', repeat: [2, 1] });
    const clothMat = std('#5c3a34', { surface: 'cloth', repeat: [2, 2] });
    const rockMat = std('#829685', { surface: 'stone', repeat: [1, 1] });
    const boneMat = std('#b9b0a0', { surface: 'stone', repeat: [1, 1] });
    const reedMat = std('#63974e', { roughness: 1 });
    const emberMat = basic('#ff7a35', { transparent: true, opacity: 0.85 });

    /* ── waystones: a leaning slab with a rune that wakes when touched ── */
    for (const w of AC.World.waystones || []) {
      const g = new THREE.Group();

      // A tall pillar — waystones have to be visible from a long way off.
      const slab = new THREE.Mesh(new THREE.BoxGeometry(17, 104, 8), stoneMat);
      slab.position.y = 52;
      slab.rotation.z = 0.05;
      slab.rotation.x = 0.03;
      g.add(slab);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(18, 25, 11, 9), stoneDark);
      base.position.y = 5.5;
      g.add(base);

      // A capstone, so it reads as a marker rather than a post.
      const cap = new THREE.Mesh(new THREE.BoxGeometry(24, 7, 13), stoneDark);
      cap.position.y = 106;
      cap.rotation.z = 0.05;
      g.add(cap);

      // The rune — dark until the pilgrim has touched the stone. It is
      // cut into the face of the slab, so it is seen edge-on from most
      // angles; a ring alone would read as a floating halo.
      const rune = new THREE.Mesh(
        new THREE.RingGeometry(5, 8.5, 24),
        basic(w.accent || '#c9a45c', {
          transparent: true, opacity: 0.16, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      rune.position.set(0, 70, 4.6);
      g.add(rune);

      // Carved sigils running up the slab, so the marker has a face.
      const sigils = [];
      for (let i = 0; i < 5; i++) {
        const mark = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 9, 1.2),
          basic(w.accent || '#c9a45c', {
            transparent: true, opacity: 0.14, side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending, depthWrite: false,
          })
        );
        mark.position.set(0, 26 + i * 15, 4.4);
        g.add(mark);
        sigils.push(mark);
      }

      // A standing flame above the capstone, so the stone is a
      // landmark rather than a piece of scenery.
      const beacon = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: new THREE.Color(w.accent || '#c9a45c'),
        transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      beacon.position.set(0, 116, 0);
      beacon.scale.set(70, 70, 1);
      g.add(beacon);

      // The rune's glow is a pooled emitter, not a permanent light — nine
      // waystones would otherwise put nine lights in every shader.
      const wy = groundAt(w.x, w.y);
      const light = makeSource(w.accent || '#c9a45c', 300, w.x, 70 + wy, w.y);

      g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      g.position.set(w.x, wy, w.y);
      g.rotation.y = U.rand(0, TAU);
      scene.add(g);

      waystoneModels.push({ stone: w, rune, beacon, light, sigils, group: g, lit: false });
    }

    /* ── merchant stalls: a post-and-awning counter ── */
    for (const m of AC.World.MERCHANTS || []) {
      const g = new THREE.Group();
      const accent = m.accent || '#c9a45c';

      const counter = new THREE.Mesh(new THREE.BoxGeometry(46, 12, 22), plankMat);
      counter.position.y = 20;
      g.add(counter);

      // A shelf of wares on the counter — armour hangs, pots sit.
      for (let i = 0; i < 4; i++) {
        const ware = new THREE.Mesh(
          new THREE.BoxGeometry(4, 4 + U.rand(0, 4), 4),
          i % 2 ? stoneMat : clothMat
        );
        ware.position.set(-16 + i * 11, 24, U.rand(-5, 5));
        ware.rotation.y = U.rand(0, TAU);
        g.add(ware);
      }

      for (const sx of [-20, 20]) {
        for (const sz of [-8, 8]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(3.4, 42, 3.4), plankMat);
          post.position.set(sx, 21, sz);
          g.add(post);
        }
      }

      // The awning is cloth, not a roof — it should catch the lamplight
      // from below, so it is lit and slightly translucent.
      const awningMat = std('#6a4038', { surface: 'cloth', repeat: [3, 2], roughness: 0.95 });
      awningMat.emissive = new THREE.Color(accent);
      awningMat.emissiveIntensity = 0.16;
      const awning = new THREE.Mesh(new THREE.BoxGeometry(50, 1.6, 26), awningMat);
      awning.position.set(0, 44, 0);
      awning.rotation.x = -0.1;
      g.add(awning);

      // A valance strip along the front edge, striped.
      for (let i = 0; i < 5; i++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(9.4, 5, 1),
          i % 2 ? std('#5a332e', { roughness: 1 }) : std('#7a4a3c', { roughness: 1 })
        );
        stripe.position.set(-19 + i * 9.6, 41, 12);
        g.add(stripe);
      }

      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(2.6, 10, 8),
        basic(accent, { transparent: true, opacity: 0.9 })
      );
      lamp.position.set(0, 36, 0);
      g.add(lamp);

      // A hanging lantern under the awning, so the stall has a
      // recognisable silhouette from a distance.
      const lantern = new THREE.Mesh(
        new THREE.BoxGeometry(4.5, 6, 4.5),
        basic(accent, { transparent: true, opacity: 0.85 })
      );
      lantern.position.set(0, 36, 0);
      g.add(lantern);

      // The stall lamp is a pooled emitter. A second, weaker one washes
      // the counter from the pilgrim's side.
      const my = groundAt(m.x, m.y);
      const light = makeSource(accent, 260, m.x, 36 + my, m.y);
      const front = makeSource('#ffd2a0', 150, m.x, 30 + my, m.y + 34);

      g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      g.position.set(m.x, my, m.y);
      g.rotation.y = U.rand(-0.4, 0.4);
      scene.add(g);

      // The merchant themselves, standing behind the counter.
      const figure = makeHumanoid({
        cloak: '#4a382c',
        accent,
        eye: accent,
        skin: '#5a4a42',
        armor: false,
        emblem: false,
        x: m.x, y: m.y,
      });
      figure.root.position.set(m.x, groundAt(m.x, m.y - 26), m.y - 26);
      figure.root.rotation.y = Math.PI;
      scene.add(figure.root);

      merchantModels.push({ merchant: m, model: figure, lamp, light, group: g });
    }

    /* ── region props: each biome gets its own silhouette ── */
    for (const p of AC.World.regionProps || []) {
      let obj = null;
      const s = p.scale || 1;

      if (p.type === 'tree') {
        obj = makeTree(s, p.species);
      } else if (p.type === 'rock') {
        obj = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r, 1), rockMat);
        obj.position.y = p.r * 0.42;
        obj.scale.y = 0.62;
      } else if (p.type === 'grave') {
        obj = new THREE.Group();
        const slab = new THREE.Mesh(new THREE.BoxGeometry(9, 15, 3), rockMat);
        slab.position.y = 7.5;
        slab.rotation.z = U.rand(-0.1, 0.1);
        obj.add(slab);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(11, 3, 5), stoneMat);
        cap.position.y = 15;
        cap.rotation.z = slab.rotation.z;
        obj.add(cap);
      } else if (p.type === 'bone') {
        // A rib cage half-buried in the ash, with a skull beside it.
        obj = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const rib = new THREE.Mesh(
            new THREE.TorusGeometry(11 - i * 2.4, 1.2, 5, 12, Math.PI * 0.8), boneMat
          );
          rib.rotation.x = Math.PI / 2;
          rib.rotation.z = U.rand(-0.3, 0.3);
          rib.position.set(U.rand(-3, 3), 3 + i * 1.6, U.rand(-3, 3));
          rib.castShadow = true;
          obj.add(rib);
        }
        const spine = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.6, 34, 6), boneMat);
        spine.rotation.z = Math.PI / 2;
        spine.position.set(0, 2.5, 0);
        spine.castShadow = true;
        obj.add(spine);
        const skull = new THREE.Mesh(new THREE.SphereGeometry(4.2, 10, 8), boneMat);
        skull.position.set(4, 4, 13);
        skull.scale.set(1, 0.88, 1.35);
        skull.castShadow = true;
        obj.add(skull);
        const jaw = new THREE.Mesh(new THREE.BoxGeometry(5, 1.6, 6), boneMat);
        jaw.position.set(4, 1.2, 14);
        obj.add(jaw);
      } else if (p.type === 'reed') {
        obj = new THREE.Group();
        for (let i = 0; i < 5; i++) {
          const h = U.rand(16, 30);
          const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, h, 5), reedMat);
          stalk.position.set(U.rand(-6, 6), h / 2, U.rand(-6, 6));
          stalk.rotation.z = U.rand(-0.2, 0.2);
          obj.add(stalk);
        }
      } else if (p.type === 'stone') {
        // A standing menhir, half-swallowed by the ground.
        const h = U.rand(20, 40);
        obj = new THREE.Mesh(new THREE.CylinderGeometry(4, 7, h, 6), rockMat);
        obj.position.y = h / 2 - 3;
        obj.rotation.z = U.rand(-0.14, 0.14);
      } else if (p.type === 'obelisk') {
        obj = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 4, 56, 4), stoneDark);
        shaft.position.y = 28;
        obj.add(shaft);
        const glow = new THREE.Mesh(new THREE.OctahedronGeometry(3, 0), emberMat);
        glow.position.y = 58;
        obj.add(glow);
        obj.userData.spin = glow;
      } else if (p.type === 'emberrock') {
        obj = new THREE.Group();
        const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r, 0), rockMat);
        rock.position.y = p.r * 0.4;
        rock.scale.y = 0.6;
        obj.add(rock);
        const crack = new THREE.Mesh(new THREE.TorusGeometry(p.r * 0.8, 0.7, 4, 8, Math.PI), emberMat);
        crack.position.y = p.r * 0.5;
        crack.rotation.x = Math.PI / 2;
        obj.add(crack);
        obj.userData.spin = crack;
      }

      if (!obj) continue;
      obj.position.x = p.x;
      // Trees and stones are bedded into the earth; things that were
      // raised or built there are not.
      const bedded = p.type === 'tree' || p.type === 'rock' || p.type === 'bone' ||
        p.type === 'reed' || p.type === 'stone' || p.type === 'emberrock';
      obj.position.y = groundAt(p.x, p.y, bedded ? 2.2 : 0);
      obj.position.z = p.y;
      obj.rotation.y = U.rand(0, TAU);
      obj.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      scene.add(obj);
      regionModels.push({ prop: p, obj });
    }
  }

  /* Per-frame life for the open world: runes pulse, merchants breathe and
     turn toward the pilgrim, embers drift. */
  function updateOpenWorld(dt, time) {
    const game = gameRef;
    const p = game && game.player;

    for (const w of waystoneModels) {
      const lit = game && game.merchantGifts && game.merchantGifts.has(w.stone.id);
      if (lit && !w.lit) {
        w.lit = true;
        AC.Audio.click && AC.Audio.click();
      }
      const target = lit ? 0.85 : 0.3;
      w.rune.material.opacity += (target - w.rune.material.opacity) * Math.min(1, dt * 3);
      const pulse = 0.75 + Math.sin(time * 2 + w.stone.index) * 0.25;
      w.rune.material.opacity *= pulse;
      w.rune.rotation.z += dt * (lit ? 0.9 : 0.25);
      w.light.intensity += ((lit ? 0.55 : 0) - w.light.intensity) * Math.min(1, dt * 3);
      // The carved sigils brighten with the rune, so the whole face of
      // the stone wakes when it is restored.
      for (const sig of w.sigils) {
        sig.material.opacity = (lit ? 0.7 : 0.2) * pulse;
      }
      if (w.beacon) {
        w.beacon.material.opacity = (lit ? 0.85 : 0.5) * pulse;
        w.beacon.position.y = 116 + Math.sin(time * 1.6 + w.stone.index) * 3;
        w.beacon.scale.setScalar(70 * (lit ? 1.15 : 1));
      }
    }

    for (const m of merchantModels) {
      const model = m.model;
      if (p) {
        const d = U.dist(p.x, p.y, m.merchant.x, m.merchant.y);
        if (d < 300) {
          const want = Math.PI / 2 - Math.atan2(p.y - m.merchant.y, p.x - m.merchant.x);
          let turn = want - model.root.rotation.y;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          model.root.rotation.y += turn * Math.min(1, dt * 2.6);
        }
      }
      // A slow idle: weight shift, a breath, a hand on the counter.
      model.inner.position.y = -16 + Math.sin(time * 1.4 + m.merchant.x * 0.01) * 0.35;
      model.inner.rotation.y = Math.sin(time * 0.6 + m.merchant.y * 0.013) * 0.12;
      model.head.rotation.y = Math.sin(time * 0.9 + m.merchant.x * 0.02) * 0.14;
      model.armR.rotation.x = 0.35 + Math.sin(time * 1.1 + m.merchant.y * 0.01) * 0.06;
      if (model.elbowR) model.elbowR.rotation.x = -0.75;
      model.armL.rotation.x = 0.2;
      if (model.elbowL) model.elbowL.rotation.x = -0.5;

      const flick = 0.8 + Math.sin(time * 6.1 + m.merchant.x * 0.07) * 0.12
        + Math.sin(time * 13.7 + m.merchant.y * 0.05) * 0.06;
      m.lamp.material.opacity = 0.55 + flick * 0.4;
      m.light.intensity = 0.5 * flick;
    }

    for (const r of regionModels) {
      if (r.obj.userData.spin) r.obj.userData.spin.rotation.y += dt * 0.6;
    }
  }

  /* A tuft of dead grass: three crossed quads, each carrying a
     painted clump of blades. Alpha-tested, so the blades have edges
     and the quad behind them never shows as a solid shape.

     three.js reads an alphaMap from the GREEN channel, not the alpha
     channel, so the colour map and the mask are painted separately:
     the mask is white where a blade is and black where there is
     nothing. */
  let cachedGrassMaps = null;
  function grassTuftMaps() {
    if (cachedGrassMaps) return cachedGrassMaps;
    const S = 128;
    const cc = document.createElement('canvas');
    cc.width = S; cc.height = S;
    const ac = document.createElement('canvas');
    ac.width = S; ac.height = S;
    const cg = cc.getContext('2d');
    const ag = ac.getContext('2d');
    cg.clearRect(0, 0, S, S);
    ag.fillStyle = '#000';
    ag.fillRect(0, 0, S, S);

    /* Draw each blade twice — once into the colour map, once into the
       mask — so the two can never disagree about where the blade is. */
    const blades = 13;
    for (let i = 0; i < blades; i++) {
      const x0 = 12 + Math.random() * 104;
      const lean = (Math.random() - 0.5) * 46;
      const h = 46 + Math.random() * 72;
      const w = 1.6 + Math.random() * 3.2;
      const shade = Math.random();
      const r = 78 + shade * 96 | 0;
      const gg = 74 + shade * 88 | 0;
      const b = 44 + shade * 58 | 0;
      const path = (ctx) => {
        ctx.beginPath();
        ctx.moveTo(x0 - w, S);
        ctx.quadraticCurveTo(x0 - w * 0.5 + lean * 0.5, S - h * 0.6, x0 + lean, S - h);
        ctx.quadraticCurveTo(x0 + w * 0.5 + lean * 0.5, S - h * 0.6, x0 + w, S);
        ctx.closePath();
      };
      cg.fillStyle = `rgb(${r},${gg},${b})`;
      path(cg);
      cg.fill();
      // A darker root, so the blade fades into the ground.
      cg.fillStyle = 'rgba(40,34,24,.55)';
      path(cg);
      cg.save();
      cg.beginPath();
      cg.rect(0, S - h * 0.34, S, h * 0.34);
      cg.clip();
      path(cg);
      cg.fill();
      cg.restore();

      ag.fillStyle = '#fff';
      path(ag);
      ag.fill();
    }

    const map = new THREE.CanvasTexture(cc);
    map.encoding = THREE.sRGBEncoding;
    map.anisotropy = 4;
    const alphaMap = new THREE.CanvasTexture(ac);
    alphaMap.anisotropy = 4;
    cachedGrassMaps = { map, alphaMap };
    return cachedGrassMaps;
  }

  function makeGrassTuftGeometry() {
    const pos = [], uv = [], idx = [];
    const layers = 3;
    for (let l = 0; l < layers; l++) {
      const a = (l / layers) * Math.PI;
      const dx = Math.cos(a), dz = Math.sin(a);
      const base = l * 4;
      // two crossed quads per layer
      for (let q = 0; q < 2; q++) {
        const b = base + q * 4;
        pos.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz);
        uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /* ─────────────────────── ground clutter ─────────────────────
     A painted ground plane reads as a painted ground plane, however
     good the texture is: at walking distance the eye wants things
     lying on the earth — stones, bones, tufts of dead grass, ash.
     A painted ground plane reads as a painted ground plane, however
     good the texture is: at walking distance the eye wants things
     lying on the earth — stones, bones, tufts of dead grass, ash.

     The world is 9600 units across, so the clutter cannot all exist at
     once. Instead a fixed pool of instances is kept around the
     pilgrim: when one falls too far behind it is teleported to a new
     spot ahead and re-scaled. The pool never changes size, so the
     draw call count is constant and there is no hitching. */
  const CLUTTER_COUNT = 320;
  let clutterGroup = null;
  let clutterKinds = [];

  function buildClutter() {
    const group = new THREE.Group();
    group.renderOrder = 0;
    scene.add(group);
    clutterGroup = group;

    const stoneGeo = new THREE.DodecahedronGeometry(1, 0);
    const boneGeo = new THREE.CapsuleGeometry(0.5, 5, 3, 6);
    const tuftGeo = makeGrassTuftGeometry();

    const stoneMat = std('#3b3330', { surface: 'stone', repeat: [1, 1], roughness: 1 });
    const boneMat = std('#8f8878', { surface: 'stone', repeat: [1, 1], roughness: 0.95 });
    const grassMaps = grassTuftMaps();
    const tuftMat = std('#ffffff', {
      roughness: 1, side: THREE.DoubleSide, alphaTest: 0.45,
      alphaMap: grassMaps.alphaMap,
    });
    tuftMat.map = grassMaps.map;

    const mk = (geo, mat, count) => {
      const inst = new THREE.InstancedMesh(geo, mat, count);
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(inst);
      return inst;
    };

    const stones = mk(stoneGeo, stoneMat, 150);
    const bones = mk(boneGeo, boneMat, 60);
    const tufts = mk(tuftGeo, tuftMat, 110);
    clutterKinds = [
      { inst: stones, n: 150, kind: 'stone' },
      { inst: bones, n: 60, kind: 'bone' },
      { inst: tufts, n: 110, kind: 'tuft' },
    ];

    // Seed every instance somewhere around the origin; the update
    // pass will re-place them as the pilgrim moves.
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (const k of clutterKinds) {
      for (let i = 0; i < k.n; i++) {
        const cx = (Math.random() - 0.5) * 900;
        const cz = (Math.random() - 0.5) * 900;
        v.set(cx, groundAt(cx, cz), cz);
        e.set(0, Math.random() * TAU, 0);
        q.setFromEuler(e);
        s.setScalar(1);
        m.compose(v, q, s);
        k.inst.setMatrixAt(i, m);
      }
      k.inst.instanceMatrix.needsUpdate = true;
    }
  }

  /* Re-place one piece of clutter at a fresh spot near the pilgrim. */
  const _clMatrix = new THREE.Matrix4();
  const _clQuat = new THREE.Quaternion();
  const _clEuler = new THREE.Euler();
  const _clVec = new THREE.Vector3();
  const _clScale = new THREE.Vector3();

  function scatterClutter(k, i, px, pz) {
    // Push it out in a ring around the pilgrim, avoiding the spot they
    // are standing on, so the ground under them is never littered.
    let x = 0, z = 0;
    for (let tries = 0; tries < 6; tries++) {
      const a = Math.random() * TAU;
      const r = 60 + Math.random() * 620;
      x = px + Math.cos(a) * r;
      z = pz + Math.sin(a) * r;
      if (Math.hypot(x - px, z - pz) > 70) break;
    }
    _clVec.set(x, 0, z);
    _clEuler.set(0, Math.random() * TAU, 0);
    _clQuat.setFromEuler(_clEuler);
    const gy = groundAt(x, z);
    if (k.kind === 'stone') {
      _clScale.set(
        1.6 + Math.random() * 4.2,
        (1.6 + Math.random() * 4.2) * (0.4 + Math.random() * 0.4),
        1.6 + Math.random() * 4.2
      );
      _clVec.y = gy + _clScale.y * 0.4;
      _clEuler.set(Math.random() * 0.5, Math.random() * TAU, Math.random() * 0.5);
      _clQuat.setFromEuler(_clEuler);
    } else if (k.kind === 'bone') {
      _clScale.setScalar(0.7 + Math.random() * 1.5);
      _clVec.y = gy + 0.7;
      _clEuler.set(Math.PI / 2 + (Math.random() - 0.5) * 0.4, Math.random() * TAU, 0);
      _clQuat.setFromEuler(_clEuler);
    } else {
      // The tuft geometry is a unit-height cluster of crossed quads.
      const w = 3.2 + Math.random() * 4.4;
      const h = 5 + Math.random() * 7;
      _clScale.set(w, h, w);
      _clVec.y = gy;
      _clEuler.set(0, Math.random() * TAU, 0);
      _clQuat.setFromEuler(_clEuler);
    }
    _clMatrix.compose(_clVec, _clQuat, _clScale);
    k.inst.setMatrixAt(i, _clMatrix);
  }

  function updateClutter(px, pz) {
    if (!clutterGroup) return;
    for (const k of clutterKinds) {
      const arr = k.inst.instanceMatrix.array;
      let dirty = false;
      for (let i = 0; i < k.n; i++) {
        const o = i * 16;
        const dx = arr[o + 12] - px;
        const dz = arr[o + 14] - pz;
        // beyond the scatter radius, or too close, means re-place it
        if (dx * dx + dz * dz > 700 * 700 || dx * dx + dz * dz < 36 * 36) {
          scatterClutter(k, i, px, pz);
          dirty = true;
        }
      }
      if (dirty) k.inst.instanceMatrix.needsUpdate = true;
    }
  }

  function buildVillageFences() {
    const fenceMat = std('#2a201d', { roughness: 1 });
    const road = AC.World.road;
    const xs = [road.x - road.width / 2 - 14, road.x + road.width / 2 + 14];
    for (const x of xs) {
      let lastY = null;
      for (let y = 900; y <= 1810; y += 46) {
        // gap in front of each lane of houses
        const nearHouse = AC.World.houses.some((h) => Math.abs(h.y - y) < 22);
        if (nearHouse) { lastY = null; continue; }

        const post = new THREE.Mesh(new THREE.BoxGeometry(3.2, 22, 3.2), fenceMat);
        post.position.set(x, 11, y);
        post.castShadow = true;
        scene.add(post);

        if (lastY !== null) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 46), fenceMat);
          rail.position.set(x, 15, y - 23);
          scene.add(rail);
        }
        lastY = y;
      }
    }
  }

  /* ───────────────────────── the portal ───────────────────── */

  function portalTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    const cx = 128, cy = 128;

    const core = g.createRadialGradient(cx, cy, 4, cx, cy, 126);
    core.addColorStop(0, 'rgba(255,246,220,.95)');
    core.addColorStop(0.18, 'rgba(255,214,140,.85)');
    core.addColorStop(0.48, 'rgba(230,150,70,.42)');
    core.addColorStop(0.78, 'rgba(120,80,180,.18)');
    core.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = core;
    g.beginPath();
    g.arc(cx, cy, 126, 0, TAU);
    g.fill();

    // spiral wisps
    g.lineCap = 'round';
    for (let k = 0; k < 7; k++) {
      const rad = 30 + k * 12;
      g.beginPath();
      for (let i = 0; i <= 60; i++) {
        const a = (i / 60) * TAU + k * 0.9;
        const rr = rad + Math.sin(i * 0.4 + k) * 8;
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = `rgba(255,226,170,${0.05 + (7 - k) * 0.012})`;
      g.lineWidth = 2.2;
      g.stroke();
    }

    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function buildPortal() {
    const p = AC.World.portal;
    portalGroup = new THREE.Group();
    portalGroup.position.set(p.x, 0, p.y);
    scene.add(portalGroup);

    const stone = std('#2b2431', { roughness: 0.94 });
    const gold = std('#c9a45c', {
      emissive: '#6b4b18', emissiveIntensity: 0.7, metalness: 0.55, roughness: 0.45,
    });

    // standing stones
    for (const s of AC.World.portalStones) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.82, s.r, s.h, 6), stone);
      col.position.set(s.x - p.x, s.h / 2, s.y - p.y);
      col.rotation.y = U.rand(0, TAU);
      col.castShadow = true;
      col.receiveShadow = true;
      portalGroup.add(col);

      const foot = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 1.2, s.r * 1.45, 12, 7), stone);
      foot.position.set(s.x - p.x, 6, s.y - p.y);
      foot.castShadow = true;
      portalGroup.add(foot);

      for (const y of [s.h * 0.35, s.h * 0.72]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(s.r * 0.86, 0.9, 5, 20), gold);
        band.rotation.x = Math.PI / 2;
        band.position.set(s.x - p.x, y, s.y - p.y);
        portalGroup.add(band);
      }
    }

    // arch over the threshold
    const arch = new THREE.Mesh(new THREE.TorusGeometry(58, 7, 8, 36, Math.PI), stone);
    arch.position.y = 132;
    arch.castShadow = true;
    portalGroup.add(arch);

    const archTrim = new THREE.Mesh(new THREE.TorusGeometry(50, 1.6, 5, 40, Math.PI), gold);
    archTrim.position.set(0, 132, 0);
    portalGroup.add(archTrim);

    // the shimmering threshold itself
    const ptex = portalTexture();
    const discMat = new THREE.MeshBasicMaterial({
      map: ptex,
      color: 0xffe0ad,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    portalDisc = new THREE.Mesh(new THREE.CircleGeometry(52, 48), discMat);
    portalDisc.position.y = 70;
    portalGroup.add(portalDisc);

    const backMat = discMat.clone();
    backMat.opacity = 0.34;
    backMat.color.setHex(0xc9a45c);
    portalDiscBack = new THREE.Mesh(new THREE.CircleGeometry(45, 40), backMat);
    portalDiscBack.position.set(0, 70, -3);
    portalDiscBack.rotation.z = 0.6;
    portalGroup.add(portalDiscBack);

    portalRing = new THREE.Mesh(
      new THREE.TorusGeometry(55, 2.2, 6, 48),
      basic('#ffd79a', {
        transparent: true, opacity: 0.75,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    portalRing.position.y = 70;
    portalGroup.add(portalRing);

    portalLight = makeSource('#ffb45a', 520, p.x, 84, p.y + 10);

    // thin beacon, visible from the village start
    portalBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(3, 16, 520, 10, 1, true),
      basic('#ffd08a', {
        transparent: true, opacity: 0.055,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      })
    );
    portalBeacon.position.y = 280;
    portalGroup.add(portalBeacon);

    // slow orbiting motes
    portalMotes = [];
    for (let i = 0; i < 9; i++) {
      const mote = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: i % 3 ? 0xffd08a : 0xa48cd8,
        transparent: true, opacity: 0.75,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      mote.scale.set(13, 13, 1);
      portalGroup.add(mote);
      portalMotes.push({ sprite: mote, a: U.rand(0, TAU), r: U.rand(48, 86), y: U.rand(20, 126), speed: U.rand(0.35, 0.9) });
    }
  }

  /* ─────────────────── sky, mountains, guide ──────────────── */

  function buildSky() {
    skyCanvas = document.createElement('canvas');
    skyCanvas.width = 32;
    skyCanvas.height = 512;
    skyCtx = skyCanvas.getContext('2d');

    /* The dome carries the visible sky. It is an open hemisphere
       sitting on the horizon, so its texture can run from the haze
       at the bottom to the zenith at the top without wrapping. */
    domeCanvas = document.createElement('canvas');
    domeCanvas.width = 64;
    domeCanvas.height = 256;
    domeCtx = domeCanvas.getContext('2d');

    paintSky();

    skyTexture = new THREE.CanvasTexture(skyCanvas);
    skyTexture.encoding = THREE.sRGBEncoding;
    skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(4200, 32, 20),
      new THREE.MeshBasicMaterial({
        map: skyTexture, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      })
    );
    skyMesh.renderOrder = -10;
    scene.add(skyMesh);

    domeTexture = new THREE.CanvasTexture(domeCanvas);
    domeTexture.encoding = THREE.sRGBEncoding;
    skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(4000, 48, 24, 0, TAU, 0, Math.PI * 0.5),
      new THREE.MeshBasicMaterial({
        map: domeTexture, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      })
    );
    skyDome.renderOrder = -9;
    scene.add(skyDome);

    /* The sun: a bright disc and a corona, faded in by daylight.

       The corona is a big additive glow, and a big additive glow
       whitewashes the sky it sits in — a 980-unit blob of pure white
       at full strength is a hole in the picture, not a sun. It is
       kept small and weak, and the DISC carries the reading. */
    sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xffc98a, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    sunSprite.scale.set(560, 560, 1);
    scene.add(sunSprite);

    sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sunTexture(), transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false,
    }));
    sunDisc.scale.set(190, 190, 1);
    scene.add(sunDisc);

    // A cold dusting of stars above the ash.
    const count = 1400;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const y = Math.pow(Math.random(), 0.7);
      const r = 3650 + Math.random() * 380;
      const h = Math.sqrt(1 - y * y);
      pos[i * 3] = Math.cos(a) * h * r;
      pos[i * 3 + 1] = y * r;
      pos[i * 3 + 2] = Math.sin(a) * h * r;

      color.setHSL(0.58 + Math.random() * 0.12, 0.25 + Math.random() * 0.3, 0.62 + Math.random() * 0.3);
      col[i * 3] = color.r;
      col[i * 3 + 1] = color.g;
      col[i * 3 + 2] = color.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    starPoints = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 7,
      map: glowTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      sizeAttenuation: true,
      alphaTest: 0.01,
    }));
    starPoints.frustumCulled = false;
    starPoints.renderOrder = -9;
    scene.add(starPoints);

    // A pale moon behind the far ridge: soft halo plus a hard disc.
    moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xbfc9e8,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }));
    moonSprite.position.set(-1500, 1850, -2400);
    moonSprite.scale.set(620, 620, 1);
    scene.add(moonSprite);

    moonDisc = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTexture(),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    }));
    moonDisc.position.copy(moonSprite.position);
    moonDisc.scale.set(165, 165, 1);
    scene.add(moonDisc);
  }

  function buildMountains() {
    const list = AC.World.mountains;
    if (!list || !list.length) return;

    // A ridge noise shared by every peak variant: sinuous flanking so the
    // skyline reads as rock rather than a row of cones.
    function ridge(angle, t, seed) {
      return 0.22 * Math.sin(angle * 5 + seed * 1.7) +
        0.13 * Math.sin(angle * 11 - seed * 0.9) +
        0.07 * Math.sin(angle * 19 + t * 5.5 + seed * 2.3) +
        0.05 * Math.sin(t * 9 + angle * 2 + seed * 3.1);
    }

    function mountainGeometry(seed, snowLine) {
      const geo = new THREE.ConeGeometry(1, 1, 26, 12, false);
      geo.translate(0, 0.5, 0);
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const t = U.clamp(v.y, 0, 1);
        const a = Math.atan2(v.z, v.x);
        const radius = 1 + ridge(a, t, seed) * (0.35 + 0.65 * (1 - t));
        v.x *= radius;
        v.z *= radius;
        v.y += Math.sin(a * 7 + seed) * 0.03 * (1 - t);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      geo.computeVertexNormals();

      const colors = new Float32Array(pos.count * 3);
      const rock = new THREE.Color('#426342');
      const rockHi = new THREE.Color('#82958f');
      const snow = new THREE.Color('#edf7fb');
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const a = Math.atan2(pos.getZ(i), pos.getX(i));
        const line = snowLine + 0.055 * Math.sin(a * 3 + seed) + 0.03 * Math.sin(a * 9 - seed * 2);
        let t = U.clamp((y - line) / 0.12, 0, 1);
        const s = t * t * (3 - 2 * t);
        c.copy(rock).lerp(rockHi, U.clamp(y * 1.35, 0, 1)).lerp(snow, s);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return geo;
    }

    // Group peaks by how much of each is snow-capped, then instance each
    // variant so every mountain has its own silhouette.
    const snowLines = [0.71, 0.79, 0.86];
    const buckets = [[], [], []];
    list.forEach((m) => {
      const target = 1 - (m.cap || 0.16);
      let best = 0, bestD = Infinity;
      snowLines.forEach((s, k) => {
        const d = Math.abs(s - target);
        if (d < bestD) { bestD = d; best = k; }
      });
      buckets[best].push(m);
    });

    const rockDetail = mapsFor('stone', 5, 4);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 1, metalness: 0,
      vertexColors: true,
      map: rockDetail.map,
      normalMap: rockDetail.normalMap,
      roughnessMap: rockDetail.roughnessMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      envMapIntensity: 0.25,
    });

    const group = new THREE.Group();
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();

    buckets.forEach((bucket, k) => {
      if (!bucket.length) return;
      const geo = mountainGeometry(k + 2, snowLines[k]);
      const inst = new THREE.InstancedMesh(geo, rockMat, bucket.length);
      inst.frustumCulled = false;
      inst.receiveShadow = false;
      bucket.forEach((m, i) => {
        euler.set(m.tilt, m.rot, m.tilt * 0.6);
        quat.setFromEuler(euler);
        pos.set(m.x, 0, m.y);
        scl.set(m.r, m.h, m.r);
        matrix.compose(pos, quat, scl);
        inst.setMatrixAt(i, matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    });

    mountainRock = group;
    mountainSnow = null;
    scene.add(group);
  }

  function buildGuide() {
    const gd = AC.World.guide;
    if (!gd) return;

    guideModel = makeHumanoid({
      accent: '#c9a45c',
      eye: '#ffe2a0',
      cloak: '#3a2f22',
      skin: '#6b5a4a',
      armor: false,
      emblem: true,
    });
    guideModel.isPlayer = false;
    guideModel.root.position.set(gd.x, groundAt(gd.x, gd.y), gd.y);
    scene.add(guideModel.root);

    // consecrated ring at her feet
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(20, 24, 40),
      basic('#c9a45c', {
        transparent: true, opacity: 0.24,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.5;
    guideModel.root.add(ring);

    // staff
    const staff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.3, 66, 12),
      std('#5b472c', { surface: 'wood', repeat: [1, 3] })
    );
    staff.position.set(8, 33, 2);
    staff.rotation.z = 0.07;
    staff.castShadow = true;
    guideModel.root.add(staff);

    // lantern orb hanging at the staff's head
    guideLantern = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.4, 1),
      basic('#ffe2a0', {
        transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    guideLantern.position.set(9.6, 66, 2);
    guideModel.root.add(guideLantern);

    // floating waypoint diamond
    guideMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(3.2, 0),
      basic('#ffe2a0', {
        transparent: true, opacity: 0.7,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    guideMarker.position.set(0, 80, 0);
    guideModel.root.add(guideMarker);

    guideLight = makeSource('#ffd08a', 170, gd.x + 9.6, 62, gd.y + 2);
  }

  /** The village folk: hooded figures with a floating waypoint each. */
  function buildNPCs() {
    npcModels = [];
    for (const npc of AC.World.npcs || []) {
      const model = makeHumanoid({
        accent: npc.accent,
        eye: npc.accent,
        cloak: npc.cloak,
        armor: false,
        emblem: true,
      });
      model.isPlayer = false;
      model.root.position.set(npc.x, groundAt(npc.x, npc.y), npc.y);
      scene.add(model.root);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(17, 21, 40),
        basic(npc.accent, {
          transparent: true, opacity: 0.26,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.5;
      model.root.add(ring);

      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(2.8, 0),
        basic(npc.accent, {
          transparent: true, opacity: 0.7,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      marker.position.y = 76;
      model.root.add(marker);
      model.marker = marker;
      model.accent = npc.accent;

      npcModels.push({ npc, model });
    }
  }

  function makeTitleSword() {
    const g = new THREE.Group();
    g.position.set(0, 0, 130);
    const steel = std('#c8c0c8', { metalness: 0.8, roughness: 0.32 });
    const gold = std('#c9a45c', { metalness: 0.7, roughness: 0.35, emissive: '#3a2a10', emissiveIntensity: 0.5 });
    const dark = std('#241d2c');

    const titleBladeGeo = bladeGeometry(14, 4, 190);
    titleBladeGeo.rotateZ(-Math.PI / 2);
    titleBladeGeo.rotateX(-Math.PI / 2);
    const blade = new THREE.Mesh(titleBladeGeo, steel);
    blade.position.y = 112;
    blade.castShadow = true;
    g.add(blade);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(66, 9, 10), gold);
    guard.position.y = 18;
    guard.castShadow = true;
    g.add(guard);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 40, 16), dark);
    grip.position.y = -10;
    grip.castShadow = true;
    g.add(grip);
    const pommel = new THREE.Mesh(new THREE.IcosahedronGeometry(7, 0), gold);
    pommel.position.y = -32;
    g.add(pommel);

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(46, 52, 48),
      basic('#c9a45c', { transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 1;
    g.add(halo);

    const light = makeSource('#ffc36a', 500, 0, 100, 130);
    return g;
  }

  /* ────────────────────── atmosphere ─────────────────────── */

  function buildEmbers() {
    emberPos = new Float32Array(MAX_EMBERS * 3);
    emberData = new Float32Array(MAX_EMBERS * 2);
    const colors = new Float32Array(MAX_EMBERS * 3);
    for (let i = 0; i < MAX_EMBERS; i++) {
      emberPos[i * 3] = U.rand(-800, 800);
      emberPos[i * 3 + 1] = U.rand(0, 250);
      emberPos[i * 3 + 2] = U.rand(-800, 800);
      emberData[i * 2] = U.rand(6, 26);
      emberData[i * 2 + 1] = U.rand(-6, 6);
      if (Math.random() < 0.55) {
        colors[i * 3] = 1.0; colors[i * 3 + 1] = 0.62; colors[i * 3 + 2] = 0.3;
      } else {
        colors[i * 3] = 0.6; colors[i * 3 + 1] = 0.58; colors[i * 3 + 2] = 0.68;
      }
    }
    emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    emberGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 3.4,
      map: glowTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      alphaTest: 0.01,
    });
    emberPoints = new THREE.Points(emberGeo, mat);
    emberPoints.frustumCulled = false;
    scene.add(emberPoints);
  }

  function buildParticleSystem() {
    particlePos = new Float32Array(MAX_PARTICLES * 3);
    particleCol = new Float32Array(MAX_PARTICLES * 3);
    particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(particleCol, 3));
    particleGeo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: 6,
      map: glowTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      alphaTest: 0.01,
    });
    particlePoints = new THREE.Points(particleGeo, mat);
    particlePoints.frustumCulled = false;
    scene.add(particlePoints);
  }

  function updateEmbers(dt, game) {
    if (!emberPoints) return;
    const px = game && game.player ? game.player.x : 0;
    const pz = game && game.player ? game.player.y : 0;
    for (let i = 0; i < MAX_EMBERS; i++) {
      let x = emberPos[i * 3];
      let y = emberPos[i * 3 + 1];
      let z = emberPos[i * 3 + 2];
      y += emberData[i * 2] * dt;
      x += Math.sin(time * 0.6 + i) * emberData[i * 2 + 1] * dt;
      if (y > 270) {
        y = U.rand(0, 12);
        x = px + U.rand(-520, 520);
        z = pz + U.rand(-520, 520);
        if (Math.hypot(x, z) > 880) {
          x = px + U.rand(-500, 500);
          z = pz + U.rand(-500, 500);
        }
      }
      emberPos[i * 3] = x;
      emberPos[i * 3 + 1] = y;
      emberPos[i * 3 + 2] = z;
    }
    emberGeo.attributes.position.needsUpdate = true;
  }

  function updateParticles(game) {
    if (!particlePoints) return;
    const list = game.particles;
    const n = Math.min(list.length, MAX_PARTICLES);
    const start = list.length > MAX_PARTICLES ? list.length - MAX_PARTICLES : 0;
    playerColor.set('#ffffff');
    for (let i = 0; i < n; i++) {
      const p = list[start + i];
      particlePos[i * 3] = p.x;
      particlePos[i * 3 + 1] = 7 + (i % 6) * 2.6;
      particlePos[i * 3 + 2] = p.y;
      const a = U.clamp(p.life / p.maxLife, 0, 1);
      playerColor.set(p.color);
      particleCol[i * 3] = playerColor.r * a;
      particleCol[i * 3 + 1] = playerColor.g * a;
      particleCol[i * 3 + 2] = playerColor.b * a;
    }
    particleGeo.setDrawRange(0, n);
    particleGeo.attributes.position.needsUpdate = true;
    particleGeo.attributes.color.needsUpdate = true;
  }

  /* ───────────────────── character models ────────────────── */

  function makePalette(opts) {
    const accent = opts.accent || '#c9a45c';
    const cloak = opts.cloak || '#2c2438';
    return {
      accentHex: accent,
      cloth: std(cloak, { surface: 'cloth', repeat: [2, 2] }),
      clothDark: std(U.shade(cloak, -0.32), { surface: 'cloth', repeat: [2, 2] }),
      accent: std(accent, { emissive: accent, emissiveIntensity: 0.25, metalness: 0.35, roughness: 0.42, envMapIntensity: 0.9 }),
      gold: std('#c9a45c', { metalness: 0.85, roughness: 0.3, emissive: '#3a2a10', emissiveIntensity: 0.55, envMapIntensity: 1.2 }),
      steel: std('#c3bcc6', { metalness: 0.92, roughness: 0.22, envMapIntensity: 1.3 }),
      darkSteel: std('#595264', { metalness: 0.7, roughness: 0.4, surface: 'metal', repeat: [2, 1], envMapIntensity: 0.9 }),
      skin: std(opts.skin || '#4a4050', { roughness: 0.92, envMapIntensity: 0.25 }),
      /* Hair, for beards and manes. Without it the beard is the same
         grey-white on every race, and a dwarf's beard reads as a
         pilgrim's. */
      hair: std(opts.hair || '#3a2b22', { roughness: 0.95, envMapIntensity: 0.2 }),
      // the inside of a hood: no light reaches it
      void: std('#07060a', { roughness: 1, envMapIntensity: 0 }),
      // Hide for boots, belts and straps. Without it every figure is
      // cloth and metal, and reads as a mannequin in a costume.
      leather: std(opts.leather || '#4a3626', { surface: 'leather', repeat: [2, 2], roughness: 0.78, envMapIntensity: 0.35 }),
      leatherDark: std(opts.leatherDark || '#2c1f16', { surface: 'leather', repeat: [2, 2], roughness: 0.84, envMapIntensity: 0.3 }),
      eye: basic(opts.eye || accent),
      glow: basic(accent, {
        transparent: true, opacity: 0.6,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    };
  }

  /** A blade with real bevels instead of a flat box, so edges catch light. */
  function bladeGeometry(width, thickness, length) {
    const hw = width / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(hw, 0);
    shape.lineTo(hw, length * 0.86);
    shape.quadraticCurveTo(hw * 0.72, length * 0.96, 0, length);
    shape.quadraticCurveTo(-hw * 0.72, length * 0.96, -hw, length * 0.86);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: thickness * 0.4,
      bevelSize: Math.min(width * 0.18, thickness * 0.9),
      bevelSegments: 2,
      curveSegments: 8,
      steps: 1,
    });
    geo.translate(0, 0, -thickness / 2);
    geo.rotateZ(-Math.PI / 2);
    geo.rotateY(Math.PI / 2);
    geo.rotateY(Math.PI);
    geo.translate(0, 0, -length / 2);
    geo.computeVertexNormals();
    return geo;
  }

  function makeWeapon(kind, pal) {
    const g = new THREE.Group();

    /* The two hands can trade what they hold, so a single builder has
       to be able to make every armament. The short off-hand things
       are built by makeSecondary and grafted in here. */
    if (AC.DATA.SECONDARIES_BY_ID && AC.DATA.SECONDARIES_BY_ID[kind]) {
      const off = makeSecondary(kind, pal);
      for (const child of off.children.slice()) {
        off.remove(child);
        g.add(child);
      }
      return g;
    }

    if (kind === 'longsword' || kind === 'greatsword') {
      const big = kind === 'greatsword';
      /* The world is twenty units to the metre, and the pilgrim is
         about two metres tall. A longsword is therefore around
         twenty-four units of blade and a greatsword around thirty —
         anything longer was a longsword the size of a telegraph pole
         that dragged on the ground behind the pilgrim. */
      const len = big ? 22 : 15;
      const h = big ? 5.0 : 3.4;
      const w = big ? 1.9 : 1.15;

      addMesh(g, new THREE.BoxGeometry(1.6, 1.6, 7), pal.darkSteel, 0, 0, 3);
      addMesh(g, new THREE.BoxGeometry(big ? 11 : 8.6, 1.3, 1.5), pal.gold, 0, 0, 6.9);
      addMesh(g, bladeGeometry(h, w, len), pal.steel, 0, 0, 7.6 + len / 2);
      addMesh(g, new THREE.IcosahedronGeometry(1.7, 1), pal.gold, 0, 0, -0.5);
    }

    else if (kind === 'spear') {
      /* A spear is about two and a half metres: a fifty-unit shaft
         and a short head. */
      addMesh(g, new THREE.CylinderGeometry(0.85, 0.85, 52, 12), pal.darkSteel, 0, 0, 28).rotation.x = Math.PI / 2;
      addMesh(g, new THREE.CylinderGeometry(2.6, 1.1, 15, 12), pal.steel, 0, 0, 61).rotation.x = Math.PI / 2;
      addMesh(g, new THREE.CylinderGeometry(1.4, 1.4, 2.6, 12), pal.gold, 0, 0, 53);
      addMesh(g, new THREE.CylinderGeometry(1.6, 1.6, 1.8, 12), pal.gold, 0, 0, 4);
    }

    else if (kind === 'daggers') {
      for (const side of [-1, 1]) {
        const blade = new THREE.Group();
        blade.position.set(side * 2.4, 0, 0);
        addMesh(blade, bladeGeometry(2.8, 0.9, 17), pal.steel, 0, 0, 10.5);
        addMesh(blade, new THREE.BoxGeometry(4.6, 0.8, 1.1), pal.gold, 0, 0, 2.6);
        addMesh(blade, new THREE.BoxGeometry(1.4, 1.4, 4.4), pal.darkSteel, 0, 0, 0);
        g.add(blade);
      }
    }

    else if (kind === 'greataxe') {
      /* A haft about a metre and a half, not two and a half metres. */
      addMesh(g, new THREE.CylinderGeometry(1.1, 1.1, 40, 12), pal.darkSteel, 0, 0, 22).rotation.x = Math.PI / 2;
      addMesh(g, new THREE.BoxGeometry(1.3, 12, 17), pal.steel, 0, 1.6, 40);
      addMesh(g, new THREE.BoxGeometry(2.0, 3.4, 20), pal.gold, 0, 8, 41.5);
      addMesh(g, new THREE.CylinderGeometry(1.8, 1.8, 2.6, 12), pal.gold, 0, 0, 5);
    }

    else if (kind === 'censer') {
      addMesh(g, new THREE.BoxGeometry(1.6, 1.6, 8), pal.darkSteel, 0, 0, 3);
      for (let i = 0; i < 4; i++) {
        const link = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.55, 8, 16), pal.gold);
        link.position.z = 10 + i * 5;
        link.rotation.x = Math.PI / 2;
        link.castShadow = true;
        g.add(link);
      }
      const orb = new THREE.Mesh(
        new THREE.IcosahedronGeometry(5.5, 1),
        basic('#8fd3ff', { transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      orb.position.z = 36;
      g.add(orb);
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(9, 10, 8),
        basic('#5fa8de', { transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      halo.position.z = 36;
      g.add(halo);
    }

    else if (kind === 'flintlock' || kind === 'repeater' ||
             kind === 'blunderbuss' || kind === 'handcannon') {
      const cfg = {
        flintlock: { len: 24, rad: 1.5, body: 12, stock: 9, flare: 0.55 },
        repeater: { len: 32, rad: 1.2, body: 16, stock: 11, flare: 0.5 },
        blunderbuss: { len: 20, rad: 2.3, body: 10, stock: 8, flare: 2.4 },
        handcannon: { len: 28, rad: 3.0, body: 13, stock: 10, flare: 0.8 },
      }[kind];

      // wooden stock behind the action
      const stock = addMesh(g, new THREE.BoxGeometry(2.8, 5.2, cfg.stock), pal.darkSteel, 0, -1.6, cfg.stock / 2);
      stock.rotation.x = -0.14;

      // receiver
      addMesh(g, new THREE.BoxGeometry(3.4, 3.6, cfg.body), pal.darkSteel, 0, 0, cfg.stock + cfg.body / 2);
      addMesh(g, new THREE.BoxGeometry(3.8, 1.1, 3), pal.gold, 0, 2.1, cfg.stock + 2);

      // barrel — the flare kinds open out at the muzzle
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(cfg.rad * cfg.flare, cfg.rad, cfg.len, 12),
        pal.steel
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.6, cfg.stock + cfg.body + cfg.len / 2 - 2);
      barrel.castShadow = true;
      g.add(barrel);

      // muzzle ring
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(cfg.rad * cfg.flare * 0.92, 0.42, 6, 18),
        pal.gold
      );
      ring.position.set(0, 0.6, cfg.stock + cfg.body + cfg.len - 2);
      g.add(ring);

      // trigger guard + hammer / lever
      addMesh(g, new THREE.BoxGeometry(1.1, 1.1, 6), pal.gold, 0, -3.4, cfg.stock + 4);
      addMesh(g, new THREE.BoxGeometry(1.2, 2.6, 1.2), pal.gold, 0, 2.4, cfg.stock - 1);

      // a faint ember at the muzzle so the gun reads as loaded
      const ember = new THREE.Mesh(
        new THREE.SphereGeometry(cfg.rad * 0.8, 8, 6),
        basic('#ffcf8a', {
          transparent: true, opacity: 0.55,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      ember.position.set(0, 0.6, cfg.stock + cfg.body + cfg.len - 1.5);
      g.add(ember);
    }

    return g;
  }

  /* ──────────────────── the off-hand armament ───────────────────
     The left hand carries a different KIND of thing from the right.
     It is always short — a blade, a guard, a small casting — because
     a second long weapon would fight the main one for the silhouette
     and look like a mistake.

     Each is built from the same vocabulary as the main weapons, but
     scaled to the off-hand and turned to suit a short, quick swing. */
  function makeSecondary(kind, pal) {
    const g = new THREE.Group();

    if (kind === 'buckler') {
      /* A round ashwood guard, banded in iron, with a boss. The disc
         stands UP in the XY plane and its face points along -X —
         outward from the pilgrim's left side — which is the way a
         shield is carried and the only way it reads from behind. */
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 1.6, 20), pal.leatherDark);
      disc.rotation.z = Math.PI / 2;
      disc.castShadow = true;
      g.add(disc);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(7.4, 0.8, 6, 22), pal.darkSteel);
      rim.rotation.y = Math.PI / 2;
      g.add(rim);
      const boss = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), pal.gold);
      boss.position.x = -1.6;
      boss.castShadow = true;
      g.add(boss);
      // a grip behind the disc, so the hand has something to hold
      addMesh(g, new THREE.BoxGeometry(3.0, 2.8, 4.6), pal.leatherDark, 1.4, 0, 0);
    }

    else if (kind === 'dirk') {
      addMesh(g, new THREE.BoxGeometry(1.5, 1.5, 5), pal.darkSteel, 0, 0, 0);
      addMesh(g, new THREE.BoxGeometry(4.4, 0.8, 1.1), pal.gold, 0, 0, 3.2);
      addMesh(g, bladeGeometry(2.8, 0.9, 24), pal.steel, 0, 0, 4.2 + 12);
    }

    else if (kind === 'wand') {
      // a bound stave with a cold mote held in a cage of iron
      addMesh(g, new THREE.CylinderGeometry(1.1, 0.85, 34, 10), pal.leatherDark, 0, 0, 17).rotation.x = Math.PI / 2;
      for (const z of [10, 14, 18]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.28, 5, 14), pal.gold);
        band.position.z = z;
        band.rotation.x = Math.PI / 2;
        g.add(band);
      }
      const orb = new THREE.Mesh(
        new THREE.IcosahedronGeometry(3.2, 1),
        basic('#a8dcff', { transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      orb.position.z = 36;
      g.add(orb);
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(5.4, 10, 8),
        basic('#5fa8de', { transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      halo.position.z = 36;
      g.add(halo);
    }

    else if (kind === 'pistol') {
      // a short single-barrel pistol: small stock, small bore
      const stock = addMesh(g, new THREE.BoxGeometry(2.4, 4.4, 7), pal.darkSteel, 0, -1.3, 3.5);
      stock.rotation.x = -0.16;
      addMesh(g, new THREE.BoxGeometry(2.9, 3.0, 9), pal.darkSteel, 0, 0, 11);
      addMesh(g, new THREE.BoxGeometry(3.2, 0.9, 2.4), pal.gold, 0, 1.7, 12);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 18, 10), pal.steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.4, 24);
      barrel.castShadow = true;
      g.add(barrel);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.32, 5, 14), pal.gold);
      ring.position.set(0, 0.4, 32.5);
      g.add(ring);
      addMesh(g, new THREE.BoxGeometry(0.9, 0.9, 4.4), pal.gold, 0, -2.8, 9);
      const ember = new THREE.Mesh(
        new THREE.SphereGeometry(0.7, 8, 6),
        basic('#ffcf8a', { transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      ember.position.set(0, 0.4, 32);
      g.add(ember);
    }

    return g;
  }

  /* ─────────────────────────── the hood ───────────────────────
     A hood is a shell of cloth that covers the back and the crown of
     the head and leaves an oval hole at the front for the face.

     The hole is cut by omitting a wedge of the lathe, and the wedge
     is widest in the middle of the opening and closes to nothing at
     both the chin and the brow. That is what makes the opening an
     OVAL. A wedge that only closes at the top gives a gothic arch;
     one that never closes gives a face with no jaw.

     The profile is hand-placed: the cowl flares out over the
     shoulders, draws in around the face, and rises to a rounded
     crown. A formula would give a cone, and a cone is a witch's hat. */
  const HOOD_PROFILE = [
    { v: 0.00, y: -4.60, r: 3.60 },
    { v: 0.12, y: -3.60, r: 3.30 },
    { v: 0.25, y: -2.60, r: 2.92 },
    { v: 0.36, y: -1.60, r: 2.52 },
    { v: 0.47, y: -0.80, r: 2.24 },
    { v: 0.58, y: -0.05, r: 2.14 },
    { v: 0.70, y: 0.70, r: 2.12 },
    { v: 0.80, y: 1.35, r: 2.08 },
    { v: 0.88, y: 1.90, r: 1.96 },
    { v: 0.94, y: 2.35, r: 1.70 },
    { v: 0.975, y: 2.68, r: 1.25 },
    { v: 0.992, y: 2.92, r: 0.66 },
    { v: 1.00, y: 3.04, r: 0.00 },
  ];

  /* The opening, in terms of the profile's y.

     The face's eyes sit at about -0.45 and the crown of the skull at
     about +0.75, so the opening runs from under the chin to just
     above the brow. It used to run to 1.70, well up over the crown
     of the skull, which is why the face read as a speck at the
     bottom of a cavernous hole: the cowl was drawn at radius 2.98
     where the face is only 0.86 wide. A hood has to FIT the head
     it is on.

     The crown is also kept BROAD. The old profile tapered from 2.44
     to nothing over three units, which is a witch's hat: anything
     worn round that cowl read as a hoop round a cone. A dome keeps
     its width up to the brow, so a band on it reads as a band on a
     head. */
  const HOOD_OPEN_BOTTOM = -2.30;
  const HOOD_OPEN_TOP = 0.30;
  const HOOD_OPEN_HALF = 0.92;   // radians at the widest

  /* Sample the profile at an arbitrary v. */
  function hoodAt(v) {
    const P = HOOD_PROFILE;
    for (let i = 0; i < P.length - 1; i++) {
      if (v <= P[i + 1].v) {
        const k = (v - P[i].v) / (P[i + 1].v - P[i].v);
        const s = U.smooth(k);
        return { y: U.lerp(P[i].y, P[i + 1].y, s), r: U.lerp(P[i].r, P[i + 1].r, s) };
      }
    }
    const last = P[P.length - 1];
    return { y: last.y, r: last.r };
  }

  /* The angular half-width of the opening at a given height: zero at
     the chin and at the brow, widest in between. */
  function hoodGap(y) {
    if (y <= HOOD_OPEN_BOTTOM || y >= HOOD_OPEN_TOP) return 0;
    const t = (y - HOOD_OPEN_BOTTOM) / (HOOD_OPEN_TOP - HOOD_OPEN_BOTTOM);
    return HOOD_OPEN_HALF * Math.pow(Math.sin(Math.PI * t), 0.62);
  }

  /* The shell leans back as it rises, so the front edge of the opening
     does not overhang the eyes. */
  const hoodBack = (v) => -1.5 * v * v;

  /* How deep the cowl is in FRONT of the head's centre, and BEHIND
     it, as a fraction of the profile's radius.

     A hood is not a tube. It hangs loose down the back of the neck
     and shoulders and comes close to the cheek at the front. Drawn
     as a circle, the cowl's lower front came three units FORWARD of
     the face, so the face sat at the bottom of a cavern and you
     could see the world through the gap under the chin.

     So the cross-section is a teardrop: shallow at the front, deep
     at the back. */
  const HOOD_FRONT = 0.42;
  const HOOD_BACK = 1.05;

  /* A point on the cowl's shell, at an angle and a height.

     Every piece of cowl geometry goes through this — the shell, the
     rim along the opening's edge, and anything worn over it — so
     they cannot disagree about where the cloth is. */
  function hoodPoint(phi, r, v, y, scale) {
    const c = Math.cos(phi);
    const depth = r * (c >= 0 ? HOOD_FRONT : HOOD_BACK);
    return new THREE.Vector3(
      Math.sin(phi) * r * scale,
      y * scale,
      c * depth * scale + hoodBack(v) * scale
    );
  }

  function hoodGeometry(rows = 26, cols = 30, scale = 1, openK = 1) {
    const pos = [], idx = [], uvs = [];
    for (let i = 0; i <= rows; i++) {
      const v = i / rows;
      const { y, r } = hoodAt(v);
      const half = hoodGap(y) * openK;
      const start = half;
      const len = TAU - half * 2;
      for (let j = 0; j <= cols; j++) {
        const t = j / cols;
        const phi = start + t * len;
        const p = hoodPoint(phi, r, v, y, scale);
        pos.push(p.x, p.y, p.z);
        uvs.push(t, 1 - v);
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j;
        const b = a + 1;
        const c = a + cols + 1;
        const d = c + 1;
        // Wind the triangles so the normals face OUT of the shell.
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /* The rim of the opening: a rolled edge of cloth following the two
     front edges of the shell. Built from the same profile as the shell
     so the trim cannot drift away from the cloth it trims. */
  function hoodRimGeometry(side, steps = 20, scale = 1, openK = 1) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = U.lerp(HOOD_OPEN_BOTTOM, HOOD_OPEN_TOP, t);
      // invert the gap curve to find the v whose y matches
      let v = 0;
      for (let k = 0; k < 40; k++) {
        const vv = (k + 0.5) / 40;
        if (hoodAt(vv).y <= y) v = vv;
      }
      const { r } = hoodAt(v);
      const phi = side * hoodGap(y) * openK;
      pts.push(hoodPoint(phi, r, v, y, scale));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    /* The rim was 0.34 thick on a cowl 2.1 wide, which read as a
       rubber ring round a keyhole. A rolled edge of cloth is thin. */
    return new THREE.TubeGeometry(curve, steps, 0.16 * scale, 6, false);
  }

  /* A band that lies ON the cowl, at a given height.

     The cowl is not a circle: it leans back as it rises, so its
     cross-section at the brow is an ellipse — wider across the face
     than it is deep, and shifted back behind the head's centre. A
     band built as a plain circle is therefore wider than the cloth
     it is meant to sit on, and reads as a hoop floating around the
     head.

     So the band is built by walking the cowl's OWN profile: the same
     shape the cowl's cloth is made of, at the height asked for,
     scaled up a hair so it grips rather than sinks in. */
  function cowlBandGeometry(height, thickness, steps = 40, scale = 1) {
    /* Find the profile's v whose y matches the height asked for. */
    let v = 0;
    for (let k = 0; k < 400; k++) {
      const vv = (k + 0.5) / 400;
      if (hoodAt(vv).y <= height) v = vv;
    }
    const { r } = hoodAt(v);
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const phi = (i / steps) * TAU;
      pts.push(hoodPoint(phi, r, v, height, scale));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    return new THREE.TubeGeometry(curve, steps, thickness, 8, true);
  }

  /* The front of the cowl at a given height — where a band worn over
     it would carry its stone. */
  function cowlFrontAt(height) {
    let v = 0;
    for (let k = 0; k < 400; k++) {
      const vv = (k + 0.5) / 400;
      if (hoodAt(vv).y <= height) v = vv;
    }
    const { r } = hoodAt(v);
    return r * HOOD_FRONT + hoodBack(v);
  }

  /* ───────────────────────── armour ───────────────────────────
     Built as an overlay on the pilgrim's body. Each piece knows its
     own metal, cloth and trim, so the Ashen Mail (rings, rivets, dull
     iron) does not look like the Sentinel Plate (polished plate, gold
     trim, a fauld of skirt plates) with a different colour on it.

     The pieces hang off the same groups the body parts live on, so
     they follow the walk without any extra work.

     THE SPACES ARE NOT THE SAME. The chest and the charm are worn on
     the torso, whose origin is the hip joint; the head sits thirty
     units above that, in its own space. A piece has to be placed in
     the space of the group it hangs from, or it ends up thirty units
     too high — which is what a hood worn over the hood actually
     looked like: a green shell floating in the sky a long way above
     the pilgrim's shoulders. */
  function armourPalette(style) {
    const s = style || {};
    const metal = s.metal || '#8f8a80';
    const metalDark = s.metalDark || U.shade(metal, -0.35);
    const cloth = s.cloth || '#3a3440';
    return {
      metal: std(metal, { metalness: 0.88, roughness: 0.34, envMapIntensity: 1.15 }),
      metalDark: std(metalDark, { metalness: 0.78, roughness: 0.48, envMapIntensity: 0.85 }),
      cloth: std(cloth, { surface: 'cloth', repeat: [2, 2], roughness: 0.86 }),
      trim: std(s.trim || '#c9a45c', { metalness: 0.8, roughness: 0.3, emissive: s.glow || '#000000', emissiveIntensity: 0.4, envMapIntensity: 1.1 }),
      glow: s.glow
        ? basic(s.glow, { transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
        : null,
    };
  }

  /* A one-off copy of a material, for the pieces that need to be
     double-sided. The shared material must not be mutated — the same
     cloth is used by several meshes, and flipping its side would
     turn every other one inside out as well. */
  function twoSided(material) {
    const m = material.clone();
    m.side = THREE.DoubleSide;
    return m;
  }

  function buildArmour(armour, pal, rig) {
    const group = new THREE.Group();
    group.name = 'armour';
    const { inner, spine, head, armLParts, armRParts, hoodGroup } = rig;
    const built = {};

    /* The heights of the landmarks the pieces are hung on, in the
       space of the group that carries them. The chest rides on the
       SPINE, which pivots at the hip joint; the head sits in its own
       space above that.

       The chest's numbers are in INNER space — the same space the
       body was measured in — and are shifted by SPINE_UP when they
       are placed on the spine. That keeps one set of landmark
       numbers for the whole of the body, rather than two that
       quietly disagree. */
    const CHEST_Y = 24.2;    // the middle of the ribcage
    const THROAT_Y = 26.4;   // where the neck is — the chin is at 29
    /* The head's landmarks, in HEAD space.

       These are the numbers the head gear is hung on, so they have to
       be the head's OWN landmarks — measured off the head, not
       guessed. The face's eyes sit at about −0.45 and the top of the
       skull at about +0.75; the pilgrim's own cowl runs from −4.6 to
       +3.28 over it.

       The brow used to be put at 2.4, which is ABOVE the crown of
       the skull — the circlet ended up floating over the head like a
       halo, with a visible gap between the band and the hair. The
       brow is where a brow is: just above the eyes, at +0.15. */
    const BROW_Y = 0.15;     // the brow, in head space
    const CROWN_Y = 3.28;    // the top of the cowl, in head space
    const SPINE_UP = 16;     // how far the spine sits above the inner group

    for (const slot in armour) {
      const piece = armour[slot];
      if (!piece || !piece.style) continue;
      const st = piece.style;
      const ap = armourPalette(st);
      const holder = new THREE.Group();
      holder.name = 'armour-' + slot;

      if (slot === 'chest') {
        if (st.kind === 'mail') {
          /* Rings over a gambeson: a slightly larger torso shell, a
             band of mail hanging to the waist, and rivets.

             The shell is cut short at the top. It used to reach 32.3
             in body space — past the chin at 29 — so the mail came
             up over the pilgrim's face. A hauberk stops at the
             shoulders. */
          const shell = new THREE.Mesh(
            new THREE.SphereGeometry(6.5, 18, 14, 0, TAU, 0, Math.PI * 0.38),
            ap.metalDark
          );
          shell.position.set(0, CHEST_Y - 1.4 - SPINE_UP, 0);
          shell.scale.set(1.02, 1.10, 0.74);
          shell.castShadow = true;
          holder.add(shell);
          /* the skirt of mail below the waist */
          const skirt = new THREE.Mesh(
            new THREE.CylinderGeometry(4.6, 5.6, 7.4, 20, 1, true),
            ap.metalDark
          );
          skirt.position.set(0, CHEST_Y - 8.2 - SPINE_UP, 0);
          skirt.scale.set(1.06, 1, 0.8);
          skirt.castShadow = true;
          holder.add(skirt);
          /* a collar */
          const collar = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.5, 6, 20), ap.metal);
          collar.position.set(0, THROAT_Y - SPINE_UP, 0);
          collar.rotation.x = Math.PI / 2;
          collar.scale.set(1, 0.7, 1);
          holder.add(collar);
          if (st.rivets) {
            for (let i = 0; i < 10; i++) {
              const a = -1.1 + (i / 9) * 2.2;
              const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.44, 8, 6), ap.trim);
              rivet.position.set(Math.sin(a) * 6.1, CHEST_Y + 1.4 - Math.abs(Math.sin(a)) * 2.4 - SPINE_UP, Math.cos(a) * 4.3);
              holder.add(rivet);
            }
          }
        } else if (st.kind === 'robe') {
          /* A robe: cloth over the torso, a stiffened collar, and a
             ring of glowing script round the hem.

             The robe's back used to reach 30.5 in body space, which
             is level with the eyes, so the pilgrim wore a robe that
             came up around the head. A robe ends at the shoulders. */
          const body = new THREE.Mesh(
            new THREE.CylinderGeometry(6.4, 7.6, 17.0, 22, 1, true),
            ap.cloth
          );
          body.position.set(0, CHEST_Y - 4.2 - SPINE_UP, 0);
          body.scale.set(1, 1, 0.72);
          body.castShadow = true;
          holder.add(body);
          const yoke = new THREE.Mesh(
            new THREE.CylinderGeometry(6.6, 5.4, 3.4, 22, 1, true),
            ap.metalDark
          );
          yoke.position.set(0, THROAT_Y - 0.8 - SPINE_UP, 0);
          yoke.scale.set(1, 1, 0.72);
          holder.add(yoke);
          const hem = new THREE.Mesh(new THREE.TorusGeometry(7.4, 0.42, 6, 26), ap.trim);
          hem.position.set(0, CHEST_Y - 12.4 - SPINE_UP, 0);
          hem.rotation.x = Math.PI / 2;
          hem.scale.set(1, 0.76, 1);
          holder.add(hem);
          if (st.runes && ap.glow) {
            for (let i = 0; i < 7; i++) {
              const a = -1.0 + (i / 6) * 2.0;
              const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), ap.glow);
              rune.position.set(Math.sin(a) * 5.6, THROAT_Y - 1.2 - Math.abs(Math.sin(a)) * 3.0 - SPINE_UP, Math.cos(a) * 4.0);
              holder.add(rune);
            }
          }
        } else {
          /* plate: a breastplate with a raised ridge, pauldrons over
             the shoulders, and a fauld of skirt plates.

             The dome is cut short at the top. It used to reach 32.7
             in body space — past the chin at 29 — so the Sentinel
             Plate's breastplate came up over the pilgrim's face and
             swallowed the head whole. */
          const plate = new THREE.Mesh(
            new THREE.SphereGeometry(6.6, 20, 16, 0, TAU, 0, Math.PI * 0.36),
            ap.metal
          );
          plate.position.set(0, CHEST_Y - 1.8 - SPINE_UP, 0);
          plate.scale.set(1.03, 1.10, 0.76);
          plate.castShadow = true;
          holder.add(plate);
          /* the central ridge — it runs down the breast, so it ends
             below the throat rather than running up past the chin */
          const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9.6, 1.4), ap.metalDark);
          ridge.position.set(0, CHEST_Y - 1.4 - SPINE_UP, 4.5);
          holder.add(ridge);
          const trim = new THREE.Mesh(new THREE.TorusGeometry(5.0, 0.42, 6, 24), ap.trim);
          trim.position.set(0, CHEST_Y - 3.0 - SPINE_UP, 0.2);
          trim.rotation.x = Math.PI / 2;
          trim.scale.set(1, 0.74, 1);
          holder.add(trim);
          /* fauld: two overlapping bands of plate below the waist */
          for (let i = 0; i < 2; i++) {
            const band = new THREE.Mesh(
              new THREE.CylinderGeometry(5.0 + i * 0.5, 5.6 + i * 0.6, 4.4, 20, 1, true),
              ap.metal
            );
            band.position.set(0, CHEST_Y - 6.8 - i * 4.0 - SPINE_UP, 0);
            band.scale.set(1.04, 1, 0.8);
            band.castShadow = true;
            holder.add(band);
          }
          if (st.heavy) {
            /* a gorget at the throat */
            const gorget = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.7, 6, 18), ap.metalDark);
            gorget.position.set(0, THROAT_Y + 0.8 - SPINE_UP, 0);
            gorget.rotation.x = Math.PI / 2;
            gorget.scale.set(1, 0.8, 1);
            holder.add(gorget);
          }
        }
        /* The chest piece rides on the SPINE, so it turns against the
           hips with the shoulders. A breastplate welded to the pelvis
           would twist the whole upper body as one block, and the
           counter-rotation the stride depends on would be lost. */
        spine.add(holder);
      } else if (slot === 'head') {
        if (st.kind === 'hood') {
          /* The Hood of the Grey Vigil REPLACES the pilgrim's own
             hood rather than being worn over it. Two hoods, one
             inside the other, is a mess of overlapping shells with
             the face lost somewhere in the middle of them.

             So this is the same cowl the pilgrim wears, built from
             the same profile and cut with the same opening, only
             a size larger and in the vigilance green. The face
             still shows through the opening, because the opening
             is still there. */
          const SCALE = 1.16;
          /* A bigger hood has a bigger opening. Drawn with the base
             cowl's opening, the face showed through a narrow slot
             and the rim pinched in across the cheeks. */
          const OPEN_K = 1.22;
          const shell = new THREE.Mesh(hoodGeometry(22, 30, SCALE, OPEN_K), ap.cloth);
          shell.castShadow = true;
          shell.receiveShadow = true;
          holder.add(shell);
          /* the rolled rim, in the armour's own trim */
          for (const s of [-1, 1]) {
            const rim = new THREE.Mesh(hoodRimGeometry(s, 20, SCALE, OPEN_K), ap.trim);
            rim.castShadow = true;
            holder.add(rim);
          }
          /* a peak falling behind the head, so the silhouette is not
             the same as the pilgrim's */
          const peak = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.6, 12), ap.cloth);
          peak.position.set(0, CROWN_Y - 0.4, -3.2);
          peak.rotation.x = 0.7;
          peak.castShadow = true;
          holder.add(peak);
          head.add(holder);
        } else {
          /* A circlet: a thin band of metal round the brow, with a
             small stone set in the middle.

             It is worn on the HEAD, inside the cowl's opening, and
             it is as wide as the head is — the face is 0.86 across
             the cheeks, so the band sits at about 1.2 and touches
             the cowl's cloth on either side.

             It used to be a ring round the cowl's cross-section at
             brow height. That was wrong twice over: it was far too
             wide (the cowl is 2.1 across there, the head is 1.2), and
             it was ringed round a cone that narrows away above it, so
             the band stood clear of the cloth on every side and read
             as a hoop floating over the head. */
          /* The band has to stand PROUD of the face. The face is a
             sphere 1.34 across, so a band at radius 1.22 would be
             swallowed by the cheeks — and it was: the circlet was
             drawn but invisible, inside the skull. A circlet sits
             ON a head, so it goes on the outside of it. */
          const band = new THREE.Mesh(new THREE.TorusGeometry(1.34, 0.15, 6, 24), ap.metal);
          band.position.set(0, BROW_Y, 0.10);
          band.rotation.x = Math.PI / 2;
          band.scale.set(1, 0.82, 1);
          band.castShadow = true;
          holder.add(band);
          /* a second, finer wire just above it, so the circlet has
             some thickness to it */
          const wire = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.065, 5, 20), ap.trim);
          wire.position.set(0, BROW_Y + 0.36, 0.10);
          wire.rotation.x = Math.PI / 2;
          wire.scale.set(1, 0.82, 1);
          holder.add(wire);
          /* The stone sits at the FRONT of the band, on the brow.
             The front of the cowl at this height is a little forward
             of the head's centre, because the cowl leans back.

             The halo is small: it used to be a sphere a whole unit
             across, which sat on the brow like a headlamp and lit up
             the whole of the cowl's opening. */
          const front = cowlFrontAt(BROW_Y);
          const stone = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), ap.trim);
          stone.position.set(0, BROW_Y + 0.16, Math.min(front, 1.12));
          stone.castShadow = true;
          holder.add(stone);
          if (ap.glow) {
            const halo = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), ap.glow);
            halo.position.set(0, BROW_Y + 0.16, Math.min(front, 1.12));
            holder.add(halo);
          }
          head.add(holder);
        }
      } else if (slot === 'charm') {
        if (st.kind === 'locket') {
          const chain = new THREE.Mesh(new THREE.TorusGeometry(3.9, 0.22, 5, 20), ap.metal);
          chain.position.set(0, THROAT_Y - 2.0 - SPINE_UP, 0.6);
          chain.rotation.set(Math.PI / 2, 0, 0);
          chain.scale.set(1, 0.72, 1);
          holder.add(chain);
          const pendant = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), ap.trim);
          pendant.position.set(0, THROAT_Y - 4.4 - SPINE_UP, 4.0);
          pendant.castShadow = true;
          holder.add(pendant);
          if (ap.glow) {
            const core = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), ap.glow);
            core.position.set(0, THROAT_Y - 4.4 - SPINE_UP, 4.0);
            holder.add(core);
          }
        } else if (st.kind === 'sigil') {
          const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 0.4, 20), ap.metal);
          disc.rotation.x = Math.PI / 2;
          disc.position.set(0, THROAT_Y - 4.0 - SPINE_UP, 4.2);
          disc.castShadow = true;
          holder.add(disc);
          const arms = new THREE.Mesh(new THREE.OctahedronGeometry(2.4, 0), ap.trim);
          arms.position.set(0, THROAT_Y - 4.0 - SPINE_UP, 4.2);
          arms.scale.set(1, 1, 0.35);
          holder.add(arms);
          if (ap.glow) {
            const core = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), ap.glow);
            core.position.set(0, THROAT_Y - 4.0 - SPINE_UP, 4.4);
            holder.add(core);
          }
        } else {
          /* a token: a disc on a short cord */
          const cord = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.2, 5, 18), ap.metalDark);
          cord.position.set(0, THROAT_Y - 2.2 - SPINE_UP, 0.6);
          cord.rotation.set(Math.PI / 2, 0, 0);
          cord.scale.set(1, 0.72, 1);
          holder.add(cord);
          const token = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 0.5, 8), ap.metal);
          token.rotation.x = Math.PI / 2;
          token.position.set(0, THROAT_Y - 4.0 - SPINE_UP, 4.0);
          token.castShadow = true;
          holder.add(token);
          const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.4), ap.trim);
          bar.position.set(0, THROAT_Y - 4.0 - SPINE_UP, 4.4);
          holder.add(bar);
          if (ap.glow) {
            const core = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 8), ap.glow);
            core.position.set(0, THROAT_Y - 4.0 - SPINE_UP, 4.4);
            holder.add(core);
          }
        }
        /* A charm hangs on a cord round the neck, so it rides with
           the shoulders — the same counter-rotation as the rest of
           the upper body. */
        spine.add(holder);
      }

      /* Pauldrons for the heavier chest pieces, worn on the shoulders
         so the silhouette changes and not just the colour.

         They hang off the TORSO, not the arm. A pauldron belongs to
         the shoulder, and the arm swings in and out through it — if
         the pauldron were parented to the arm it would swing with
         it, and read as a ball stuck to the elbow. */
      if (slot === 'chest' && (st.heavy || st.kind === 'plate')) {
        for (const side of [-1, 1]) {
          for (let i = 0; i < 2; i++) {
            const lame = new THREE.Mesh(
              new THREE.SphereGeometry(3.2 - i * 0.5, 16, 12, 0, TAU, 0, Math.PI * 0.5),
              i === 0 ? ap.metal : ap.metalDark
            );
            lame.position.set(side * (6.0 - i * 0.2), THROAT_Y - 1.9 - i * 2.0 - SPINE_UP, 0);
            lame.rotation.z = side * (0.66 + i * 0.1);
            lame.scale.set(1.08, 0.82, 1.02);
            lame.castShadow = true;
            holder.add(lame);
          }
          const rim = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.26, 6, 18), ap.trim);
          rim.position.set(side * 5.9, THROAT_Y - 2.2 - SPINE_UP, 0);
          rim.rotation.set(Math.PI / 2, 0, side * 0.66);
          rim.scale.set(1, 0.82, 1);
          holder.add(rim);
        }
      }

      built[slot] = holder;
    }

    return { group, built };
  }

  function makeHumanoid(opts) {
    const pal = makePalette(opts);
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 16;
    const inner = new THREE.Group();
    /* The hip joint lives at inner-local y = 16, and the body pivot
       is 16 above the inner group, so the hip's height above the
       root is 32 + inner.position.y. Setting it to HIP_HEIGHT means
       the figure stands with its hips at the height the leg IK is
       solved against — the two can never disagree. */
    const HIP_HEIGHT = 20.4;
    inner.position.y = HIP_HEIGHT - 32;
    root.add(bodyPivot);
    bodyPivot.add(inner);

    /* ── the pelvis and the spine ──────────────────────────
       The body is in three parts, and the split is what lets it
       turn the way a body turns:

         PELVIS  — the hips, and the legs with them. It turns WITH
                   the stride: the hip on the swinging side comes
                   forward, the planted hip goes back. This is the
                   half of the body that carries the weight.
         SPINE   — everything above the waist: chest, arms, head,
                   cape. It turns AGAINST the pelvis. The shoulders
                   lead one way while the hips go the other, and
                   the difference between them is taken up by the
                   spine in the small of the back.

       A figure whose hips and shoulders turn together reads as a
       mannequin on a turntable however good the legs are. A figure
       whose shoulders lead against the hips reads as a person
       walking, because that counter-rotation is what a real spine
       does on every single step.

       The spine also carries the BANK into a turn. A body that
       changes direction leans into it — and the lean belongs to
       the upper body, because the feet have to stay on the floor.
       */
    const pelvis = new THREE.Group();
    pelvis.name = 'pelvis';
    inner.add(pelvis);

    const spine = new THREE.Group();
    spine.name = 'spine';
    spine.position.y = 16;
    inner.add(spine);
    /* How far the spine sits above the inner group. Every piece that
       moves onto it has its height reduced by this much, so the
       landmark numbers the armour is placed with stay in one
       coordinate system — the inner group's — instead of being
       quietly re-based. */
    const SPINE_UP = 16;

    /* Legs are built in two segments — thigh and shin — so the knee
       can bend. A single straight limb reads as a puppet; a knee
       that flexes on the back-swing is what makes a walk look real.

       THE PROPORTIONS ARE THE WHOLE GAME. The hip joint sits 16
       units above the ground, and a leg has to be LONGER than that
       or the foot can only ever hang straight down — it can never
       reach the ground out in front of the body, which is the whole
       point of a stride. A leg of length L with the hip at height h
       can put the sole sqrt(L² - h²) units ahead of the hip, and
       that number is the length of the stride the figure is capable
       of.

       With a human's proportions (leg ≈ 53% of height, hip joint at
       ≈ 47%) a walk covers about a third of the body per step. So
       the leg here is 23 units against a 48-unit figure, and the
       reach is 12 units: a 24-unit stride, which is a real step.

       The body is carried higher to make room for the longer leg —
       inner sits at -8.8 rather than -16 — so the whole figure ends
       up about seven units taller, which is also what a longer leg
       should do to a body. */
    const sculpt = (name, fallback) => AC.HumanMotion ? AC.HumanMotion.geometry(name, fallback) : fallback;
    const thighGeo = sculpt('thigh', new THREE.CapsuleGeometry(1.85, 8.4, 4, 14));
    const shinGeo = sculpt('calf', new THREE.CapsuleGeometry(1.35, 7.6, 4, 14));
    const bootGeo = sculpt('boot', new THREE.BoxGeometry(3.6, 2.8, 6.2));
    const LEG_THIGH = 10.4;   // hip to knee
    const LEG_SHIN = 9.6;     // knee to ankle
    const SOLE_DROP = 1.4;    // ankle to the sole of the boot

    /* The race's build. `build` is how broad the shoulders and the
       hips are; `limb` is how thick the arms and legs are; `neck` is
       how long the throat is. These three numbers are the difference
       between a dwarf and a fae, and they cost nothing to apply. */
    const BUILD = opts.build !== undefined ? opts.build : 1;
    const LIMB = opts.limb !== undefined ? opts.limb : 1;
    const NECK = opts.neck !== undefined ? opts.neck : 1;

    const makeLeg = (side) => {
      /* The leg is TWO groups, not one, and the split is what lets
         the pelvis turn without the feet splaying.

           HIP   — sits at the hip joint and carries the YAW. When
                   the pelvis turns with the stride, this turns back
                   by the same amount, so the leg is once again
                   pointing along the direction the BODY is going.
           PITCH — carries the swing of the thigh, and it does that
                   about the hip's own side axis, which after the
                   yaw correction IS the body's side axis.

         Putting both on one group would mean Euler order decides
         whether the thigh swings in the body's plane or in the
         pelvis's — and the answer would differ per axis. */
      const hip = new THREE.Group();
      hip.position.set(side * 3.2 * BUILD, 16, 0);
      const pitch = new THREE.Group();
      hip.add(pitch);
      // thigh hangs down from the hip
      const thigh = addMesh(pitch, thighGeo, pal.leather, 0, AC.HumanMotion ? 0 : -5.2, 0);
      thigh.scale.set(1.06 * LIMB, 1, 1.06 * LIMB);
      // knee pivot
      const knee = new THREE.Group();
      knee.position.set(0, -LEG_THIGH, 0);
      // a kneecap plate, so the knee has a front
      const cap = addMesh(knee, new THREE.SphereGeometry(1.5, 10, 8), pal.darkSteel, 0, -0.2, 0.7);
      cap.scale.set(1, 0.9, 0.8);
      const shin = addMesh(knee, shinGeo, pal.leather, 0, AC.HumanMotion ? 0 : -4.8, 0);
      shin.scale.set(LIMB, 1, LIMB);
      // The ankle is a separate joint: a boot does not point along
      // the shin when the knee bends. It stays aligned to its contact.
      const ankle = new THREE.Group();
      ankle.name = side < 0 ? 'ankle-L' : 'ankle-R';
      ankle.position.set(0, -LEG_SHIN, 0);
      knee.add(ankle);
      const boot = addMesh(ankle, bootGeo, pal.leatherDark, 0, 0, 0);
      boot.scale.set(LIMB, 1, LIMB);
      const cuff = addMesh(ankle, new THREE.CylinderGeometry(1.22, 1.1, 2.6, 12), pal.leatherDark, 0, 1.9, 0);
      cuff.scale.set(LIMB, 1, LIMB);
      pitch.add(knee);
      /* The legs hang off the PELVIS, not the inner group, so that
         the hips can turn with the stride. The IK then solves the
         feet in the pelvis's own frame — see `updateHumanoid`. */
      pelvis.add(hip);
      /* An invisible marker at the sole. The IK solver works out
         where the foot IS, and the dev harness reads this marker to
         check that a planted foot genuinely stays planted — a figure
         whose feet slide is a figure on a treadmill. */
      const sole = new THREE.Object3D();
      sole.position.set(0, -SOLE_DROP, 0);
      ankle.add(sole);
      return { hip, pitch, knee, ankle, sole };
    };

    const legLParts = makeLeg(-1);
    const legRParts = makeLeg(1);
    const legL = legLParts.hip;
    const legR = legRParts.hip;

    /* ── torso ──────────────────────────────────────────────
       A real torso is not a barrel: it is a chest that flares over a
       narrower waist, and it tapers into the hips. It is built as
       three stacked pieces so the silhouette has an S-curve from
       shoulder to hip, which is most of what makes a body read as
       a body rather than a cylinder.

       The chest and the waist ride on the SPINE, so they turn
       against the hips. The pelvis stays on the inner group with
       the legs, because the legs are solved against it. */
    /* The chest stops BELOW the chin. It used to reach 30.4 while the
       chin sat at 28.8, so the pilgrim's own clothing came up in
       front of the face and the head had no face on it. The shoulder
       line is at 27.9, which is where the pauldrons already are, and
       the chest's top belongs there. */
    const chest = addMesh(spine, sculpt('chest', new THREE.CylinderGeometry(6.0, 4.4, 8.6, 18)), pal.cloth, 0, 23.6 - SPINE_UP, 0);
    chest.scale.set(BUILD, 1, opts.slender ? .88 : 1);
    const waist = addMesh(spine, sculpt('waist', new THREE.CylinderGeometry(4.4, 3.8, 6.4, 16)), pal.cloth, 0, 18.0 - SPINE_UP, 0);
    waist.scale.set(BUILD * (opts.slender ? .86 : 1), 1, 1);
    const hips = addMesh(pelvis, sculpt('pelvis', new THREE.CylinderGeometry(3.8, 4.2, 4.4, 16)), pal.leatherDark, 0, 14.8, 0);
    hips.scale.set(BUILD, 1, 1);
    const torso = chest;

    /* The pilgrim's own worn plate. It is a GROUP, because when the
       pilgrim puts on real armour this has to get out of the way —
       two breastplates, one over the other, is a rumpled mess and
       neither of them reads. */
    const basePlate = new THREE.Group();
    basePlate.name = 'base-plate';
    const basePauldrons = new THREE.Group();
    basePauldrons.name = 'base-pauldrons';
    spine.add(basePlate);
    spine.add(basePauldrons);

    // a breastplate over the chest, so the front is not the same as the back
    if (opts.armor !== false) {
      /* The dome used to be a hemisphere r6.2 scaled 1.2 in Y, which
         put its top at 35.3 — level with the eyes, so the pilgrim's
         own plate came up over the face. A breastplate is a dome on
         a chest, and the dome's pole has to finish below the chin at
         33.8. */
      const plate = addMesh(basePlate, sculpt('breastplate', new THREE.SphereGeometry(6.2, 16, 12)), pal.darkSteel, 0, 23.6 - SPINE_UP, .08);
      plate.scale.set(BUILD * 1.01, 1, 1.01);
      const trim = addMesh(basePlate, new THREE.TorusGeometry(4.7, 0.38, 6, 22), pal.gold, 0, 21.0 - SPINE_UP, 0.2);
      trim.rotation.x = Math.PI / 2;
      trim.scale.set(1, 0.72, 1);
    }

    // belt and buckle — these sit at the waist, so they turn with the
    // hips rather than riding the spine.
    addMesh(pelvis, new THREE.CylinderGeometry(4.5, 4.5, 2.0, 18), pal.leatherDark, 0, 16.6, 0).scale.set(1, 1, 0.74);
    addMesh(pelvis, new THREE.BoxGeometry(2.2, 2.0, 1.0), pal.gold, 0, 16.6, 3.7);
    /* A strap across the chest. It used to be 15 long and reach 30.9,
       which put a slab of leather up in front of the face — the
       pilgrim wore a plank. A strap goes from one shoulder to the
       opposite hip, so it is as long as the chest is deep and no
       more. */
    const strap = addMesh(spine, new THREE.BoxGeometry(1.4, 9.4, 0.6), pal.leatherDark, 1.8, 21.6 - SPINE_UP, 3.2);
    strap.rotation.z = 0.28;

    /* ── shoulder plates ─────────────────────────────────────
       Rounded pauldrons that sit on the shoulder and turn down the
       arm. The old cone-on-each-shoulder read as a pair of wings;
       a shallow dome lying against the deltoid reads as armour.
       The gold is a thin rim, not the whole plate — a big glowing
       gold shoulder is what made the figure look like it had
       wings. */
    if (opts.armor !== false) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const lame = new THREE.Mesh(
            new THREE.SphereGeometry((2.7 - i * 0.45) * BUILD, 14, 10, 0, TAU, 0, Math.PI * 0.5),
            pal.darkSteel
          );
          /* The shoulder line has to sit BELOW the chin. The top lame
             used to reach 36.2, level with the eyes, and stood
             between the camera and the face on both sides. */
          lame.position.set(side * (5.5 - i * 0.15) * BUILD, 25.4 - i * 1.8 - SPINE_UP, 0);
          lame.rotation.z = side * (0.66 + i * 0.1);
          lame.scale.set(1.05, 0.78, 1.0);
          lame.castShadow = true;
          basePauldrons.add(lame);
        }
        // a narrow gold band along the edge of the top lame
        const rim = new THREE.Mesh(new THREE.TorusGeometry(2.5 * BUILD, 0.22, 5, 16), pal.gold);
        rim.position.set(side * 5.4 * BUILD, 25.1 - SPINE_UP, 0);
        rim.rotation.set(Math.PI / 2, 0, side * 0.66);
        rim.scale.set(1, 0.8, 1);
        basePauldrons.add(rim);
      }
    }

    // Arms, with an elbow so the swing has a bend to it.
    const upperArmGeo = sculpt('upper_arm', new THREE.CapsuleGeometry(1.45, 4.6, 4, 12));
    const foreArmGeo = sculpt('forearm', new THREE.CapsuleGeometry(1.2, 4.8, 4, 12));
    const handGeo = sculpt('hand', new THREE.SphereGeometry(1.7, 12, 10));

    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 7.4 * BUILD, 27.4 - SPINE_UP, 0);
      const upper = addMesh(shoulder, upperArmGeo, pal.cloth, 0, AC.HumanMotion ? 0 : -3, 0);
      upper.scale.set(1.05 * LIMB, 1, 1);
      const elbow = new THREE.Group();
      elbow.position.set(0, -5.6, 0);
      // a vambrace on the forearm
      const brace = addMesh(elbow, new THREE.CylinderGeometry(1.5, 1.35, 4.2, 10), pal.leatherDark, 0, -3.4, 0);
      brace.scale.set(LIMB, 1, LIMB);
      const fore = addMesh(elbow, foreArmGeo, pal.cloth, 0, AC.HumanMotion ? 0 : -2.9, 0);
      fore.scale.set(LIMB, 1, LIMB);
      const hand = addMesh(elbow, handGeo, pal.skin, 0, -6, 0);
      hand.scale.setScalar(LIMB);
      shoulder.add(elbow);
      /* The arms hang off the SPINE, not the inner group, so that
         they swing about the shoulders while the hips turn with the
         stride. An arm on the inner group turns with the hips, and
         the whole figure turns as one piece — which is the thing
         this split exists to prevent. */
      spine.add(shoulder);
      return { shoulder, elbow };
    };

    const armLParts = makeArm(-1);
    const armRParts = makeArm(1);
    const armL = armLParts.shoulder;
    const armR = armRParts.shoulder;

    /* ── head ───────────────────────────────────────────────
       The head is a face inside a hood, and the hood is a single
       piece of cloth with an oval opening cut into the front.
       The face itself is almost entirely in shadow: a dark form
       with two lights set deep under the brow. Anything more
       legible reads as a smiley mascot. */
    const head = new THREE.Group();
    /* The head sits on the neck, and the neck's length is the race's
       — a fae carries its head up on a long throat, a dwarf has
       almost none. The head is also scaled, because a dwarf's skull
       is bigger and a fae's is smaller. */
    const HEAD_SCALE = opts.headScale !== undefined ? opts.headScale : 1;
    head.position.set(0, 30.6 + (NECK - 1) * 3.2 - SPINE_UP, 0);
    head.scale.setScalar(HEAD_SCALE);

    /* The face: a dark hollow with two lights in it.

       It has to FILL the cowl's opening. The face was a sphere 0.78
       across inside a cowl nearly five wide, so the head was a speck
       at the bottom of a cavern and the cowl read as a funnel rather
       than a hood. The opening is about 3.4 across at its widest, so
       the head wants to be about 2.4 across — which is also what a
       head has to be beside a body 42 units tall.

       The skull sits back inside the cowl so the opening frames it
       rather than the other way round. */
    const face = addMesh(head, sculpt('head', new THREE.SphereGeometry(1.34, 16, 12)), opts.isPlayer || opts.skin ? pal.skin : pal.void, 0, -.12, .16);
    face.scale.set(1, 1, 1);
    const nose = addMesh(head, new THREE.SphereGeometry(.36, 10, 8), pal.skin, 0, -.43, 1.54);
    nose.scale.set(.65, 1.05, 1.35);
    /* A chin: a small wedge under the face, catching a little light.
       It is in shadow like the rest of the face, so it uses the
       hollow material and catches only the light that reaches under
       the brow. */
    const chin = addMesh(head, new THREE.SphereGeometry(0.62, 10, 7), opts.isPlayer || opts.skin ? pal.skin : pal.void, 0, -1.75, 0.34);
    if (opts.isPlayer) {
      const mouth = addMesh(head, new THREE.CapsuleGeometry(.035, .43, 2, 8), pal.hair, 0, -1.15, 1.28);
      mouth.rotation.z = Math.PI / 2;
    }
    chin.scale.set(0.95, 0.55, 0.8);
    /* The eyes: set deep under the brow and well apart, but INSIDE
       the face's silhouette. */
    for (const s of [-1, 1]) {
      const eye = addMesh(head, new THREE.SphereGeometry(.2, 10, 8), opts.isPlayer ? std('#d8cdb1') : pal.eye, s * .53, -.13, 1.40);
      eye.scale.set(1.2, .55, .45);
      if (opts.isPlayer) {
        const iris = addMesh(head, new THREE.SphereGeometry(.09, 8, 6), std(opts.eye || '#7b8666'), s * .53, -.13, 1.5);
        iris.scale.set(1, .9, .45);
        const brow = addMesh(head, new THREE.CapsuleGeometry(.085, .43, 2, 8), pal.hair, s * .54, .16, 1.31);
        brow.rotation.z = Math.PI / 2 + s * .12;
      }
    }

    /* The ears. An elf's are long and pointed and stick out past the
       cowl; an orc's are low and heavy. They are the single most
       legible race marker from the side, so they are worth the few
       triangles. */
    if (opts.ears === 'pointed') {
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.62, 4.6, 7), pal.skin);
        ear.position.set(s * 1.5, 0.4, -0.2);
        ear.rotation.z = s * -1.15;
        ear.rotation.x = 0.2;
        ear.castShadow = true;
        head.add(ear);
      }
    } else {
      /* A human ear: small, flat against the side of the head, and
         in shadow. */
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.58, 8, 6), pal.void);
        ear.position.set(s * 1.06, -0.52, -0.42);
        ear.scale.set(0.28, 0.8, 0.58);
        head.add(ear);
      }
    }

    /* A heavy brow for the orc — a ridge of bone over the eyes that
       makes the face read as angry even in shadow. */
    if (opts.brow) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.6, 0.8), pal.skin);
      brow.position.set(0, 0.1, 1.3);
      brow.rotation.x = -0.2;
      head.add(brow);
    }

    /* The hood: one continuous shell with the face opening cut out
       of the front.

       It lives in its own group because a HOOD OF THE GREY VIGIL
       replaces it rather than being worn over it. Two hoods, one
       inside the other, is a mess of overlapping shells with the
       face lost somewhere in the middle of them. */
    const hoodGroup = new THREE.Group();
    hoodGroup.name = 'hood';
    head.add(hoodGroup);

    const hood = new THREE.Mesh(hoodGeometry(22, 30), pal.cloth);
    hood.castShadow = true;
    hood.receiveShadow = true;
    hoodGroup.add(hood);

    /* A rolled rim of cloth along both edges of the opening, so the
       hole has an edge and not a raw cut. The curve is generated from
       the same profile as the shell, so the trim cannot drift. */
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(hoodRimGeometry(s), pal.clothDark);
      rim.castShadow = true;
      hoodGroup.add(rim);
    }

    /* A mantle over the shoulders, so the head sits on something. It
       is a shoulder piece: it reaches forward only to the sides, and
       its front is well back of the face. */
    const mantle = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 6.0, 3.4, 20, 1, true, -Math.PI * 0.75, Math.PI * 1.5),
      pal.clothDark
    );
    mantle.position.set(0, -5.0, -1.6);
    mantle.castShadow = true;
    head.add(mantle);
    /* The neck — a fae has a long throat, a dwarf has almost none.

       It used to reach 34.6, which is above the chin at 33.8, so
       the throat came up in front of the face. The neck ends where
       the chin begins. */
    const neck = addMesh(spine, new THREE.CylinderGeometry(1.4, 1.8, 3.0 * NECK, 10), pal.clothDark, 0, 27.0 - (1 - NECK) * 1.2 - SPINE_UP, 0);
    neck.scale.set(LIMB, 1, LIMB);
    spine.add(head);

    // chest rune — on the breast, at the middle of the chest
    if (opts.emblem !== false) {
      const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(1.7, 0), pal.eye);
      emblem.position.set(0, 23.0 - SPINE_UP, 4.6);
      spine.add(emblem);
    }

    /* ── cape ────────────────────────────────────────────────
       Not a slab. A cloak hangs: wide at the shoulders, gathered at
       the neck, and cut into a ragged hem at the bottom. It is built
       as a tapered, gently curved sheet so it catches the rim light
       along its edge instead of presenting one flat face. */
    const capeMat = std(U.shade(opts.cloak || '#2c2438', -0.06), { surface: 'cloth', repeat: [2, 3], side: THREE.DoubleSide });
    const cape = new THREE.Group();
    {
      const segs = 12, cols = 8;
      const topW = 8.4, botW = 11.2, len = 18;
      const pos = [], idx = [], uvs = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        for (let j = 0; j <= cols; j++) {
          const u = j / cols;
          const w = U.lerp(topW, botW, t) * BUILD;
          const bow = Math.sin(t * Math.PI) * 1.5 + t * 1.2;
          const hem = Math.sin(j * 1.7) * .65 * U.smooth(U.clamp((t - .82) / .18, 0, 1));
          const fold = Math.sin(u * Math.PI * 6) * (.18 + t * .32);
          pos.push((u - .5) * w, -t * len - hem, -bow + fold);
          uvs.push(u, t);
        }
      }
      for (let i = 0; i < segs; i++) for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j, b = a + 1, c = a + cols + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const sheet = new THREE.Mesh(geo, capeMat);
      sheet.name = 'pilgrim-cloak';
      sheet.castShadow = true;
      sheet.receiveShadow = true;
      cape.add(sheet);
      /* A collar of hide at the shoulders, so the cloak hangs from
         something. It used to be a wide cylinder whose front rim came
         as far forward as the face's plane and as high as the eyes,
         so it stood between the camera and the head. A collar goes
         round the BACK of the neck, so it is smaller, lower and
         further back than the neck it sits on. */
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(3.4, 4.0, 1.8, 16, 1, true),
        pal.leatherDark
      );
      collar.position.set(0, -0.4, -1.4);
      cape.add(collar);
    }
    cape.position.set(0, 25.6 - SPINE_UP, -4.2);
    cape.rotation.x = 0.05;
    spine.add(cape);

    const model = {
      root, bodyPivot, inner, pelvis, spine, torso, head, legL, legR, armL, armR,
      /* The thigh's own pitch group — the leg's yaw lives on the hip
         group, so the swing has to be written to the child. */
      legPitchL: legLParts.pitch, legPitchR: legRParts.pitch,
      /* How far apart the hips are. The pelvis's turn carries each hip
         forward or back, and the gait has to know by how much, or the
         sole lands beside where it was asked to land. */
      hipSpread: 3.2 * BUILD,
      kneeL: legLParts.knee, kneeR: legRParts.knee,
      ankleL: legLParts.ankle, ankleR: legRParts.ankle,
      elbowL: armLParts.elbow, elbowR: armRParts.elbow,
      /* Markers at the soles of the boots. The gait is solved by IK,
         so these are where the feet REALLY are — the dev harness reads
         them to measure how much a planted foot slips. */
      soleL: legLParts.sole, soleR: legRParts.sole,
      cape, weapon: null, weaponKind: null,
      /* The pilgrim's own worn plate, kept so real armour can hide it. */
      basePlate, basePauldrons,
      offWeapon: null, offWeaponKind: null,
      /* The mount rotation of each armament, so the animation code can
         swing AROUND the carry angle rather than overwriting it. */
      weaponMountX: 0, offMountX: 0,
      walkPhase: U.rand(0, TAU), phase: U.rand(0, TAU),
      /* The leg's own measurements, so the gait can be solved from
         the rig instead of from a set of numbers that quietly drift
         out of step with it. */
      legLen: LEG_THIGH + LEG_SHIN + SOLE_DROP,
      hipHeight: HIP_HEIGHT,
      lastX: opts.x || 0, lastY: opts.y || 0,
      materials: new Set(), flashMats: [],
      height: 42, isPlayer: !!opts.isPlayer, isBoss: !!opts.isBoss,
      kind: 'humanoid', slouch: opts.slouch || 0,
      motes: null, shield: null, castRing: null, slash: null, ring: null,
    };

    /* Race extras. They belong to the HEAD, so they go on the head
       group — that way they follow the head's own scale and its
       position, and a dwarf's beard sits on a dwarf's jaw instead of
       floating on its chest. */
    if (opts.beard) {
      const beard = new THREE.Mesh(new THREE.ConeGeometry(1.55, 4.0, 12), pal.hair);
      // The beard starts at the jaw, not over the eyes and forehead.
      beard.position.set(0, -2.3, 1.3);
      beard.rotation.x = Math.PI;
      beard.castShadow = true;
      head.add(beard);
    }
    if (opts.tusks) {
      for (const s of [-1, 1]) {
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.7, 3.2, 10), std('#ded5c6'));
        tusk.position.set(s * 1.5, 0.5, 2.2);
        tusk.castShadow = true;
        head.add(tusk);
      }
    }
    if (opts.horns) {
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(1.3, 9, 10), pal.hair);
        horn.position.set(s * 3.2, 4.0, -1.4);
        horn.rotation.z = s * -0.55;
        horn.rotation.x = -0.3;
        horn.castShadow = true;
        head.add(horn);
      }
    }
    /* Draconid scales: a ridge of overlapping plates down the back of
       the neck and the spine, so the race reads as scaled even from
       behind. */
    if (opts.scales) {
      for (let i = 0; i < 5; i++) {
        const scale = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.6, 6), pal.skin);
        scale.position.set(0, 30.5 - i * 2.6 - SPINE_UP, -3.4 - i * 0.2);
        scale.rotation.x = -1.15;
        scale.castShadow = true;
        spine.add(scale);
      }
    }
    if (opts.motes) {
      model.motes = [];
      for (let i = 0; i < 3; i++) {
        const mote = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 0), pal.eye);
        spine.add(mote);
        model.motes.push(mote);
      }
    }
    // A ring of bone spurs down the back — the field bosses wear their
    // carcass outside, so the silhouette is not a copy of the pilgrim.
    if (opts.spines) {
      for (let i = 0; i < 5; i++) {
        const spur = new THREE.Mesh(new THREE.ConeGeometry(0.9, 5.4, 6), pal.darkSteel);
        spur.position.set(0, 30 - i * 4.2 - SPINE_UP, -4.6);
        spur.rotation.x = -0.75;
        spur.castShadow = true;
        spine.add(spur);
      }
    }
    // A slow halo behind the head, as if something were still burning there.
    if (opts.halo) {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(4.6, 0.5, 6, 24),
        basic(pal.accentHex || '#c9a45c', {
          transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      halo.position.set(0, 37 - SPINE_UP, -2.2);
      halo.rotation.x = Math.PI / 2.1;
      spine.add(halo);
      model.halo = halo;
    }
    if (opts.shield) {
      const shieldMat = pal.darkSteel;
      const shield = new THREE.Group();
      shield.position.set(-1.6, -4, 4.6);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.4, 13, 11), shieldMat);
      plate.castShadow = true;
      shield.add(plate);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 11.4), pal.gold);
      trim.position.y = 6;
      shield.add(trim);
      const boss = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 6), pal.gold);
      boss.position.z = 5.8;
      shield.add(boss);
      armLParts.elbow.add(shield);
      model.shield = shield;
    }

    /* ── how a weapon sits in the hand ───────────────────────
       Every armament is modelled with its length running along the
       group's +Z axis — the blade forward, the barrel forward, the
       shaft forward. But the hand is at the END of the forearm, and
       the forearm's axis points DOWN the arm (-Y in elbow-local
       space). So a weapon mounted without correction points out
       horizontally like a plank held at the elbow.

       Rotating it a quarter turn lays the blade along the arm, which
       is how a sword is actually carried at rest: point down, hand
       at the hilt, tip near the ground. The rest pose then swings it
       back as the arm swings.

       A gun is the exception. It is held out in front, so it keeps
       its forward orientation and is merely tipped down a little. */
    const weaponMount = (kind) => {
      const pose = AC.DATA.poseOf ? AC.DATA.poseOf(kind) : 'blade';
      if (pose === 'gun') return { x: 0.55, z: 0 };
      if (pose === 'censer' || pose === 'wand') return { x: 0.30, z: 0 };
      /* A guard is held ACROSS the body, its face out toward the
         enemy — not along the arm. So it keeps its own orientation
         and is turned sideways instead of tipped down. */
      if (pose === 'buckler') return { x: 0.15, z: 0 };
      /* Blades and spears are carried angled forward and down — the
         way a sword is actually held at the ready, tip forward and
         low, not straight down like a pendulum. A quarter turn about
         X lays the blade along the arm; the extra tilt swings the
         tip out in front, where it can be seen and where it does
         not drag on the ground behind the boot.

         The world is twenty units to the metre and the pilgrim is
         about two metres tall, so a longsword's blade is fifteen
         units and a greatsword's twenty-two. */
      return { x: Math.PI / 2 - 1.0, z: 0 };
    };

    if (opts.weaponId) {
      const weapon = makeWeapon(opts.weaponId, pal);
      weapon.position.set(0, -6.4, 0);
      const mount = weaponMount(opts.weaponId);
      weapon.rotation.x = mount.x;
      weapon.rotation.z = mount.z;
      // The weapon rides in the hand, which is on the forearm.
      armRParts.elbow.add(weapon);
      model.weapon = weapon;
      model.weaponKind = opts.weaponId;
      model.weaponMountX = mount.x;
      if (opts.weaponScale) weapon.scale.setScalar(opts.weaponScale);
    }

    /* The off-hand armament. It sits in the left hand, held closer
       to the body than the main weapon, and it is angled slightly
       inward so the two do not clip through one another. */
    if (opts.secondaryId) {
      const off = makeSecondary(opts.secondaryId, pal);
      off.position.set(0, -6.0, 0);
      const mount = weaponMount(opts.secondaryId);
      off.rotation.x = mount.x;
      off.rotation.z = mount.z;
      armLParts.elbow.add(off);
      model.offWeapon = off;
      model.offWeaponKind = opts.secondaryId;
      model.offMountX = mount.x;
    }

    if (opts.claws) {
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const claw = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.6, 4), pal.steel);
          claw.position.set(s * 0.8 + (i - 1) * 0.8, -7.2, 0.6);
          claw.rotation.x = Math.PI;
          armRParts.elbow.add(claw);
        }
      }
    }

    if (opts.crown) {
      for (let i = -2; i <= 2; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(1.5, 8 + (2 - Math.abs(i)) * 2.5, 8), pal.gold);
        spike.position.set(i * 2.4, 40, 1.2);
        spike.rotation.z = i * -0.18;
        spike.castShadow = true;
        inner.add(spike);
      }
    }

    if (opts.aura) {
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(34, 44, 48),
        basic(opts.auraColor || '#c9a45c', {
          transparent: true, opacity: 0.3,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        })
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.5;
      root.add(aura);
      model.aura = aura;
    }

    /* ── armour ──────────────────────────────────────────────
       The armour is a LAYER over the body, not a replacement for it.
       The pilgrim's cloth is still underneath; the plate sits on top
       of it, so equipping a breastplate changes the silhouette
       without stripping the character of their robes.

       Each piece is built from its own `style` block, so two chest
       pieces are visibly different things rather than the same box in
       two colours. The pieces are attached to the same groups the
       body parts live on, so they follow the gait for free. */
    if (opts.armour) {
      model.armourGroup = buildArmour(opts.armour, pal, {
        inner, spine, head, armLParts, armRParts, root, hoodGroup,
      });
      /* The pilgrim's own plate steps aside for real armour. Two
         breastplates worn one over the other is a rumpled mess, and
         the outer one is the one the player paid for — so the inner
         one goes. The pauldrons go with it, because a heavy chest
         piece brings its own. */
      const hasChest = !!(opts.armour.chest && opts.armour.chest.style);
      basePlate.visible = !hasChest;
      basePauldrons.visible = !hasChest;
      /* A hood of real cloth replaces the pilgrim's own, rather than
         being worn over it. */
      const hoodPiece = opts.armour.head;
      if (hoodGroup) {
        hoodGroup.visible = !(hoodPiece && hoodPiece.style && hoodPiece.style.kind === 'hood');
      }
    }

    root.scale.set(opts.sx || 1, opts.sy || 1, opts.sx || 1);
    model.height = 42 * (opts.sy || 1) + (opts.crown ? 8 : 0);
    if (inner.rotation.x) model.slouch = inner.rotation.x;
    if (opts.slouch) inner.rotation.x = opts.slouch;

    // collect materials for hit flash
    root.traverse((o) => {
      if (o.isMesh && o.material) {
        model.materials.add(o.material);
        if (o.material.isMeshStandardMaterial && !o.material.userData.glow) {
          model.flashMats.push(o.material);
        }
      }
    });

    return model;
  }

  function makeHound() {
    const pal = makePalette({ accent: '#e05663', eye: '#ff5f6d', cloak: '#332d3d', skin: '#473f52' });
    const root = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = 12;
    root.add(body);

    const trunk = addMesh(body, new THREE.CapsuleGeometry(4.4, 13.2, 4, 16), pal.cloth, 0, 0, 0);
    trunk.rotation.x = Math.PI / 2;
    const ridge = addMesh(body, new THREE.CapsuleGeometry(1.7, 9, 3, 12), pal.clothDark, 0, 4.6, -3);
    ridge.rotation.x = Math.PI / 2;
    const belly = addMesh(body, new THREE.CapsuleGeometry(2.2, 3, 3, 12), pal.clothDark, 0, -4, 1);
    belly.rotation.x = Math.PI / 2;

    const head = new THREE.Group();
    head.position.set(0, 3, 12);
    body.add(head);
    const skull = addMesh(head, new THREE.SphereGeometry(3.9, 16, 12), pal.clothDark, 0, 0.4, 0);
    skull.scale.set(1, 0.95, 1.1);
    const muzzle = addMesh(head, new THREE.CapsuleGeometry(1.9, 3.2, 3, 12), pal.cloth, 0, -1.6, 6.3);
    muzzle.rotation.x = Math.PI / 2;
    addMesh(head, new THREE.BoxGeometry(1.2, 1.2, 0.6), pal.eye, -1.9, 1.3, 4.35);
    addMesh(head, new THREE.BoxGeometry(1.2, 1.2, 0.6), pal.eye, 1.9, 1.3, 4.35);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(1.3, 4.5, 10), pal.clothDark);
      ear.position.set(s * 2.6, 4.5, -1);
      ear.rotation.z = s * -0.2;
      ear.castShadow = true;
      head.add(ear);
    }

    const legs = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Group();
        leg.position.set(sx * 3.3, 9, sz * 7.5);
        addMesh(leg, new THREE.CapsuleGeometry(1.2, 6.6, 3, 10), pal.clothDark, 0, -4.5, 0);
        addMesh(leg, new THREE.BoxGeometry(2.8, 1.6, 3.2), pal.darkSteel, 0, -9, 0.4);
        root.add(leg);
        legs.push(leg);
      }
    }

    const tail = new THREE.Mesh(new THREE.ConeGeometry(1.1, 9, 12), pal.clothDark);
    tail.position.set(0, 2, -12);
    tail.rotation.x = -1.1;
    tail.castShadow = true;
    body.add(tail);

    const model = {
      root, body, head, legs, weapon: null, weaponKind: null,
      walkPhase: U.rand(0, TAU), phase: U.rand(0, TAU),
      lastX: 0, lastY: 0,
      materials: new Set(), flashMats: [],
      height: 28, kind: 'hound', isPlayer: false,
    };
    root.traverse((o) => {
      if (o.isMesh && o.material) {
        model.materials.add(o.material);
        if (o.material.isMeshStandardMaterial && !o.material.userData.glow) model.flashMats.push(o.material);
      }
    });
    return model;
  }

  function makePlayerModel(p) {
    const race = p.race;
    const accent = race.accent;
    const id = race.id;
    /* The race's own look block. It carries the skin, the build and
       the face, so the pilgrim in the world is the race the player
       picked in the creation screen — not a generic hooded figure
       with a different accent colour. */
    const look = race.look || {};
    const opts = {
      accent,
      eye: look.eye || accent,
      skin: look.skin,
      hair: look.hair,
      cloak: look.cloak || '#2d2439',
      /* The build: how broad the shoulders are, how thick the limbs,
         how long the neck. A dwarf is a barrel; a fae is a reed. */
      build: look.build !== undefined ? look.build : 1,
      limb: look.limb !== undefined ? look.limb : 1,
      neck: look.neck !== undefined ? look.neck : 1,
      headScale: look.headScale !== undefined ? look.headScale : 1,
      ears: look.ears,
      brow: look.brow,
      scales: look.scales,
      broad: look.broad,
      slender: look.slender,
      sx: id === 'dwarf' ? 1.18 : id === 'orc' ? 1.12 : id === 'elf' ? 0.93 : 1,
      sy: id === 'dwarf' ? 0.86 : id === 'elf' ? 1.06 : 1.02,
      weaponId: p.weapon.id,
      secondaryId: p.secondary ? p.secondary.id : null,
      /* The armour goes on the model, so a pilgrim in plate LOOKS like a
         pilgrim in plate. The pieces come straight from the player's
         equipped set. */
      armour: p.armour,
      isPlayer: true,
      slouch: 0,
      beard: !!look.beard,
      tusks: !!look.tusks,
      horns: !!look.horns,
      motes: !!look.motes,
    };
    const model = makeHumanoid(opts);
    model.entity = p;
    model.raceId = id;
    model.height = (38.4 + ((look.neck || 1) - 1) * 3.2) * model.root.scale.y;
    model.eyeHeight = (34.9 + ((look.neck || 1) - 1) * 3.2) * model.root.scale.y;
    model.armourSig = armourSignature(p.armour);

    // player ground ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(19, 23, 48),
      basic(accent, {
        transparent: true, opacity: 0.38,
        depthWrite: false, side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.5;
    model.root.add(ring);
    model.ring = ring;

    // ward shell
    const ward = new THREE.Mesh(
      new THREE.SphereGeometry(24, 16, 12),
      basic('#a48cd8', {
        transparent: true, opacity: 0.08,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    ward.position.y = 17;
    ward.visible = false;
    model.root.add(ward);
    model.ward = ward;

    // cast flash ring
    const cast = new THREE.Mesh(
      new THREE.RingGeometry(26, 31, 48),
      basic('#ffe2a0', {
        transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      })
    );
    cast.rotation.x = -Math.PI / 2;
    cast.position.y = 1.2;
    model.root.add(cast);
    model.castRing = cast;

    // slash trail mesh (world-space, positioned in update)
    const slash = new THREE.Mesh(
      sectorGeometry(1.8, 0.55, 1, 26),
      basic('#ff9a3d', {
        transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      })
    );
    slash.rotation.x = 0;
    slash.visible = false;
    scene.add(slash);
    model.slash = slash;

    playerModel = model;
    scene.add(model.root);
    return model;
  }

  /* ── how each field boss is built ────────────────────────
     Four silhouettes, deliberately unlike each other: the warden is
     a squat, wide, antlered mound; the reader is a tall, thin figure
     that stares; the saint burns; the walker is a hollow slab with a
     violet wound where its head should be. */
  const FIELD_BOSS_LOOK = {
    mirewarden: {
      accent: '#7fa86a', eye: '#d8ff9a', cloak: '#26301f', skin: '#4a5540',
      sx: 1.5, sy: 1.02, slouch: 0.46, weapon: 'greataxe', weaponScale: 1.2,
      horns: true, spines: true,
    },
    bonereader: {
      accent: '#d9cfae', eye: '#fff4c4', cloak: '#3a3630', skin: '#8e8778',
      sx: 0.86, sy: 1.42, slouch: 0.12, weapon: 'longsword', weaponScale: 1.35,
      tusks: true, halo: true,
    },
    cindersaint: {
      accent: '#ff9a4a', eye: '#ffe08a', cloak: '#3d1c11', skin: '#6b3520',
      sx: 1.12, sy: 1.26, slouch: 0.18, weapon: 'flintlock', weaponScale: 1.5,
      halo: true, spines: true,
    },
    voidwalker: {
      accent: '#a48cd8', eye: '#e0c8ff', cloak: '#181428', skin: '#3a2f4c',
      sx: 1.18, sy: 1.3, slouch: 0.24, weapon: 'greatsword', weaponScale: 1.5,
      horns: true, halo: true,
    },
  };

  function makeEnemyModel(e) {
    // Field bosses: tall humanoids built from a bespoke palette so each
    // kind reads as a different silhouette on the valley floor. They keep
    // the standard leg rig (thigh + shin + knee + boot) so their walk has
    // the same pivot work the pilgrim does.
    if (e.fieldBoss) {
      const look = FIELD_BOSS_LOOK[e.kind] || FIELD_BOSS_LOOK.mirewarden;
      const m = makeHumanoid({
        accent: look.accent,
        eye: look.eye,
        cloak: look.cloak,
        skin: look.skin,
        sx: look.sx,
        sy: look.sy,
        slouch: look.slouch !== undefined ? look.slouch : 0.3,
        weaponId: look.weapon,
        weaponScale: look.weaponScale,
        horns: look.horns,
        tusks: look.tusks,
        spines: look.spines,
        halo: look.halo,
        motes: true,
        emblem: false,
        armor: look.armor !== false,
      });
      m.kind = 'fieldboss';
      m.height = Math.round(42 * look.sy) + 12;
      m.auraBase = 0.14;
      return m;
    }
    if (e.isBoss) {
      const m = makeHumanoid({
        accent: '#c9a45c', eye: '#ffcb6a', cloak: '#241c2d',
        sx: 2.05, sy: 1.9, weaponId: 'greatsword', weaponScale: 1.35,
        isBoss: true, crown: true, aura: true, auraColor: '#c9a45c',
      });
      m.isBoss = true;
      m.height = 88;
      m.auraBase = 0.3;
      return m;
    }
    if (e.kind === 'hound') return makeHound();
    if (e.kind === 'sentinel') {
      const m = makeHumanoid({
        accent: '#c9a45c', eye: '#ffcb6a', cloak: '#241e2e',
        sx: 1.3, sy: 1.18, weaponId: 'longsword', weaponScale: 0.9,
        shield: true, skin: '#4f4859',
      });
      m.height = 56;
      return m;
    }
    const m = makeHumanoid({
      accent: '#8f3542', eye: '#ff4a5a', cloak: '#2b2533', skin: '#6e6674',
      sx: 0.92, sy: 0.92, slouch: 0.28, claws: true,
      armor: false, emblem: false,
    });
    m.height = 38;
    return m;
  }

  /* ─────────────────────── animation ─────────────────────── */

  function enemySwing(e) {
    if (!e.attack) return 0;
    const arc = e.attack.arc || 1.6;
    if (e.state === 'windup') {
      const t = U.clamp(e.stateT / Math.max(0.0001, e.attack.windup), 0, 1);
      return -arc * 0.55 * U.smooth(t);
    }
    if (e.state === 'active') {
      const t = U.clamp(e.stateT / Math.max(0.0001, e.attack.active), 0, 1);
      return -arc * 0.55 + arc * 1.1 * U.easeOut(t);
    }
    if (e.state === 'recover') {
      const t = U.clamp(e.stateT / Math.max(0.0001, e.attack.recovery), 0, 1);
      return arc * 0.55 * (1 - t);
    }
    return 0;
  }

  function setFlash(model, amount) {
    for (const m of model.flashMats) {
      if (amount > 0.01) {
        m.emissive.setHex(0xb83b2a);
        m.emissiveIntensity = Math.min(2.4, amount * 3.2);
      } else {
        m.emissive.setHex(m.userData.baseEmissive);
        m.emissiveIntensity = m.userData.baseEmissiveIntensity;
      }
    }
  }

  function updateHumanoid(model, e, dt) {
    const root = model.root;
    // `e.z` is height above the ground (a jump); the ground itself is
    // the terrain height at this point in the world.
    root.position.set(e.x, groundAt(e.x, e.y) + (e.z || 0), e.y);

    const dx = e.x - model.lastX;
    const dz = e.y - model.lastY;
    const speed = Math.sqrt(dx * dx + dz * dz) / Math.max(dt, 0.0001);
    model.lastX = e.x;
    model.lastY = e.y;

    let visual = e.facing || 0;
    if (model.isPlayer && e.attack && e.weaponAngle !== undefined
        && e.weapon.id !== 'spear' && !e.weapon.ranged && !AC.HumanMotion) {
      visual = e.weaponAngle;
    } else if (!model.isPlayer && e.attack) {
      visual = (e.facing || 0) + enemySwing(e);
    }
    if (e.dodgeTimer > 0) visual = e.dodgeDir;
    root.rotation.y = Math.PI / 2 - visual;

    // Death is asked of the entity, not inferred from a missing flag.
    // `alive` is the contract for enemies and bosses; the pilgrim keeps
    // `dead`. Reading either one and OR-ing them means a class that
    // only implements one of them can never be mistaken for a corpse.
    const dead = e.alive === false || e.dead === true;
    const attacking = !!e.attack && !dead;

    if (dead) {
      const t = Math.min(1, (e.deadT || 0) * 2.2);
      model.bodyPivot.rotation.x = -Math.PI / 2 * U.smooth(t);
      model.inner.rotation.x = model.slouch || 0;
      root.position.y = -Math.min(2.8, Math.max(0, (e.deadT || 0) - 2.2)) * 7;
      model.bodyPivot.position.y = 16;
    } else if (model.isPlayer && e.dodgeTimer > 0) {
      const prog = 1 - e.dodgeTimer / (e.dodgeMax || 0.3);
      model.bodyPivot.rotation.x = -TAU * U.easeOut(prog);
      model.bodyPivot.position.y = 16;
      model.inner.rotation.x = model.slouch || 0;
    } else if (model.isPlayer && e.dashTimer > 0) {
      /* The dash is a push-off, not a roll. The body leans into the
         step and rises onto the trailing leg, which is what makes a
         short burst read as a lunge rather than a glitch. */
      const prog = 1 - e.dashTimer / (e.dashMax || 0.22);
      const push = Math.sin(prog * Math.PI);
      model.bodyPivot.rotation.x = 0;
      model.bodyPivot.position.y = 16;
      model.inner.rotation.x = (model.slouch || 0) + 0.30 * push;
      model.dashLean = 0.30 * push;
    } else {
      model.bodyPivot.rotation.x = 0;
      model.bodyPivot.position.y = 16;
      model.inner.rotation.x = model.slouch || 0;
    }

    // `dodgeTimer` is a pilgrim property; enemies do not have it, and
    // `undefined <= 0` is false — which would freeze every monster's
    // legs too. Ask whether the timer is *running* instead.
    const dodging = e.dodgeTimer > 0;
    /* A dash is a committed burst, not a walk. The legs are pushed
       into a stride and then held, so the gait must not also be
       running underneath it — two gaits at once is what makes a
       dash read as a glitch. */
    const dashing = e.dashTimer > 0;
    const moving = speed > 1 && !dead && !dodging && !dashing && !(e.rooted > 0);
    const motion = AC.HumanMotion ? AC.HumanMotion.prepare(model, e, dt, dx, dz) : null;

    /* ── the gait clock ─────────────────────────────────────
       The old clock advanced with TIME, at a rate proportional to
       speed. That is the bug in a nutshell: the stride's length was
       whatever the timer happened to produce, and the figure's feet
       slid along the ground for the whole of it.

       The clock now advances with DISTANCE. One full cycle is one
       stride, and a stride is a fixed length, so the feet travel
       exactly as far as the body does and the step always lands
       where the body needs it. Doubling the speed doubles the
       cadence, which is what running is. */
    const STRIDE = motion ? motion.stride : 26;
    const gaitspeed = moving ? Math.min(speed, 260) : 0;
    if (!motion) model.walkPhase += (gaitspeed * dt) / STRIDE * TAU;
    if (model.walkPhase > TAU * 64) model.walkPhase -= TAU * 64;

    const amp = motion ? motion.amp : moving ? U.clamp(speed / 105, 0.25, 1) : 0;
    const sw = Math.sin(model.walkPhase);
    const sw2 = Math.sin(model.walkPhase * 2);

    /* ── legs ──────────────────────────────────────────────
       Two-bone IK. The leg is not swung by a number any more; the
       foot is given a PLACE on the ground and the knee works out
       how to get it there.

       The place is what matters. During the stance phase the foot
       is planted, and because the gait clock advances with the
       distance the body travels, the plant point travels backwards
       through the world at exactly the body's own speed — so the
       foot genuinely stays still while the body walks over it.
       That is the difference between a walk and a slide. */
    const LEG_T = 10.4;    // hip to knee
    const LEG_S = 9.6;     // knee to ankle
    const SOLE = 1.4;      // ankle down to the sole of the boot
    const HIP_H = model.hipHeight || 20.4;  // hip height at rest
    const HIP_BOB = 3.2;   // how far the hips fall and rise
    const STANCE = 0.58;   // fraction of the cycle the foot is planted
    const half = STRIDE * STANCE / 2;

    /* The foot's distance ahead of the hip, through the cycle.

       During the stance it slides back LINEARLY — a straight line is
       what keeps the foot pinned to the ground. During the swing it
       arcs forward, lifting clear of the ground on the way. */
    const footOffset = (p) => {
      if (p < STANCE) {
        /* Planted: the foot slides backwards through the world at
           exactly the body's own speed, so it stays put on the
           ground while the body walks over it. The travel is
           STRIDE * STANCE, and it is spread evenly over the stance
           so the rate matches the body's rate. */
        return half - (p / STANCE) * STRIDE * STANCE;
      }
      /* Swinging: the foot travels forward in the air, ready to land
         where the body will be when the stance begins again. */
      const q = (p - STANCE) / (1 - STANCE);
      const e = q * q * (3 - 2 * q);
      return -half + STRIDE * STANCE * e;
    };
    /* How high the foot is off the ground, through the cycle. It is
       zero for the whole stance — the foot is on the floor — and
       lifts only while it swings forward. */
    const footLift = (p) => {
      if (p < STANCE) return 0;
      const q = (p - STANCE) / (1 - STANCE);
      return Math.sin(q * Math.PI) * 6.5;
    };

    const base = ((model.walkPhase / TAU) % 1 + 1) % 1;
    const pL = base;
    const pR = (base + 0.5) % 1;

    /* The hips fall as the legs spread and rise as they gather. A
       runner's hips are lowest at the moment both feet are down and
       highest as the body passes over one foot — and that drop is
       what gives the leading leg room to reach the ground. */
    const hipY = motion ? motion.hipY : HIP_H - HIP_BOB * amp * (0.5 + 0.5 * Math.cos(base * TAU * 2));

    /* ── the counter-rotation ─────────────────────────────
       The hips and the shoulders turn against each other on every
       step, and that opposition is what makes a walk read as a walk
       instead of a figure being turned on a turntable.

       The HIPS turn with the stride, and the SHOULDERS turn against
       them, so the chest is unwinding between two ends that are
       going in opposite directions. The difference between them is
       taken up in the small of the back.

       The signs are worked out from the gait, because getting them
       wrong is the difference between a walk and a windmill:

         · The RIGHT leg (the one on +X) swings forward through the
           middle of the stride.
         · When a leg swings forward, that side of the pelvis goes
           BACK and the other side comes forward. So the pelvis
           yaws POSITIVE — a positive yaw about Y carries the +X hip
           backwards.
         · The shoulder girdle turns the OTHER way from the pelvis:
           the +X shoulder comes FORWARD as the +X hip goes back.
           That needs a NEGATIVE yaw.
         · So the pelvis takes +twist and the spine takes −twist,
           and the two are always opposed.

       This is worked out HERE, before the legs are solved, because
       the legs are solved against the hips: the feet cannot be
       placed until the hips have said how far they have turned. */
    const twist = sw * 0.16 * amp;

    /* The swing's three-phase curve is worked out here too, because
       the body turns WITH the blow: the hips drive and the shoulders
       follow. The attack block further down plays back what is
       worked out here rather than working it out a second time. */
    let atkSwing = 0, atkWeight = 0, atkDir = 1;
    if (model.weapon && attacking) {
      const a = e.attack;
      atkDir = a.swingDir || 1;
      if (a.phase === 'windup') {
        const t = U.smooth(U.clamp(a.t / Math.max(0.0001, a.windup), 0, 1));
        atkSwing = -0.85 * t;
        atkWeight = -0.5 * t;
      } else if (a.phase === 'active') {
        const t = U.clamp(a.t / Math.max(0.0001, a.active), 0, 1);
        /* The strike is fast at the start and coasts to a stop —
           the shape of a real cut. */
        const e2 = 1 - Math.pow(1 - t, 2.4);
        atkSwing = -0.85 + 1.95 * e2;
        atkWeight = -0.5 + 1.35 * e2;
      } else {
        const t = U.clamp(a.t / Math.max(0.0001, a.recovery), 0, 1);
        const e2 = 1 - Math.pow(1 - t, 2.6);
        atkSwing = 1.10 - 1.10 * e2;
        atkWeight = 0.85 - 0.85 * e2;
      }
    }

    /* ── the hips turn with the stride ─────────────────────
       The pelvis takes the stride's twist — the swinging side of
       the hips going back — and the blow's own turn on top of it,
       with the shoulders going the other way in both cases.

       `atkWeight` is how far the body has committed to the blow: it
       is negative while the swing is winding up and positive as the
       blade comes through, so the hips lean into it and the weight
       shifts onto the front foot exactly when the strike lands. */
    const pelvisTurn = twist * 0.55 - atkSwing * 0.20 * atkDir + atkWeight * 0.08 * atkDir;
    model.pelvis.rotation.y = pelvisTurn;

    /* The forward direction the legs work in.

       The legs hang off the PELVIS, and the pelvis turns with the
       stride, so each hip is carried a little forward or back
       depending on which side of the body it is. The legs take that
       up: each leg is turned back into the body's own plane, so the
       feet point where the figure is going rather than splaying out
       at the angle of the hips. */
    const face = root.rotation.y;
    const fx = Math.sin(face);   // the model's +Z, in world terms
    const fz = Math.cos(face);

    // Legacy fallback only. The contact solver runs AFTER all body
    // transforms, so banking, scaling and attack lean cannot unplant feet.
    if (!AC.HumanMotion) for (const leg of [
      { hip: model.legL, pitch: model.legPitchL, knee: model.kneeL, p: pL, side: -1 },
      { hip: model.legR, pitch: model.legPitchR, knee: model.kneeR, p: pR, side: 1 },
    ]) {
      if (!leg.hip || !leg.knee) continue;

      let d = moving ? footOffset(leg.p) : 0;
      const lift = moving ? footLift(leg.p) : 0;

      /* ── the hip's yaw ────────────────────────────────────
         The pelvis turns with the stride, which carries each hip a
         little forward or back. The hip group undoes that turn, so
         the leg is once again pointing along the direction the BODY
         is going, and the pitch group can swing the thigh about
         the body's own side axis.

         This is why the leg is two groups and not one: with the yaw
         and the pitch on the same object, Euler order would decide
         whether the thigh swings in the body's plane or the
         pelvis's, and the answer would be wrong for one of the two
         axes. Split, the yaw is cancelled first and the pitch is
         unambiguously in the body's plane.

         The undo is the SAME for both legs, and it must be: both hips
         hang off the one pelvis, so the pelvis's turn carries them
         both by the same angle. Cancelling it by different amounts
         on the two sides would swing one leg in the body's plane and
         the other in the pelvis's — and the feet would splay. */
      if (leg.pitch) {
        leg.hip.rotation.y = -pelvisTurn;
        leg.pitch.rotation.y = 0;
      }

      /* ── where the hip actually IS ────────────────────────
         Undoing the yaw lines the leg up with the body — but the
         hip itself has been carried forward or back by the pelvis's
         turn, and the foot has to land where the GAIT asked for it,
         not where the hip happens to be.

         So the forward distance the leg reaches is measured from the
         HIP, and the distance the gait asked for is measured from
         the BODY. The difference between them is the hip's own
         carry, and it is added in.

         Without this the foot would swing a little with the pelvis
         every step, and the slip would come back. */
      const hipCarry = -leg.side * model.hipSpread * Math.sin(pelvisTurn);
      const dBody = d;          // forward of the BODY, as the gait asked
      d -= hipCarry;            // forward of the HIP, as the leg reaches

      /* ── the sole is the target, not the ankle ───────────
         The IK used to place the ANKLE and let the sole follow it
         down the shin. But the sole hangs SOLE_DROP further along
         that shin, and how far it hangs in the DIRECTION of travel
         depends on the knee's angle — so the sole landed a little
         behind where it was asked to, by an amount that changed
         through the cycle. That changing shortfall IS slip.

         So the leg is solved for the sole: the sole is the point
         that has to be on the ground at a known place, and the
         ankle is found from it.

         The chain is hip → thigh → knee → shin → ankle → sole, with
         the shin and the ankle-to-sole piece treated as one length
         (LEG_S + SOLE_DROP) that hangs off the knee. The ankle sits
         on that line, at LEG_S from the knee. */
      const groundHere = groundAt(e.x + fx * dBody, e.y + fz * dBody);
      const rootGround = groundAt(e.x, e.y);
      /* Where the sole has to be, in the body's frame. */
      const soleY = groundHere + lift - rootGround;
      /* The sole hangs below the ankle by SOLE_DROP, along the shin's
         own line — and that line is the same line the leg is solved
         on. So the whole lower leg (shin + the drop to the sole) is
         ONE length hanging off the knee. */
      const lower = LEG_S + SOLE;
      const down = Math.max(0.5, hipY - soleY);

      /* ── the reach limit ──────────────────────────────────
         A leg of length L can only put the sole within L of the
         hip. If the stride asks for more than the leg has, the foot
         is simply CLAMPED to the edge of its reach — and the clamp
         has to be applied to the FOOT, not just to the angle.

         The old code clamped the distance and left it at that: the
         leg went perfectly straight, and the sole sat at the
         clamped distance — which is not where the foot was asked to
         be. The foot was short by however much the stride overran
         the leg, and it was short by DIFFERENT amounts at different
         moments of the cycle. That difference is a slip: the sole
         moved a little each frame while it was supposed to be
         planted, and the figure skated.

         Here the foot's PLACE is what gets clamped, so the sole is
         put exactly where the foot is, and it genuinely stays on the
         ground. */
      const maxR = LEG_T + lower - 0.15;
      let r = Math.hypot(d, down);
      if (r > maxR) {
        const k = maxR / r;
        d *= k;
        r = maxR;
      }

      /* Law of cosines: the angle at the hip between the thigh and
         the line to the ankle, and the interior angle at the knee. */
      const cosA = U.clamp((LEG_T * LEG_T + r * r - lower * lower) / (2 * LEG_T * r), -1, 1);
      const cosB = U.clamp((LEG_T * LEG_T + lower * lower - r * r) / (2 * LEG_T * lower), -1, 1);
      const alpha = Math.acos(cosA);
      const beta = Math.acos(cosB);

      /* The direction from the hip to the ankle, measured from
         straight down, positive forward. */
      const psi = Math.atan2(d, down);
      /* The thigh sits forward of that line, so the knee is out in
         front and the shin comes back down onto the foot. */
      const thighAng = psi + alpha;

      /* The pitch is written to the PITCH group, which is already
         turned back into the body's plane. */
      if (leg.pitch) leg.pitch.rotation.x = -thighAng;
      else leg.hip.rotation.x = -thighAng;
      /* A positive knee angle folds the heel back, which is the way
         a human knee bends. */
      leg.knee.rotation.x = Math.PI - beta;
    }

    /* ── arms ──────────────────────────────────────────────
       The arms counter-swing against the legs, and the elbow
       stays bent — a locked elbow reads as a mannequin. */
    const armLAng = -sw * 0.52 * amp + (model.shield ? -0.5 : 0);
    model.armL.rotation.x = armLAng;
    model.armL.rotation.z = model.shield ? 0.18 : 0;
    if (model.elbowL) {
      model.elbowL.rotation.x = -0.42 - Math.max(0, sw) * 0.34 * amp;
    }

    /* ── body ──────────────────────────────────────────────
       The torso leans forward as the pilgrim moves, twists with
       the stride, and rises and falls twice per cycle. */
    const lean = motion ? motion.lean : 0.055 * amp + (speed > 150 ? 0.05 : 0);

    /* ── the bank into a turn ──────────────────────────────
       A body that changes direction does not just rotate — it
       LEANS. The outside leg takes the weight, the inside shoulder
       drops, and the whole figure banks over like a motorcyclist.

       The turn rate is read from the entity, so this is a response
       to what the body is actually doing rather than to a guess.
       The bank is signed by which way the figure is turning, and
       it eases in and out so it does not snap. */
    const turnRate = model.isPlayer ? (e.turnRate || 0) : 0;
    /* A turn of one radian a second is a brisk pivot; anything past
       about six is a spin, and the bank should not keep growing
       with it or the figure ends up on its side. */
    const bankTarget = U.clamp(turnRate * 0.055, -0.24, 0.24);
    model.bank = model.bank === undefined ? 0 : U.damp(model.bank, bankTarget, 9, dt);

    /* The lean is ADDED to whatever the branch above set, so a dash
       can lean into its push without the walk's lean overwriting it.
       (The two used to fight: the branch set the rotation, and then
       this line replaced it outright — which is why the dash never
       looked like a lunge.) */
    model.inner.rotation.x += lean;
    /* The inner group carries the body. The hip joint sits at
       inner-local y=16, and the body pivot is at 16, so the hip's
       height above the root is 32 + inner.y. Setting that to the
       IK's hip height is what keeps the body and the legs in
       agreement: the torso rides exactly as high as the legs were
       solved for, so the feet stay on the floor.

       The idle breath is a small rise and fall on the chest, and
       the old bounce term is gone — the hip bob the IK computes is
       the bounce now, and adding a second one on top would lift
       the feet off the ground again. */
    const breath = Math.sin(time * 1.9 + model.phase) * 0.22;
    model.inner.position.y = (hipY - 32) + (motion ? 0 : moving ? 0 : breath);
    // A small sideways roll, so the walk is not on rails.
    model.inner.rotation.z = sw * 0.045 * amp;

    /* ── the shoulders turn against the hips ───────────────
       The hips took the stride's twist above, with the PELVIS
       group. The shoulders take the OPPOSITE, so the chest is
       unwinding between two ends going in opposite directions and
       the difference is taken up in the small of the back.

       A figure whose hips and shoulders turn together reads as a
       mannequin on a turntable however good the legs are; a figure
       whose shoulders lead against the hips reads as a person
       walking, because that counter-rotation is what a real spine
       does on every single step.

       The twist is applied to the SPINE, which is everything above
       the waist — the chest, the arms, the head, the cape. The
       pelvis has already been turned above, BEFORE the legs were
       solved, because the legs are solved against the hips. */
    model.spine.rotation.y = -twist;
    /* The head takes back a little of what the shoulders gave, so
       the gaze stays roughly where it was — the same trick a person
       uses to look where they are going while the body twists. */
    model.head.rotation.y = twist * 0.55 + Math.sin(time * 0.8 + model.phase) * 0.05;
    model.head.rotation.x = -lean * 0.55 + (moving ? sw2 * 0.03 * amp : 0);

    /* The bank rolls the whole body into the turn. It is applied
       to the SPINE rather than to the inner group, because the inner
       group carries the legs — rolling it would tilt the feet off
       the floor, and the IK solves for the feet being level. The
       spine is the part of the body that is allowed to lean. */
    model.spine.rotation.z = model.bank;

    /* ── the attack ────────────────────────────────────────
       A swing is three movements, not one pose. The old code held
       the arm at a single angle for the whole of the attack, so
       the blade hung in the air and the figure looked like it was
       holding a tray.

       Now the arm winds up, drives through, and settles, and the
       whole body joins in: the shoulders turn into the swing, the
       weight shifts onto the front foot, and the torso uncoils.
       The blade's own angle is read from the attack's swing
       direction, so a backhand and a forehand are different
       movements. */
    if (model.weapon) {
      if (attacking) {
        const a = e.attack;
        const heavy = a.kind === 'heavy';
        const dir = atkDir;
        /* The three phases, each with its own curve. This was worked
           out ABOVE, before the legs were solved, because the pelvis
           turns with the blow and the legs are solved against the
           pelvis. */
        const swing = atkSwing;   // -1 = wound up behind, +1 = driven through
        const weight = atkWeight; // how far the body has committed

        /* The arm carries the blade up and over. A heavy swing
           goes further and slower. */
        const reach = heavy ? 1.45 : 1.05;
        model.armR.rotation.x = -0.30 + swing * reach;
        if (model.elbowR) {
          /* The elbow straightens as the cut lands — a bent elbow
             throws the swing away. */
          model.elbowR.rotation.x = -0.55 + Math.abs(swing) * 0.42;
        }
        /* The blade's angle in the hand follows the swing. It swings
           AROUND the way the armament is carried, not away from it. */
        model.weapon.rotation.x = model.weaponMountX - swing * 0.30;
        model.weapon.rotation.z = swing * 0.22 * dir;

        /* The shoulders turn into the blow, and the hips went the
           other way above — the same counter-rotation the walk has,
           but larger and driven by the swing rather than by the
           stride. The weight is in there too: the body commits onto
           the front foot as the blade comes through. */
        model.spine.rotation.y = -twist + swing * 0.34 * dir;
        model.inner.rotation.z += -swing * 0.10 * dir;
        /* The hips also carry the body's weight over the front foot,
           which is a lean and not a twist — it is a small roll in the
           direction the blow is going. */
        model.inner.rotation.z += weight * 0.05 * dir;

        if (model.weaponKind === 'spear') {
          /* A spear is thrust, not swung: it punches straight out
             and comes back. */
          const thrust = a.phase === 'active'
            ? Math.sin(Math.PI * U.clamp(a.t / Math.max(0.0001, a.active), 0, 1))
            : 0;
          model.weapon.position.z = thrust * 26;
          model.armR.rotation.x = -1.15 + thrust * 0.25;
        } else {
          model.weapon.position.z = 0;
        }

        /* How the armament is USED is a property of the armament, not
           of the hand it happens to be in — the hands can swap. */
        const pose = AC.DATA.poseOf ? AC.DATA.poseOf(model.weaponKind) : 'blade';

        if (pose === 'censer') {
          model.armR.rotation.x = -1.15 + swing * 0.4;
        } else if (pose === 'gun') {
          /* A gun is raised to the eye and fired, not swung. */
          model.armR.rotation.x = -1.5;
          if (model.elbowR) model.elbowR.rotation.x = -0.5;
        } else if (pose === 'buckler') {
          /* A guard comes up to cover the body and slams forward. */
          model.armR.rotation.x = -0.95 + swing * 0.30;
          model.armR.rotation.z = 0.34;
          if (model.elbowR) model.elbowR.rotation.x = -1.05;
        } else if (pose === 'wand') {
          /* A casting is pointed, not swung. */
          model.armR.rotation.x = -1.28 + swing * 0.22;
          if (model.elbowR) model.elbowR.rotation.x = -0.30;
          model.weapon.rotation.x = model.weaponMountX;
        }
      } else {
        /* Rest pose: the weapon arm is carried forward and a little
           up, the way a blade is held at the ready. It is NOT
           hanging straight down — a hanging arm puts the tip of the
           sword through the ground, which is exactly what a
           pendulum pose does.

           It still counter-swings a little so the whole figure moves
           as one body. */
        model.armR.rotation.x = -0.34 + sw * 0.2 * amp;
        if (model.elbowR) {
          model.elbowR.rotation.x = -0.62 - Math.max(0, -sw) * 0.28 * amp;
        }
        model.weapon.rotation.x = model.weaponMountX;
        model.weapon.rotation.z = 0;
        model.weapon.position.z = 0;
      }
    } else if (attacking) {
      model.armR.rotation.x = -0.95;
      model.armL.rotation.x = -0.75;
    }

    /* ── the off-hand ───────────────────────────────────────
       The left arm has its own swing. It works on the same
       three-phase curve as the main arm, but mirrored: the off-hand
       sweeps the opposite way, which is what stops a two-armed
       figure from looking like a windmill.

       The two arms are independent, so the off-hand can be mid-strike
       while the main arm is still in its recovery — and both poses
       have to be able to hold at once. The main arm's pose is
       therefore written first and the off-hand only overrides the
       LEFT arm, which the main swing never touches. */
    if (model.offWeapon) {
      const off = e.offAttack;
      if (off) {
        const odir = off.swingDir || 1;
        let oswing = 0;
        if (off.phase === 'windup') {
          const t = U.smooth(U.clamp(off.t / Math.max(0.0001, off.windup), 0, 1));
          oswing = -0.75 * t;
        } else if (off.phase === 'active') {
          const t = U.clamp(off.t / Math.max(0.0001, off.active), 0, 1);
          const e2 = 1 - Math.pow(1 - t, 2.4);
          oswing = -0.75 + 1.75 * e2;
        } else {
          const t = U.clamp(off.t / Math.max(0.0001, off.recovery), 0, 1);
          const e2 = 1 - Math.pow(1 - t, 2.6);
          oswing = 0.95 - 0.95 * e2;
        }

        const heavy = off.kind === 'heavy';
        const oreach = heavy ? 1.25 : 0.92;
        model.armL.rotation.x = -0.22 + oswing * oreach;
        model.armL.rotation.z = -0.10 + oswing * 0.12 * odir;
        if (model.elbowL) {
          model.elbowL.rotation.x = -0.50 + Math.abs(oswing) * 0.36;
        }
        model.offWeapon.rotation.x = model.offMountX - oswing * 0.26;
        model.offWeapon.rotation.z = oswing * 0.20 * odir;

        /* A buckler is brought up to cover the face, not swung. */
        const opose = AC.DATA.poseOf ? AC.DATA.poseOf(model.offWeaponKind) : 'blade';
        if (opose === 'buckler') {
          model.armL.rotation.x = -0.95 + oswing * 0.30;
          model.armL.rotation.z = -0.34;
          if (model.elbowL) model.elbowL.rotation.x = -1.05;
        } else if (opose === 'wand' || opose === 'gun' || opose === 'censer') {
          /* A casting is pointed, not swung. */
          model.armL.rotation.x = -1.28 + oswing * 0.22;
          model.armL.rotation.z = -0.06;
          if (model.elbowL) model.elbowL.rotation.x = -0.30;
          model.offWeapon.rotation.x = model.offMountX;
        }
      } else {
        /* The off-hand rests close to the body, ready. It still
           counter-swings a little with the stride.

           A guard is not held like a blade, though — it is held
           across the body with its face out, which is both how a
           shield is actually carried and the only way it reads
           from behind the pilgrim. */
        const opose0 = AC.DATA.poseOf ? AC.DATA.poseOf(model.offWeaponKind) : 'blade';
        if (opose0 === 'buckler') {
          model.armL.rotation.x = -0.62 + sw * 0.16 * amp;
          model.armL.rotation.z = -0.30;
          if (model.elbowL) model.elbowL.rotation.x = -0.95;
          model.offWeapon.rotation.x = model.offMountX;
          model.offWeapon.rotation.z = 0;
        } else if (opose0 === 'wand' || opose0 === 'gun' || opose0 === 'censer') {
          /* A casting is carried low and ready, muzzle down. */
          model.armL.rotation.x = -0.30 + sw * 0.18 * amp;
          model.armL.rotation.z = -0.12;
          if (model.elbowL) model.elbowL.rotation.x = -0.70;
          model.offWeapon.rotation.x = model.offMountX;
          model.offWeapon.rotation.z = 0;
        } else {
          model.armL.rotation.x = -0.18 + sw * 0.22 * amp;
          model.armL.rotation.z = -0.08;
          if (model.elbowL) {
            model.elbowL.rotation.x = -0.60 - Math.max(0, sw) * 0.30 * amp;
          }
          model.offWeapon.rotation.x = model.offMountX;
          model.offWeapon.rotation.z = 0;
        }
      }
    }

    /* ── cape ──────────────────────────────────────────────
       The cape trails the motion: it lifts and swings with the
       stride, and flares when the pilgrim is running.

       The heights here are in INNER space — the same space the body
       was measured in — so they are shifted by the spine's offset
       before being handed to the cape, which hangs off the spine
       and lives in spine space. */
    if (model.cape) {
      const flare = amp * (0.16 + (speed > 320 ? 0.16 : 0));
      model.cape.rotation.x = 0.05 + flare + sw * 0.05 * amp;
      model.cape.rotation.z = -sw * 0.09 * amp;
      // the cloak lifts off the back as the pilgrim moves
      model.cape.position.z = -4.2 - amp * 1.4;
      model.cape.position.y = 28.6 + amp * 0.6 - 16;
    }

    if (model.motes) {
      for (let i = 0; i < model.motes.length; i++) {
        const a = time * 1.3 + (i / model.motes.length) * TAU;
        model.motes[i].position.set(Math.cos(a) * 11, 26 + Math.sin(a * 2) * 4 - 16, Math.sin(a) * 11);
      }
    }

    if (model.aura) {
      const phase2 = e.isBoss && e.phase === 2;
      const s = 1 + Math.sin(time * 2.4) * 0.06;
      model.aura.scale.setScalar(s);
      model.aura.material.opacity = (phase2 ? 0.42 : 0.24) + Math.sin(time * 3) * 0.05;
    }

    /* ── the halo turns with the body and brightens when it is angry ── */
    if (model.halo) {
      const rage = e.phase === 2 ? 1 : 0;
      model.halo.rotation.z = time * 0.5;
      model.halo.material.opacity = 0.4 + rage * 0.3 + Math.sin(time * 2.1) * 0.08;
      model.halo.scale.setScalar(1 + rage * 0.16 + Math.sin(time * 1.7) * 0.03);
    }

    if (model.ward) {
      const p = e;
      model.ward.visible = !!p.shield && p.shield > 0;
      if (model.ward.visible) {
        model.ward.material.opacity = 0.07 + Math.sin(time * 5) * 0.025;
        model.ward.scale.setScalar(1 + Math.sin(time * 4) * 0.03);
      }
    }
    if (model.castRing) {
      const p = e;
      const a = p.castFlash > 0 ? p.castFlash / 0.4 : 0;
      model.castRing.position.y = 1.2 - (e.z || 0);
      model.castRing.material.opacity = a * 0.5;
      model.castRing.visible = a > 0.01;
      if (model.castRing.visible) {
        const s = 1 + (1 - a) * 1.4;
        model.castRing.scale.setScalar(s);
      }
    }
    if (model.ring) {
      model.ring.position.y = 0.5 - (e.z || 0);
      model.ring.material.opacity = (e.iframeTimer > 0 ? 0.5 : 0.24) + Math.sin(time * 2.2) * 0.03;
    }

    const flash = Math.max(e.hitFlash || 0, e.hurtFlash || 0);
    setFlash(model, flash > 0 ? Math.min(1, flash * 4.5) : 0);

    if (AC.HumanMotion) AC.HumanMotion.finish(model, e, dt);
    updateSlash(model, e, dt);
  }

  function updateHoundModel(model, e, dt) {
    const root = model.root;
    root.position.set(e.x, groundAt(e.x, e.y), e.y);
    root.rotation.y = Math.PI / 2 - (e.facing || 0);

    const dx = e.x - model.lastX;
    const dz = e.y - model.lastY;
    const speed = Math.sqrt(dx * dx + dz * dz) / Math.max(dt, 0.0001);
    model.lastX = e.x;
    model.lastY = e.y;

    const moving = speed > 25 && e.alive;
    model.walkPhase += Math.min(speed, 400) * dt * 0.11;
    const sw = Math.sin(model.walkPhase);
    const legs = model.legs;
    if (legs) {
      legs[0].rotation.x = sw * 0.7;
      legs[1].rotation.x = -sw * 0.7;
      legs[2].rotation.x = -sw * 0.7;
      legs[3].rotation.x = sw * 0.7;
    }
    model.body.position.y = 12 + (moving ? Math.abs(Math.sin(model.walkPhase * 2)) * 0.9 : Math.sin(time * 2 + model.phase) * 0.3);
    if (!e.alive) {
      const t = Math.min(1, (e.deadT || 0) * 2.2);
      model.body.rotation.z = -Math.PI / 2 * U.smooth(t);
      model.body.position.y = 12 - Math.min(10, (e.deadT || 0) * 5);
      root.position.y = -Math.min(2, Math.max(0, (e.deadT || 0) - 2.2)) * 4;
    } else {
      model.body.rotation.z = 0;
      root.position.y = 0;
    }
    if (e.state === 'active' && e.attack && e.attack.dash) {
      model.body.rotation.x = 0.12;
    } else {
      model.body.rotation.x = 0;
    }

    const flash = Math.max(e.hitFlash || 0, 0);
    setFlash(model, flash > 0 ? Math.min(1, flash * 4.5) : 0);
  }

  function updateSlash(model, e, dt) {
    const slash = model.slash;
    if (!slash) return;
    const a = e.attack;
    // Field bosses carry no `weapon` record and their attacks describe
    // themselves, so the player-style slash arc does not apply to them.
    if (!a || e.dead || !e.weapon || e.weapon.ranged) {
      slash.visible = false;
      return;
    }
    let alpha = 0;
    if (a.phase === 'active') {
      const t = U.clamp(a.t / Math.max(0.0001, a.active), 0, 1);
      alpha = 0.16 * (1 - t * 0.3);
    } else if (a.phase === 'recovery') {
      const t = U.clamp(a.t / Math.max(0.0001, a.recovery), 0, 1);
      alpha = 0.07 * (1 - t);
    }
    if (alpha <= 0.005) {
      slash.visible = false;
      return;
    }
    const reach = a.data.reach || e.weapon.reach;
    const arc = a.data.arc || e.weapon.arc;
    const geo = sectorGeometry(arc, reach * 0.55, reach, 26);
    if (slash.geometry !== geo) {
      slash.geometry = geo;
    }
    slash.visible = true;
    slash.material.opacity = alpha;
    slash.position.set(e.x, 17 + (e.z || 0), e.y);
    slash.rotation.y = -a.angle;
  }

  /* ─────────────────── entity model lifecycle ─────────────── */

  function disposeModel(model) {
    if (!model) return;
    scene.remove(model.root);
    const seen = new Set();
    model.root.traverse((o) => {
      if (o.geometry && !o.userData.sharedGeo && !o.geometry.userData.characterShared) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) {
          if (!seen.has(m)) { seen.add(m); m.dispose(); }
        }
      }
    });
    if (model.slash) {
      scene.remove(model.slash);
      model.slash.material.dispose();
    }
  }

  function ensurePlayerModel(game) {
    const p = game.player;
    if (!p) {
      if (playerModel) {
        disposeModel(playerModel);
        playerModel = null;
      }
      return null;
    }
    /* The model is rebuilt when the armament changes — including a
       swap, which moves BOTH weapons between the hands — and when the
       armour changes, because the armour is part of the rig rather
       than a hat on top of it. */
    const secId = p.secondary ? p.secondary.id : null;
    const armSig = armourSignature(p.armour);
    if (!playerModel || playerModel.entity !== p ||
        playerModel.weaponKind !== p.weapon.id ||
        playerModel.offWeaponKind !== secId ||
        playerModel.armourSig !== armSig) {
      if (playerModel) disposeModel(playerModel);
      makePlayerModel(p);
    }
    return playerModel;
  }

  /* A short signature of what the pilgrim is wearing, so the renderer
     can tell at a glance whether the armour has changed. */
  function armourSignature(armour) {
    if (!armour) return '';
    let s = '';
    for (const slot of ['chest', 'head', 'charm']) {
      s += armour[slot] ? armour[slot].id : '-';
      s += '|';
    }
    return s;
  }

  function syncEnemies(game, dt) {
    const present = new Set(game.enemies);
    for (const e of game.enemies) {
      let m = models.get(e);
      if (!m) {
        m = makeEnemyModel(e);
        m.entity = e;
        models.set(e, m);
        scene.add(m.root);
      }
      if (m.kind === 'hound') updateHoundModel(m, e, dt);
      else updateHumanoid(m, e, dt);
    }
    for (const [e, m] of models) {
      if (!present.has(e)) {
        disposeModel(m);
        models.delete(e);
      }
    }
  }

  /* ───────────────────── attack telegraphs ───────────────── */

  function ensureTelegraph(e) {
    let t = telegraphs.get(e);
    if (t) return t;

    const sectorMat = basic('#c03440', {
      transparent: true, opacity: 0.2, blending: THREE.NormalBlending,
      depthWrite: false, side: THREE.DoubleSide,
    });
    const sector = new THREE.Mesh(sectorGeometry(1.6, 0.16, 1, 26), sectorMat);
    sector.visible = false;
    sector.position.y = 0.8;

    const discMat = basic('#c03440', {
      transparent: true, opacity: 0.15, blending: THREE.NormalBlending,
      depthWrite: false, side: THREE.DoubleSide,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.visible = false;

    const ringMat = basic('#e05663', {
      transparent: true, opacity: 0.4, blending: THREE.NormalBlending,
      depthWrite: false, side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 64), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.1;
    ring.visible = false;

    const laneMat = basic('#c03440', {
      transparent: true, opacity: 0.16, blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const lane = new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 1), laneMat);
    lane.visible = false;

    const group = new THREE.Group();
    group.add(sector, disc, ring, lane);
    scene.add(group);

    t = { group, sector, disc, ring, lane, sectorMat, discMat, ringMat, laneMat, arc: -1, reach: -1 };
    telegraphs.set(e, t);
    return t;
  }

  function setTelegraph(e, t, opts) {
    t.group.position.set(e.x, 0.9, e.y);
    t.group.rotation.y = -(e.facing || 0);
    t.group.visible = true;
    t.sector.visible = false;
    t.disc.visible = false;
    t.ring.visible = false;
    t.lane.visible = false;

    if (opts.type === 'sector') {
      const arc = opts.arc;
      if (Math.abs(t.arc - arc) > 0.01) {
        t.sector.geometry = sectorGeometry(arc, 0.16, 1, 26);
        t.arc = arc;
      }
      t.sector.visible = true;
      t.sector.scale.set(opts.reach, 1, opts.reach);
      t.sectorMat.opacity = opts.alpha;
    } else if (opts.type === 'disc') {
      t.disc.visible = true;
      t.disc.scale.set(opts.radius, opts.radius, 1);
      t.discMat.opacity = opts.alpha * 0.6;
      t.ring.visible = true;
      t.ring.scale.set(opts.radius, opts.radius, 1);
      t.ringMat.opacity = opts.alpha;
    } else if (opts.type === 'lane') {
      t.lane.visible = true;
      t.lane.scale.set(opts.length, 1, opts.width);
      t.lane.position.set(opts.length / 2, 0.4, 0);
      t.laneMat.opacity = opts.alpha * 0.8;
      t.ring.visible = false;
    }
  }

  function syncTelegraphs(game) {
    const seen = new Set();
    for (const e of game.enemies) {
      if (!e.alive) continue;
      let show = false;

      if (e.fieldBoss && e.action && (e.state === 'windup' || e.state === 'active')) {
        const act = e.action;
        const t = e.state === 'windup'
          ? U.clamp(e.stateT / Math.max(0.0001, act.windup), 0, 1)
          : 1;
        const alpha = 0.06 + t * 0.24;
        const tg = ensureTelegraph(e);
        seen.add(e);
        if (act.kind === 'cleave') {
          setTelegraph(e, tg, {
            type: 'sector', arc: act.arc, reach: act.reach,
            alpha: e.state === 'active' ? 0.26 : alpha,
          });
        } else if (act.kind === 'slam' || act.kind === 'storm') {
          setTelegraph(e, tg, { type: 'disc', radius: act.maxR, alpha: 0.05 + t * 0.16 });
        } else if (act.kind === 'charge') {
          setTelegraph(e, tg, { type: 'lane', length: 620, width: 120, alpha });
        } else {
          tg.group.visible = false;
        }
        show = true;
      } else if (e.isBoss && e.action && (e.state === 'windup' || e.state === 'active')) {
        const act = e.action;
        const t = e.state === 'windup'
          ? U.clamp(e.stateT / Math.max(0.0001, act.windup), 0, 1)
          : 1;
        const alpha = 0.06 + t * 0.22;
        const tg = ensureTelegraph(e);
        seen.add(e);
        if (act.kind === 'cleave') {
          setTelegraph(e, tg, {
            type: 'sector', arc: act.arc, reach: act.reach,
            alpha: e.state === 'active' ? 0.24 : alpha,
          });
        } else if (act.kind === 'slam' || act.kind === 'storm') {
          setTelegraph(e, tg, { type: 'disc', radius: act.maxR, alpha: 0.05 + t * 0.14 });
        } else if (act.kind === 'charge') {
          setTelegraph(e, tg, { type: 'lane', length: 560, width: 124, alpha: alpha });
        } else if (act.kind === 'summon') {
          setTelegraph(e, tg, { type: 'disc', radius: 220 * (0.6 + t * 0.4), alpha: alpha * 0.8 });
        } else {
          tg.group.visible = false;
        }
        show = true;
      } else if (!e.isBoss && e.attack && (e.state === 'windup' || e.state === 'active')) {
        const t = e.state === 'windup'
          ? U.clamp(e.stateT / Math.max(0.0001, e.attack.windup), 0, 1)
          : 1;
        const reach = e.def.lunge ? 158 : e.attack.reach;
        const arc = e.def.lunge ? 1.1 : e.attack.arc;
        const tg = ensureTelegraph(e);
        seen.add(e);
        setTelegraph(e, tg, {
          type: 'sector', arc, reach,
          alpha: e.state === 'active' ? 0.16 : 0.04 + t * 0.24,
        });
        show = true;
      }

      if (!show) {
        const tg = telegraphs.get(e);
        if (tg) tg.group.visible = false;
      }
    }

    for (const [e, t] of telegraphs) {
      if (!game.enemies.includes(e)) {
        scene.remove(t.group);
        t.group.traverse((o) => {
          // sector geometry is cached and shared — only dispose materials
          if (o.material) o.material.dispose();
        });
        telegraphs.delete(e);
      }
    }
  }

  /* ───────────────────── shockwaves / shots ──────────────── */

  function syncShockwaves(game) {
    const live = new Set(game.shockwaves);
    for (const s of game.shockwaves) {
      let mesh = waveMeshes.get(s);
      if (!mesh) {
        const mat = basic(s.color, {
          transparent: true, opacity: 0.6,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        });
        mesh = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64), mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 1.1;
        scene.add(mesh);
        waveMeshes.set(s, mesh);
      }
      mesh.position.x = s.x;
      mesh.position.z = s.y;
      mesh.scale.set(s.r, s.r, 1);
      mesh.material.opacity = 0.2 + 0.45 * U.clamp(1 - s.r / s.maxR, 0, 1);
    }
    for (const [s, mesh] of waveMeshes) {
      if (!live.has(s)) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
        waveMeshes.delete(s);
      }
    }
  }

  function syncProjectiles(game) {
    const live = new Set(game.projectiles);
    for (const p of game.projectiles) {
      let g = projMeshes.get(p);
      if (!g) {
        g = new THREE.Group();
        const orb = new THREE.Mesh(
          new THREE.IcosahedronGeometry(p.radius, 1),
          basic(p.color, { transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        g.add(orb);
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(p.radius * 2.2, 10, 8),
          basic(p.color, { transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        g.add(halo);
        const trail = new THREE.Mesh(
          new THREE.CylinderGeometry(p.radius * 0.55, 0.4, 42, 6),
          basic(p.color, { transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        trail.rotation.x = Math.PI / 2;
        trail.position.z = -24;
        g.add(trail);
        if (p.type === 'lance') {
          const head = new THREE.Mesh(
            new THREE.ConeGeometry(p.radius * 0.8, 28, 5),
            basic(p.color, { transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })
          );
          head.rotation.x = Math.PI / 2;
          head.position.z = 14;
          g.add(head);
        }
        g.rotation.y = Math.PI / 2 - p.angle;
        scene.add(g);
        projMeshes.set(p, g);
      }
      g.position.set(p.x, 17, p.y);
      g.rotation.y = Math.PI / 2 - p.angle;
    }
    for (const [p, g] of projMeshes) {
      if (!live.has(p)) {
        scene.remove(g);
        g.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
        projMeshes.delete(p);
      }
    }
  }

  /* ───────────────────────── camera ──────────────────────── */

  function updateCamera(game, dt, titleMode) {
    const V = AC.Views;
    const mode = V ? V.mode : 0;

    if (!titleMode) {
      if (mode === 0) {
        // Classic free view: middle-drag orbits, wheel zooms, C recentres.
        const m = AC.Input.mouse;
        if (m.middle && (m.dx !== 0 || m.dy !== 0)) {
          camYaw -= m.dx * 0.005;
          camPitch = U.clamp(camPitch - m.dy * 0.0036, CAM_MIN_PITCH, CAM_MAX_PITCH);
        }
        if (m.wheel) {
          camDist = U.clamp(camDist + m.wheel * 0.45, CAM_MIN_DIST, CAM_MAX_DIST);
        }
        if (AC.Input.justPressed('KeyX') && game.player) {
          const f = game.player.facing;
          camYaw = Math.atan2(-Math.cos(f), -Math.sin(f));
        }
      } else {
        // Look modes: the mouse pans the whole view (views.js already
        // consumed the movement this frame).
        camYaw = V.yaw;
        camPitch = V.pitch;
      }
      game.camYaw = camYaw;
    }

    if (titleMode) {
      const a = time * 0.055 + 1.3;
      wantPos.set(Math.sin(a) * 420, 235 + Math.sin(time * 0.17) * 10, Math.cos(a) * 420 + 40);
      wantLook.set(0, 50, -160);
    } else if (mode === 2) {
      // First person: stand in the pilgrim's eyes.
      const p = game.player;
      const pz = p.z || 0;
      const dir = V.direction();
      const shake = game.cam.shake || 0;
      const eyeY = groundAt(p.x, p.y) + pz + ((playerModel && playerModel.eyeHeight) || 35.6);
      wantPos.set(
        p.x + Math.sin(time * 37) * shake * 0.35,
        eyeY + Math.cos(time * 41) * shake * 0.22,
        p.y
      );
      wantLook.set(
        p.x + dir.x * 120,
        eyeY + dir.y * 120,
        p.y + dir.z * 120
      );
    } else if (mode === 1) {
      // Third person: an over-the-shoulder orbit that follows the look.
      const p = game.player;
      const pz = p.z || 0;
      const dir = V.direction();
      const shake = game.cam.shake || 0;
      /* The look-at point leads the pilgrim by a little, so the figure
         sits slightly below the middle of the frame and the world in
         front of them is visible. The lead has to scale with the
         camera distance: a fixed lead puts the pilgrim off the bottom
         of the screen as soon as the camera is pulled in, which is
         exactly when the player most wants to look at their own
         character. */
      const dist0 = V.dist || 210;
      const lead = U.clamp(dist0 * 0.14, 8, 34);
      /* The camera frames the FIGURE, so the aim point has to be at
         the figure's own height above the ground IT is standing on.

         A fixed world height only works where the ground is at y=0.
         Everywhere else the camera looks at empty air above the
         pilgrim's head, and the pilgrim slides off the bottom of the
         screen — which is exactly what was happening: the ground
         under the pilgrim sat at -10 units, the aim was at 42, and
         the feet measured NDC y = -1.24, well outside the frame. */
      const feetY = groundAt(p.x, p.y) + pz;
      const figH = (playerModel && playerModel.height) || 46;
      const aimX = p.x + dir.x * lead;
      const aimY = feetY + figH * 0.55;
      const aimZ = p.y + dir.z * lead;
      let dist = dist0;
      let cx = aimX - dir.x * dist;
      let cz = aimZ - dir.z * dist;
      /* The camera sits a little above the aim and looks down at it.
         The floor under the camera is the ground the camera is
         actually over, not the pilgrim's ground — otherwise the
         camera buries itself in a hillside. */
      const camFloor = (x, z) => groundAt(x, z) + 7;
      let cy = Math.max(camFloor(cx, cz), aimY - dir.y * dist + 12);
      // Pull in if a wall or house would swallow the camera.
      let guard = 0;
      while (dist > 74 && guard++ < 24 && AC.World.hitsSolid(cx, cz, 10)) {
        dist -= 16;
        cx = aimX - dir.x * dist;
        cz = aimZ - dir.z * dist;
        cy = Math.max(camFloor(cx, cz), aimY - dir.y * dist + 12);
      }
      wantPos.set(
        cx + Math.sin(time * 37) * shake * 0.45,
        cy + Math.cos(time * 41) * shake * 0.3,
        cz
      );
      wantLook.set(aimX, aimY, aimZ);
    } else {
      const p = game.player;
      const shake = game.cam.shake || 0;
      const cosP = Math.cos(camPitch);
      const sinP = Math.sin(camPitch);
      const fwdX = -Math.sin(camYaw);
      const fwdZ = -Math.cos(camYaw);
      wantPos.set(
        p.x + Math.sin(camYaw) * cosP * camDist + Math.sin(time * 37) * shake * 0.45,
        sinP * camDist + 22 + Math.cos(time * 41) * shake * 0.3,
        p.y + Math.cos(camYaw) * cosP * camDist
      );
      wantLook.set(
        p.x + fwdX * 70,
        CAM_LOOK_Y + 4,
        p.y + fwdZ * 70
      );
    }
    const kp = 1 - Math.exp(-(titleMode ? 1.4 : mode === 2 ? 26 : 12) * dt);
    const kl = 1 - Math.exp(-(titleMode ? 1.4 : mode === 2 ? 30 : 14) * dt);
    camPos.lerp(wantPos, kp);
    camLook.lerp(wantLook, kl);
    camPos.y = Math.max(camPos.y, 24);
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    // A wider field of view in first person; eased so switching is gentle.
    const targetFov = titleMode ? 55 : mode === 2 ? 74 : 60;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = U.damp(camera.fov, targetFov, 7, dt);
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();

    /* The key light is placed by updateDayCycle, which hangs it off the
       same direction as the visible sun disc, so the two can never
       disagree. It follows the CAMERA rather than the pilgrim, so the
       shadow frustum's edge is always behind the player. Nothing to do
       here — including on the title screen, where the camera orbits and
       the light goes with it. */
    if (playerLight) {
      if (!titleMode && game.player) {
        // The player is the first emitter in our pool and always gets
        // light while in the world, so it uses its own slot rather
        // than waiting for distance sorting.
        const s = playerLight;
        s.x = game.player.x;
        s.y = 48;
        s.z = game.player.y;
        s.intensity = 0.3;
      } else {
        playerLight.intensity = 0;
      }
    }
    if (rimLight) {
      rimLight.position.set(camera.position.x + 30, camera.position.y + 80, camera.position.z + 60);
      rimLight.target.position.copy(camLook);
      rimLight.target.updateMatrixWorld();
    }
  }

  /* ─────────────────────── environment ───────────────────── */

  const NIGHT_SUN_COLOR = new THREE.Color('#afbbe6');
  const DAY_SUN_COLOR = new THREE.Color('#fff1d6');
  const DUSK_SUN_COLOR = new THREE.Color('#ff9a5a');
  const NIGHT_FOG_COLOR = new THREE.Color('#0d0a15');
  const DAY_FOG_COLOR = new THREE.Color('#a6afba');
  const RAIN_FOG_COLOR = new THREE.Color('#5b6470');
  const NIGHT_HEMI_SKY = new THREE.Color('#565377');
  const DAY_HEMI_SKY = new THREE.Color('#b8c4d6');
  const NIGHT_HEMI_GROUND = new THREE.Color('#151220');
  const DAY_HEMI_GROUND = new THREE.Color('#536d3b');

  /** Drive sky, sun, fog, stars and lamps from AC.Weather. */
  function updateDayCycle(dt, game) {
    const wth = AC.Weather;
    if (!wth) return;
    const day = wth.daylight();
    const tw = wth.twilight();
    const rain = wth.rain();
    const storm = wth.isStorm() ? 1 : 0;
    const flash = wth.flash || 0;

    // A title → game or load transition must not keep the previous sky
    // for several slow GPU frames while the paint timer counts down.
    if (skyLastPhase === null || Math.abs(wth.phase - skyLastPhase) > 0.04) skyPaintTimer = 0;
    skyLastPhase = wth.phase;
    skyPaintTimer -= dt;
    if (skyPaintTimer <= 0) {
      skyPaintTimer = 0.35;
      paintSky();
    }

    if (sun) {
      /* The key light has to DOMINATE. If the skylight is as strong
         as the sun, every shadow in the world is filled in by
         ambient and the ground has no form at all — which is exactly
         what "flat" looks like. So the sun runs hot in the day and
         the ambient stays low.

         At night the balance flips: the sun is the moon, dim and
         cold, and the ambient is what little there is. */
      sun.intensity = Math.max(0.03, (0.12 + 1.75 * day) * (1 - 0.45 * rain) + flash * 0.9);
      sun.color.copy(NIGHT_SUN_COLOR).lerp(DAY_SUN_COLOR, day).lerp(DUSK_SUN_COLOR, tw * 0.55);
    }
    if (hemiLight) {
      /* Night keeps a floor of skylight. Without it the open world is
         a black void with a few lamps in it, and the terrain the player
         is meant to explore simply cannot be read.

         But only at night. In daylight the sky's own light has to stay
         well under the sun's, or the shadows stop meaning anything. */
      hemiLight.intensity = 0.40 + 0.32 * day - 0.12 * rain + flash * 0.55;
      hemiLight.color.copy(NIGHT_HEMI_SKY).lerp(DAY_HEMI_SKY, day);
      hemiLight.groundColor.copy(NIGHT_HEMI_GROUND).lerp(DAY_HEMI_GROUND, day);
    }
    /* The fill and the rim only ever had a job at night, lifting the
       pilgrim out of the dark. In daylight they only wash the form
       out, so they fade right down. */
    if (fillLight) fillLight.intensity = 0.14 + 0.08 * (1 - day);
    if (rimLight) rimLight.intensity = 0.14 + 0.26 * (1 - day);

    if (scene.fog) {
      /* The fog takes the sky's own horizon colour, so the air and
         the sky are the same air. A fog of a different hue — a cool
         grey under a warm dawn — turns every distant ridge into a
         cold paper cut-out. */
      scene.fog.color.copy(horizonColor);
      if (rain > 0) scene.fog.color.lerp(RAIN_FOG_COLOR, rain * 0.5);
      /* Thin in the clear. The mountains stand three and a half
         thousand units out; a dense fog bleaches them to nothing and
         takes the ground with them. */
      scene.fog.density = 0.00010 + 0.00004 * day + 0.00042 * rain;
    }
    if (scene.background && scene.background.isColor) {
      scene.background.copy(horizonColor).multiplyScalar(0.82 + 0.12 * day);
    }
    if (renderer) renderer.toneMappingExposure = 1.08 - 0.02 * day + 0.06 * storm;

    // Let the daylight through the CSS vignette; nights keep their gloom.
    if (vignetteEl) {
      vignetteEl.style.opacity = String(U.clamp(0.24 + 0.76 * (1 - day) + 0.12 * rain, 0.12, 1));
    }

    if (starPoints) starPoints.material.opacity = 0.8 * (1 - day) * (1 - 0.65 * rain);
    if (moonSprite) moonSprite.material.opacity = 0.5 * (1 - day);
    if (moonDisc) moonDisc.material.opacity = 0.95 * (1 - day);

    /* The dome and the old sky sphere ride with the camera, so neither
       can be walked out of. The dome's horizon stays on the world's
       horizon because it only moves horizontally. */
    if (skyDome && game.player) {
      skyDome.position.set(game.player.x, 0, game.player.y);
    }
    if (skyMesh && game.player) {
      skyMesh.position.set(game.player.x, 0, game.player.y);
    }

    /* ── one sun ──────────────────────────────────────────────
       The disc you can see in the sky and the light that shades the
       world have to come from the same place. If they do not, every
       shadow in the game points the wrong way — and the eye catches
       that long before it can say why the picture feels wrong.

       So there is one direction, computed once here, and both the
       disc and the key light are hung off it. They cannot disagree
       because they are the same number. */

    const px = game.player ? game.player.x : 0;
    const pz = game.player ? game.player.y : 0;
    const ang = (wth.phase - 0.25) * TAU;

    /* The bearing the sun rides: an ellipse that swings from due
       east at dawn to due west at dusk, with the north always a
       little ahead of it. */
    const hx = Math.cos(ang) * 2600;
    const hz = -2200;

    /* The elevation, clamped. A sun straight overhead gives every
       object a shadow the size of a coin, and a world lit from
       directly above has no form at all — every slope faces the same
       brightness. A sun four degrees above the horizon, on the other
       hand, throws a shadow fourteen times the height of the thing
       casting it, and the shadow runs out of the shadow camera.
       The useful range is roughly ten to seventy degrees. */
    const elev = wth.elevation();
    const pitch = U.clamp(Math.asin(U.clamp(elev, -1, 1)), 0.18, 1.2);

    const hlen = Math.hypot(hx, hz) || 1;
    const dirX = (hx / hlen) * Math.cos(pitch);
    const dirY = Math.sin(pitch);
    const dirZ = (hz / hlen) * Math.cos(pitch);

    if (sunSprite && sunDisc) {
      /* The disc sits well inside the sky dome, on the same ray. */
      const R = 3300;
      const sx = px + dirX * R;
      const sy = dirY * R;
      const sz = pz + dirZ * R;
      sunSprite.position.set(sx, sy, sz);
      sunDisc.position.set(sx, sy, sz);
      const vis = day * (1 - 0.7 * rain);
      sunSprite.material.opacity = 0.20 * vis + flash * 0.3;
      sunDisc.material.opacity = 0.88 * vis;
      sunSprite.visible = sunDisc.visible = sy > -200 && vis > 0.01;
    }

    if (sun && sunTarget) {
      /* The light stands a fixed way off from the scene, because a
         shadow camera has to reach the ground from wherever the
         light is standing, and a shadow frustum sized for a nearby
         light is a shadow frustum sized for a close view.

         At night the disc is gone and the moon takes over, and the
         moon sits to the north-west. The key light follows it there,
         so the shadows under a night sky fall the way the visible
         moon says they should. */
      const nightBlend = U.clamp(1 - day * 2, 0, 1);
      let lx = dirX, ly = dirY, lz = dirZ;
      if (nightBlend > 0) {
        const mlen = Math.hypot(-1500, 1850, -2400);
        const mx = -1500 / mlen, my = 1850 / mlen, mz = -2400 / mlen;
        lx = lx * (1 - nightBlend) + mx * nightBlend;
        ly = ly * (1 - nightBlend) + my * nightBlend;
        lz = lz * (1 - nightBlend) + mz * nightBlend;
      }
      const D = 900;

      /* The shadow frustum follows the CAMERA, not the pilgrim.

         A shadow camera has a rectangular footprint, and the ground
         outside it receives no shadow at all. So the boundary of that
         footprint is a straight line across the world — and if it is
         in the picture, the world has a visible edge, which is the
         one thing a landscape must never have.

         Centring it on the camera puts that edge behind the player,
         out of shot, where the fog swallows it anyway. */
      const cx = camera.position.x;
      const cz = camera.position.z;
      sun.position.set(cx + lx * D, ly * D, cz + lz * D);
      sunTarget.position.set(cx, 0, cz);
      sunTarget.updateMatrixWorld();
    }

    for (const w of windowGlows) {
      w.sprite.material.opacity = w.base * (0.42 + 0.58 * (1 - day))
        + Math.sin(time * 2.2 + w.phase) * 0.05;
    }
    for (const l of lampLights) {
      l.light.intensity = l.base * (0.45 + 0.55 * (1 - day))
        + Math.sin(time * 5.1 + l.phase) * 0.08;
    }
  }

  function buildRain() {
    rainPositions = new Float32Array(RAIN_COUNT * 6);
    rainDrops = new Float32Array(RAIN_COUNT * 5);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const o = i * 5;
      rainDrops[o] = U.rand(-420, 420);
      rainDrops[o + 1] = U.rand(0, 320);
      rainDrops[o + 2] = U.rand(-420, 420);
      rainDrops[o + 3] = U.rand(850, 1350);
      rainDrops[o + 4] = U.rand(-45, 45);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xa9c0d8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: true,
    });
    rainLines = new THREE.LineSegments(geo, mat);
    rainLines.frustumCulled = false;
    rainLines.visible = false;
    scene.add(rainLines);
  }

  function updateRain(dt, game) {
    if (!rainLines) return;
    const wth = AC.Weather;
    const amt = wth ? wth.rain() : 0;
    rainLines.visible = amt > 0.02;
    if (!rainLines.visible) return;
    rainLines.material.opacity = 0.36 * amt;

    const p = game.player;
    const cx = p ? p.x : 0;
    const cz = p ? p.y : 0;
    const active = Math.max(40, Math.floor(RAIN_COUNT * Math.min(1, 0.25 + amt)));

    for (let i = 0; i < RAIN_COUNT; i++) {
      const o = i * 5;
      let x = rainDrops[o];
      let y = rainDrops[o + 1];
      let z = rainDrops[o + 2];
      const speed = rainDrops[o + 3];
      const drift = rainDrops[o + 4];

      y -= speed * dt;
      x += drift * dt;
      if (y < 1 || Math.abs(x - cx) > 540 || Math.abs(z - cz) > 540) {
        x = cx + U.rand(-470, 470);
        z = cz + U.rand(-470, 470);
        y = U.rand(170, 340);
      }
      rainDrops[o] = x;
      rainDrops[o + 1] = y;
      rainDrops[o + 2] = z;

      const b = i * 6;
      rainPositions[b] = x;
      rainPositions[b + 1] = y;
      rainPositions[b + 2] = z;
      rainPositions[b + 3] = x + 2.2;
      rainPositions[b + 4] = y + 10;
      rainPositions[b + 5] = z;
    }
    rainLines.geometry.setDrawRange(0, active * 2);
    rainLines.geometry.attributes.position.needsUpdate = true;
  }

  function updateEnvironment(game, dt, titleMode) {
    if (godflameGroup) {
      const lit = (game.sentinelsDown >= 3) || game.bossDefeated;
      const pulse = 0.75 + Math.sin(time * 3.2) * 0.25;
      godflameFire.scale.setScalar((lit ? 1.35 : 0.8) * (0.94 + Math.sin(time * 6) * 0.06));
      godflameFire.rotation.y += dt * 0.6;
      godflameLight.intensity = (lit ? 1.5 : 0.5) * pulse;
      godflameRing.material.opacity = (lit ? 0.38 : 0.16) * pulse;
      godflameLight.color.set(lit ? 0xffb45a : 0xd2703c);
    }
    if (monolithGroup) {
      const pulse = 0.85 + Math.sin(time * 1.7) * 0.15;
      monolithLight.intensity = 0.65 * pulse;
    }
    if (titleSword) {
      titleSword.visible = titleMode;
      if (titleMode) titleSword.rotation.y = Math.sin(time * 0.22) * 0.1;
    }
    if (lostGroup) {
      const lr = game.lostRunes;
      lostGroup.visible = !!lr;
      if (lr) {
        lostGroup.position.set(lr.x, groundAt(lr.x, lr.y), lr.y);
        lostGroup.rotation.y += dt * 0.9;
      }
    }
    if (reticle) {
      const show = !titleMode && game.state === 'playing' && game.mouseWorld;
      reticle.visible = !!show;
      if (show) {
        reticle.position.set(game.mouseWorld.x, 0.7, game.mouseWorld.y);
        const s = 1 + Math.sin(time * 4) * 0.08;
        reticle.scale.setScalar(s);
      }
    }
    if (guideModel) {
      const gd = AC.World.guide;
      const p = game.player;
      if (p) {
        const want = Math.PI / 2 - Math.atan2(p.y - gd.y, p.x - gd.x);
        let turn = want - guideModel.root.rotation.y;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        guideModel.root.rotation.y += turn * Math.min(1, dt * 3.2);
      }
      guideModel.inner.position.y = -16 + Math.sin(time * 1.5) * 0.45;
      guideModel.armR.rotation.x = 0.1 + Math.sin(time * 1.2) * 0.05;
      guideModel.armL.rotation.x = -0.04 + Math.cos(time * 1.1) * 0.05;
      guideModel.head.rotation.y = Math.sin(time * 0.7) * 0.12;

      const pulse = 0.75 + Math.sin(time * 2.4) * 0.25;
      if (guideLight) guideLight.intensity = 0.42 * pulse;
      if (guideLantern) guideLantern.position.y = 66 + Math.sin(time * 2.1) * 1.4;
      if (guideMarker) {
        guideMarker.position.y = 80 + Math.sin(time * 2) * 2.5;
        guideMarker.rotation.y += dt * 1.4;
        guideMarker.material.opacity = 0.55 + Math.sin(time * 2.4) * 0.25;
      }
    }

    updateOpenWorld(dt, time);

    for (const { npc, model } of npcModels) {
      const p = game.player;
      if (p) {
        const d = Math.hypot(p.x - npc.x, p.y - npc.y);
        if (d < 280) {
          const want = Math.PI / 2 - Math.atan2(p.y - npc.y, p.x - npc.x);
          let turn = want - model.root.rotation.y;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          model.root.rotation.y += turn * Math.min(1, dt * 3.4);
        }
      }
      model.inner.position.y = -16 + Math.sin(time * 1.5 + npc.x * 0.01) * 0.4;
      model.armR.rotation.x = 0.1 + Math.sin(time * 1.2 + npc.y * 0.01) * 0.05;
      if (model.elbowR) model.elbowR.rotation.x = -0.34;
      model.head.rotation.y = Math.sin(time * 0.8 + npc.x * 0.02) * 0.1;
      if (model.marker) {
        model.marker.position.y = 76 + Math.sin(time * 2 + npc.y * 0.01) * 2.4;
        model.marker.rotation.y += dt * 1.3;
        model.marker.material.opacity = 0.5 + Math.sin(time * 2.4 + npc.x * 0.01) * 0.22;
      }
    }

    if (portalGroup) {
      portalDisc.rotation.z += dt * 0.35;
      portalDiscBack.rotation.z -= dt * 0.22;
      const s = 1 + Math.sin(time * 2.1) * 0.035;
      portalDisc.scale.setScalar(s);
      portalDisc.material.opacity = 0.82 + Math.sin(time * 3.3) * 0.1;
      portalDiscBack.material.opacity = 0.26 + Math.sin(time * 1.7 + 1) * 0.08;
      portalRing.material.opacity = 0.55 + Math.sin(time * 2.6) * 0.2;
      portalRing.rotation.z += dt * 0.15;
      portalLight.intensity = 1.35 + Math.sin(time * 4.1) * 0.25 + Math.sin(time * 9.3) * 0.08;
      if (portalBeacon) portalBeacon.material.opacity = 0.04 + Math.sin(time * 1.8) * 0.015;
      for (const m of portalMotes) {
        m.a += dt * m.speed;
        m.sprite.position.set(
          Math.cos(m.a) * m.r,
          m.y + Math.sin(time * 1.4 + m.a) * 8,
          Math.sin(m.a) * m.r * 0.35
        );
        m.sprite.material.opacity = 0.4 + Math.sin(time * 3 + m.a) * 0.3;
      }
    }

    updateDayCycle(dt, game);
    updateRain(dt, game);
    updateEmbers(dt, game);
    updateParticles(game);
  }

  /* ────────────────────── overlay canvas ─────────────────── */

  function project(x, y, z) {
    tmpV.set(x, y, z).project(camera);
    if (tmpV.z < -1 || tmpV.z > 1) return null;
    const sx = (tmpV.x * 0.5 + 0.5) * W;
    const sy = (-tmpV.y * 0.5 + 0.5) * H;
    if (sx < -80 || sx > W + 80 || sy < -80 || sy > H + 80) return null;
    return { x: sx, y: sy };
  }

  function drawOverlay(game) {
    if (window.__ovCalls !== undefined) window.__ovCalls++;
    if (!fxCtx) return;
    // Clear in device pixels with an identity transform; a lingering canvas
    // transform or clip must never leave old lightning burning on the layer.
    fxCtx.setTransform(1, 0, 0, 1, 0, 0);
    fxCtx.clearRect(0, 0, fx.width, fx.height);
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!game.player) return;

    camera.updateMatrixWorld();

    for (const e of game.enemies) {
      if (!e.alive || e.isBoss) continue;
      if (e.hp >= e.maxHp && e.hpVisible <= 0) continue;
      const m = models.get(e);
      const h = m ? m.height + 10 : 46;
      const pt = project(e.x, h, e.y);
      if (!pt) continue;
      const elite = !!e.def.elite;
      // Elite and field-boss health is drawn wide enough to read at a
      // glance; a normal foe's bar stays compact so the screen is not
      // a field of red sticks.
      const w = elite ? 96 : 52;
      const bh = elite ? 9 : 6;
      fxCtx.fillStyle = 'rgba(5,4,8,.82)';
      fxCtx.fillRect(pt.x - w / 2 - 1.5, pt.y - 1.5, w + 3, bh + 3);
      const accent = e.def.accent || '#b03b45';
      fxCtx.fillStyle = elite ? accent : '#8e3a42';
      fxCtx.fillRect(pt.x - w / 2, pt.y, w * U.clamp(e.hp / e.maxHp, 0, 1), bh);
      if (elite) {
        fxCtx.font = '600 13px Cinzel, Georgia, serif';
        fxCtx.textAlign = 'center';
        fxCtx.fillStyle = 'rgba(240,232,216,.92)';
        fxCtx.shadowColor = 'rgba(0,0,0,.95)';
        fxCtx.shadowBlur = 5;
        fxCtx.fillText(e.def.name.toUpperCase(), pt.x, pt.y - 8);
        fxCtx.shadowBlur = 0;
      }
    }

    /* The active field boss gets a second, much larger bar floating over
       its head — the screen bar in the corner is the one you read mid
       fight, this one is the one that tells you how big it is. */
    const fb = game.activeFieldBoss ? game.activeFieldBoss() : null;
    if (fb && fb.alive && fb.awake) {
      const m = models.get(fb);
      const h = (m ? m.height : 70) + 26;
      const pt = project(fb.x, h, fb.y);
      if (pt) {
        const accent = fb.def.accent || '#a48cd8';
        const w = 210, bh = 14;
        const pct = U.clamp(fb.hp / fb.maxHp, 0, 1);
        fxCtx.save();
        fxCtx.textAlign = 'center';
        fxCtx.font = '700 15px Cinzel, Georgia, serif';
        fxCtx.fillStyle = 'rgba(246,238,222,.96)';
        fxCtx.shadowColor = 'rgba(0,0,0,.95)';
        fxCtx.shadowBlur = 7;
        fxCtx.fillText(fb.def.name.toUpperCase(), pt.x, pt.y - 20);
        fxCtx.shadowBlur = 0;
        // frame
        fxCtx.fillStyle = 'rgba(6,4,9,.85)';
        fxCtx.fillRect(pt.x - w / 2 - 3, pt.y - 3, w + 6, bh + 6);
        fxCtx.strokeStyle = accent;
        fxCtx.globalAlpha = 0.75;
        fxCtx.lineWidth = 1.4;
        fxCtx.strokeRect(pt.x - w / 2 - 3, pt.y - 3, w + 6, bh + 6);
        fxCtx.globalAlpha = 1;
        // track
        fxCtx.fillStyle = 'rgba(24,18,28,.9)';
        fxCtx.fillRect(pt.x - w / 2, pt.y, w, bh);
        // fill
        const grd = fxCtx.createLinearGradient(0, pt.y, 0, pt.y + bh);
        grd.addColorStop(0, accent);
        grd.addColorStop(0.55, U.shade(accent, -0.3));
        grd.addColorStop(1, U.shade(accent, -0.62));
        fxCtx.fillStyle = grd;
        fxCtx.fillRect(pt.x - w / 2, pt.y, w * pct, bh);
        // segment ticks every 10%
        fxCtx.fillStyle = 'rgba(6,4,9,.6)';
        for (let i = 1; i < 10; i++) {
          fxCtx.fillRect(pt.x - w / 2 + (w * i) / 10, pt.y, 1.5, bh);
        }
        // number
        fxCtx.font = '600 12px Cinzel, Georgia, serif';
        fxCtx.fillStyle = 'rgba(236,226,206,.85)';
        fxCtx.fillText(`${Math.max(0, Math.ceil(fb.hp))} / ${fb.maxHp}`, pt.x, pt.y + bh + 16);
        fxCtx.restore();
      }
    }

    /* Landmark names are only worth reading when you could walk to
       them. Beyond that they pile up on the horizon and turn to
       noise, so they are culled by distance. */
    const LABEL_RANGE = 620;

    for (const { npc } of npcModels) {
      const dist = U.dist(game.player.x, game.player.y, npc.x, npc.y);
      if (dist > LABEL_RANGE) continue;
      const pt = project(npc.x, 98, npc.y);
      if (!pt) continue;
      const near = dist < 108;
      fxCtx.globalAlpha = near ? 1 : 0.72;
      fxCtx.font = '600 11px Cinzel, Georgia, serif';
      fxCtx.textAlign = 'center';
      fxCtx.fillStyle = npc.accent;
      fxCtx.shadowColor = 'rgba(0,0,0,.9)';
      fxCtx.shadowBlur = 4;
      fxCtx.fillText(npc.name.toUpperCase(), pt.x, pt.y);
      if (near && game.state === 'playing') {
        fxCtx.font = '500 10px Cinzel, Georgia, serif';
        fxCtx.fillStyle = 'rgba(236,211,154,.92)';
        fxCtx.fillText('F — SPEAK', pt.x, pt.y + 15);
      }
    }

    for (const { merchant } of merchantModels) {
      const dist = U.dist(game.player.x, game.player.y, merchant.x, merchant.y);
      if (dist > LABEL_RANGE) continue;
      const pt = project(merchant.x, 96, merchant.y);
      if (!pt) continue;
      const near = dist < 130;
      fxCtx.globalAlpha = near ? 1 : 0.7;
      fxCtx.font = '600 11px Cinzel, Georgia, serif';
      fxCtx.textAlign = 'center';
      fxCtx.fillStyle = merchant.accent || '#c9a45c';
      fxCtx.shadowColor = 'rgba(0,0,0,.9)';
      fxCtx.shadowBlur = 4;
      fxCtx.fillText(merchant.name.toUpperCase(), pt.x, pt.y);
      if (near && game.state === 'playing') {
        fxCtx.font = '500 10px Cinzel, Georgia, serif';
        fxCtx.fillStyle = 'rgba(236,211,154,.92)';
        fxCtx.fillText('F — TRADE', pt.x, pt.y + 15);
      }
    }

    for (const { stone } of waystoneModels) {
      const dist = U.dist(game.player.x, game.player.y, stone.x, stone.y);
      if (dist > LABEL_RANGE) continue;
      const pt = project(stone.x, 122, stone.y);
      if (!pt) continue;
      const near = dist < 150;
      const lit = game.merchantGifts && game.merchantGifts.has(stone.id);
      fxCtx.globalAlpha = near ? 1 : 0.7;
      fxCtx.font = '600 11px Cinzel, Georgia, serif';
      fxCtx.textAlign = 'center';
      fxCtx.fillStyle = stone.accent || '#c9a45c';
      fxCtx.shadowColor = 'rgba(0,0,0,.9)';
      fxCtx.shadowBlur = 4;
      fxCtx.fillText((stone.name || 'WAYSTONE').toUpperCase(), pt.x, pt.y);
      if (near && game.state === 'playing') {
        fxCtx.font = '500 10px Cinzel, Georgia, serif';
        fxCtx.fillStyle = 'rgba(236,211,154,.92)';
        fxCtx.fillText(lit ? 'RESTORED' : 'F — TOUCH', pt.x, pt.y + 15);
      }
    }

    for (const t of game.texts) {
      const pt = project(t.x, 38, t.y);
      if (!pt) continue;
      const a = U.clamp(t.life / t.maxLife, 0, 1);
      fxCtx.globalAlpha = a;
      fxCtx.font = `${t.bold ? '600' : '500'} ${Math.max(10, t.size)}px Cinzel, Georgia, serif`;
      fxCtx.textAlign = 'center';
      fxCtx.fillStyle = t.color;
      fxCtx.shadowColor = 'rgba(0,0,0,.9)';
      fxCtx.shadowBlur = 4;
      fxCtx.fillText(t.text, pt.x, pt.y);
    }
    fxCtx.globalAlpha = 1;
    fxCtx.shadowBlur = 0;

    // First/third person: a small centre crosshair for the look-aim.
    if (AC.Views && AC.Views.mode !== 0 && game.state === 'playing') {
      const cx = W / 2;
      const cy = H / 2;
      fxCtx.strokeStyle = 'rgba(236,211,154,.78)';
      fxCtx.lineWidth = 1.4;
      fxCtx.beginPath();
      fxCtx.arc(cx, cy, 7, 0, TAU);
      fxCtx.stroke();
      fxCtx.beginPath();
      fxCtx.moveTo(cx - 13, cy); fxCtx.lineTo(cx - 5, cy);
      fxCtx.moveTo(cx + 5, cy); fxCtx.lineTo(cx + 13, cy);
      fxCtx.moveTo(cx, cy - 13); fxCtx.lineTo(cx, cy - 5);
      fxCtx.moveTo(cx, cy + 5); fxCtx.lineTo(cx, cy + 13);
      fxCtx.stroke();
      fxCtx.fillStyle = 'rgba(255,226,170,.9)';
      fxCtx.beginPath();
      fxCtx.arc(cx, cy, 1.6, 0, TAU);
      fxCtx.fill();
    }

    drawLightningBolt();
  }

  /** A screen-space storm bolt, deterministic per lightning strike. */
  function drawLightningBolt() {
    const wth = AC.Weather;
    if (!wth || wth.flash < 0.3) return;
    if (window.__boltDraws !== undefined) {
      window.__boltDraws++;
      window.__boltLastFlash = wth.flash;
    }
    let seed = wth.boltSeed || 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const xTop = wth.boltX * W;
    const yEnd = H * 0.68;
    const segs = 11;
    const pts = [[xTop, -20]];
    for (let i = 1; i <= segs; i++) {
      const y = (yEnd * i) / segs;
      const zip = (rnd() - 0.5) * 130 * (i / segs);
      pts.push([xTop + zip, y]);
    }

    const a = Math.min(1, wth.flash * 1.3);
    fxCtx.save();
    fxCtx.globalCompositeOperation = 'lighter';
    fxCtx.lineCap = 'round';
    fxCtx.lineJoin = 'round';

    const path = () => {
      fxCtx.beginPath();
      fxCtx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) fxCtx.lineTo(pts[i][0], pts[i][1]);
      fxCtx.stroke();
    };

    fxCtx.strokeStyle = `rgba(140,175,255,${0.16 * a})`;
    fxCtx.lineWidth = 14;
    path();
    fxCtx.strokeStyle = `rgba(235,245,255,${0.88 * a})`;
    fxCtx.lineWidth = 2.4;
    path();

    // a few forks
    fxCtx.strokeStyle = `rgba(210,230,255,${0.5 * a})`;
    fxCtx.lineWidth = 1.3;
    for (let b = 0; b < 3; b++) {
      const at = 2 + Math.floor(rnd() * (pts.length - 5));
      const bx = pts[at][0];
      const by = pts[at][1];
      fxCtx.beginPath();
      fxCtx.moveTo(bx, by);
      fxCtx.lineTo(bx + (rnd() - 0.5) * 150, by + 40 + rnd() * 70);
      fxCtx.stroke();
    }
    fxCtx.restore();
  }

  /* ─────────────────────────── draw ──────────────────────── */

  function draw(game, dt) {
    if (!renderer || webglFailed) return;
    const frozen = ['paused', 'journal', 'settings', 'shop', 'character', 'monolith', 'victory', 'dead'].includes(game.state);
    // Menus freeze the world. Reuse its last frame instead of spending a
    // full shadow + terrain pass behind an opaque panel on every rAF.
    if (frozen && game.state === lastRenderedState && W === lastRenderWidth && H === lastRenderHeight && !(AC.Graphics && AC.Graphics.dirty)) return;
    gameRef = game;
    time += dt;
    const titleMode = !game.player || game.state === 'title' || game.state === 'creation';

    updateCamera(game, dt, titleMode);
    const firstPerson = !!(AC.Views && AC.Views.mode === 2 && !titleMode);
    const pm = ensurePlayerModel(game);
    if (pm && !titleMode) {
      updateHumanoid(pm, game.player, dt);
      pm.root.visible = !firstPerson;
    }
    syncEnemies(game, dt);
    syncTelegraphs(game);
    syncShockwaves(game);
    syncProjectiles(game);
    updateEnvironment(game, dt, titleMode);

    // Aim the pooled point lights at whatever is nearest the pilgrim.
    if (game.player) updateLightPool(game.player.x, game.player.y);
    else updateLightPool(0, 0);

    // Keep the ground clutter scattered around the pilgrim.
    if (game.player) updateClutter(game.player.x, game.player.y);

    if (renderer && renderer.domElement) {
      const hideCursor = AC.Views && AC.Views.mode !== 0 && game.state === 'playing';
      renderer.domElement.style.cursor = hideCursor ? 'none' : '';
    }

    if (AC.Verdant) AC.Verdant.update(game, dt, time);
    if (AC.Graphics) {
      AC.Graphics.update(game, dt, time);
      AC.Graphics.render(scene, camera);
    } else renderer.render(scene, camera);
    drawOverlay(game);
    lastRenderedState = game.state;
    lastRenderWidth = W;
    lastRenderHeight = H;
    if (AC.Graphics) AC.Graphics.dirty = false;
  }

  /* Dev harness hook: lets .dev scripts inspect the live scene. */
  AC.__debug3d = function () {
    return { scene, camera, renderer, models, playerModel, THREE, animateHumanoid: updateHumanoid };
  };

  AC.Render = {
    init,
    draw,
    screenToWorld,
    resize,
    resetCamera,
    get width() { return W; },
    get height() { return H; },
    /* Introspection hooks — used by the perf probes in .dev/ to see how
       many programs and draw calls the scene really costs. */
    get scene() { return scene; },
    get renderer() { return renderer; },
  };

  /* Programme inventory: which shader variants the scene compiles, and
     how many objects use each. A long tail of one-off materials is the
     usual reason a first frame costs seconds. */
  function programReport() {
    if (!renderer) return null;
    const rows = renderer.info.programs.map((p) => {
      const cache = p.cacheKey || '';
      const shaders = (p.vertexShader || '') + (p.fragmentShader || '');
      const kind = /fog/.test(shaders) ? 'fogged' : 'plain';
      const tone = /ACES|ToneMapping/.test(shaders) ? '+tone' : '';
      const shadow = /shadow/.test(shaders) ? '+shadow' : '';
      return { cache, kind: kind + tone + shadow, used: p.usedTimes };
    });
    return rows;
  }

  AC.Render.programReport = programReport;
})(window.AC);
