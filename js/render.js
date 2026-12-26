/* ══════════════════════════════════════════════════════════════
   render.js — everything you see on the canvas
   ══════════════════════════════════════════════════════════════ */
(function (AC) {
  'use strict';

  const U = AC.U;
  const TAU = U.TAU;

  let canvas = null;
  let ctx = null;
  let W = 0;
  let H = 0;
  let dpr = 1;
  let zoom = 1;
  let time = 0;
  let embers = [];
  let rainDrops = [];

  function init(c) {
    canvas = c;
    ctx = c.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    buildEmbers();
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(W * dpr));
    canvas.height = Math.max(1, Math.floor(H * dpr));
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    zoom = U.clamp(H / 760, 0.95, 1.35);
  }

  function buildEmbers() {
    embers = [];
    for (let i = 0; i < 90; i++) {
      embers.push({
        x: Math.random(),
        y: Math.random(),
        vy: U.rand(0.006, 0.035),
        vx: U.rand(-0.008, 0.008),
        size: U.rand(0.6, 2.2),
        alpha: U.rand(0.05, 0.45),
        phase: U.rand(0, TAU),
        ember: Math.random() < 0.55,
      });
    }
  }

  function viewZoom() {
    if (!AC.Views) return 1;
    return AC.Views.mode === 2 ? 2.2 : AC.Views.mode === 1 ? 1.4 : 1;
  }

  function screenToWorld(sx, sy, cam) {
    const yaw = AC.Views && AC.Game && AC.Game.state === 'playing' ? AC.Views.yaw : 0;
    const z = zoom * viewZoom();
    let dx = (sx - W / 2) / z;
    let dy = (sy - H / 2) / z;
    if (yaw) {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const rx = dx * c + dy * s;
      const ry = -dx * s + dy * c;
      dx = rx;
      dy = ry;
    }
    return {
      x: dx + cam.x,
      y: dy + cam.y,
    };
  }

  /* ═════════════════════════════ HELPERS ═══════════════════════ */

  function ellipse(g, x, y, rx, ry, fill, stroke, lw) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); }
  }

  function sector(g, x, y, angle, radius, arc, fill, stroke, lw) {
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, radius, angle - arc / 2, angle + arc / 2);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(); }
  }

  /* ═════════════════════════════ DRAW ══════════════════════════ */

  function draw(game, dt) {
    time += dt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#07060a';
    ctx.fillRect(0, 0, W, H);

    const titleMode = !game.player || game.state === 'title' || game.state === 'creation';
    const cam = titleMode
      ? { x: 0, y: -40, sx: 0, sy: 0 }
      : { x: game.cam.x, y: game.cam.y, sx: game.cam.sx, sy: game.cam.sy };
    const lookYaw = (!titleMode && AC.Views) ? AC.Views.yaw : 0;
    const z = (titleMode ? zoom * 0.9 : zoom) * (titleMode ? 1 : viewZoom());

    ctx.save();
    ctx.translate(W / 2, H / 2);
    if (lookYaw) ctx.rotate(lookYaw);
    ctx.scale(z, z);
    ctx.translate(-cam.x + cam.sx, -cam.y + cam.sy);

    /* The valley floor. The texture covers 9600 world units, so it is
       drawn as a sub-rectangle of whatever the camera can actually
       see — stretching the whole thing would leave it a smear. */
    const outskirts = AC.World.buildOutskirtsTexture();
    const span = AC.World.OUTSKIRT_SPAN;
    const texSize = outskirts.width;
    // The visible extent of the world, in world units.
    const viewW = (W / z) + 200;
    const viewH = (H / z) + 200;
    const cx = AC.World.OUTSKIRT_SPAN / 2;
    // Source rect in texture pixels.
    const sx0 = U.clamp(((cam.x - cam.sx - viewW / 2) + cx) / span, 0, 1) * texSize;
    const sy0 = U.clamp(((cam.y - cam.sy - viewH / 2) + cx) / span, 0, 1) * texSize;
    const sx1 = U.clamp(((cam.x - cam.sx + viewW / 2) + cx) / span, 0, 1) * texSize;
    const sy1 = U.clamp(((cam.y - cam.sy + viewH / 2) + cx) / span, 0, 1) * texSize;
    if (sx1 > sx0 && sy1 > sy0) {
      // Destination rect in world units.
      const dx0 = (sx0 / texSize) * span - cx;
      const dy0 = (sy0 / texSize) * span - cx;
      const dw = ((sx1 - sx0) / texSize) * span;
      const dh = ((sy1 - sy0) / texSize) * span;
      ctx.drawImage(outskirts, sx0, sy0, sx1 - sx0, sy1 - sy0, dx0, dy0, dw, dh);
    }

    const tex = AC.World.buildTexture();
    ctx.drawImage(tex, -tex.width / 2, -tex.height / 2);

    drawVillage(game, titleMode);
    drawOpenWorld(game);
    drawMountains();
    drawDecor(game);
    drawGodflame(game, titleMode);
    drawMonolith(game, titleMode);
    drawPillars(game);
    drawGuide(game);
    if (titleMode) drawTitleSword();

    drawLostRunes(game);
    if (!titleMode && AC.Chronicle) AC.Chronicle.draw2d(ctx, time);
    drawTelegraphs(game);
    drawShockwaves(game);
    drawEntities(game);
    drawProjectiles(game);
    drawParticles(game);
    drawFloatTexts(game);
    drawPlayerLight(game);

    ctx.restore();

    drawAtmosphere(dt, game, titleMode);

    if (canvas) {
      canvas.style.cursor = (!titleMode && AC.Views && AC.Views.mode !== 0 && game.state === 'playing')
        ? 'none' : '';
    }

    if (!titleMode && AC.Views && AC.Views.mode !== 0 && game.state === 'playing') {
      drawLookReticle();
    }
  }

  /** Centre crosshair for the 2D look camera. */
  function drawLookReticle() {
    const g = ctx;
    const cx = W / 2;
    const cy = H / 2;
    g.save();
    g.strokeStyle = 'rgba(236,211,154,.78)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(cx, cy, 7, 0, TAU);
    g.stroke();
    g.beginPath();
    g.moveTo(cx - 13, cy); g.lineTo(cx - 5, cy);
    g.moveTo(cx + 5, cy); g.lineTo(cx + 13, cy);
    g.moveTo(cx, cy - 13); g.lineTo(cx, cy - 5);
    g.moveTo(cx, cy + 5); g.lineTo(cx, cy + 13);
    g.stroke();
    g.fillStyle = 'rgba(255,226,170,.9)';
    g.beginPath();
    g.arc(cx, cy, 1.6, 0, TAU);
    g.fill();
    g.restore();
  }

  /* ─────────────────────────── terrain ───────────────────────── */

  function drawDecor() {
    const g = ctx;
    for (const d of AC.World.decor) {
      ellipse(g, d.x + 2, d.y + 3, d.r * 1.2, d.r * 0.6, 'rgba(0,0,0,.4)');
      g.beginPath();
      g.ellipse(d.x, d.y, d.r, d.r * 0.62, d.a, 0, TAU);
      g.fillStyle = '#302935';
      g.fill();
      g.strokeStyle = 'rgba(201,164,92,.09)';
      g.lineWidth = 1;
      g.stroke();
    }
  }

  /** Top-down view of the village, its road and the gate portal. */
  function drawVillage(game, titleMode) {
    const g = ctx;
    const W = AC.World;
    const road = W.road;

    const wallCols = W.housePalette.map(p=>p.wall);
    const roofCols = W.housePalette.map(p=>p.roof);

    /* ── the ring wall, broken by the southern gate ── */
    const gap = AC.World.GATE.halfWidth / AC.World.WALL_R + 0.01;
    g.save();
    g.lineCap = 'butt';
    g.strokeStyle = '#191420';
    g.lineWidth = AC.World.WALL_THICKNESS + 8;
    g.beginPath();
    g.arc(0, 0, AC.World.WALL_R, Math.PI / 2 + gap, Math.PI / 2 - gap + TAU);
    g.stroke();
    g.strokeStyle = 'rgba(201,164,92,.07)';
    g.lineWidth = AC.World.WALL_THICKNESS - 8;
    g.beginPath();
    g.arc(0, 0, AC.World.WALL_R, Math.PI / 2 + gap, Math.PI / 2 - gap + TAU);
    g.stroke();
    g.restore();

    /* ── fences along the road ── */
    g.save();
    g.strokeStyle = 'rgba(44,35,32,.85)';
    g.lineWidth = 2.4;
    g.setLineDash([10, 12]);
    for (const x of [road.x - road.width / 2 - 14, road.x + road.width / 2 + 14]) {
      g.beginPath();
      g.moveTo(x, 900);
      g.lineTo(x, 1810);
      g.stroke();
    }
    g.setLineDash([]);
    g.restore();

    /* ── houses ── */
    for (const h of W.houses) {
      const w = h.w;
      const d = h.d;
      const side = h.x < 0 ? 1 : -1;
      g.save();
      g.translate(h.x, h.y);

      // cast shadow
      g.fillStyle = 'rgba(0,0,0,.5)';
      g.fillRect(-w / 2 + 9, -d / 2 + 11, w + 8, d + 8);

      // walls, visible as a rim under the roof
      g.fillStyle = wallCols[h.style % wallCols.length];
      g.fillRect(-w / 2, -d / 2, w, d);

      // gable roof (ridge runs west–east)
      g.fillStyle = roofCols[h.style % roofCols.length];
      g.fillRect(-w / 2 - 8, -d / 2 - 9, w + 16, d + 18);
      g.fillStyle = 'rgba(0,0,0,.3)';
      g.fillRect(-w / 2 - 8, -2, w + 16, 4);
      g.fillStyle = 'rgba(201,164,92,.10)';
      g.fillRect(-w / 2 - 8, -d / 2 - 9, w + 16, 2);
      g.strokeStyle = 'rgba(0,0,0,.35)';
      g.lineWidth = 1;
      g.strokeRect(-w / 2 - 8, -d / 2 - 9, w + 16, d + 18);

      // chimney
      g.fillStyle = '#241d26';
      g.fillRect(w * 0.2, -d * 0.26, 11, 11);

      // door on the road-facing side
      g.fillStyle = '#191316';
      g.fillRect(side > 0 ? w / 2 - 3 : -w / 2 - 9, -8, 12, 16);

      // lit windows
      if (h.lit) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        const wx = side > 0 ? w / 2 + 8 : -w / 2 - 8;
        const lg = g.createRadialGradient(wx, 0, 2, wx, 0, 44);
        lg.addColorStop(0, 'rgba(255,190,105,.32)');
        lg.addColorStop(1, 'rgba(255,170,80,0)');
        g.fillStyle = lg;
        g.beginPath();
        g.arc(wx, 0, 44, 0, TAU);
        g.fill();
        g.restore();

        g.fillStyle = 'rgba(255,198,112,.92)';
        for (const z of [-d * 0.28, d * 0.28]) {
          g.fillRect(side > 0 ? w / 2 + 1 : -w / 2 - 4, z - 3, 4, 6);
        }
      }
      g.restore();
    }

    /* ── props ── */
    for (const p of W.props) {
      g.save();
      g.translate(p.x, p.y);
      if (p.type === 'tree') {
        const s = p.scale || 1;
        g.fillStyle = 'rgba(0,0,0,.45)';
        g.beginPath();
        g.ellipse(4, 5, 15 * s, 9 * s, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#1f1a1d';
        g.beginPath();
        g.arc(0, 0, 4 * s, 0, TAU);
        g.fill();
        g.fillStyle = p.species==='blossom'?'#d9a5b5':p.species==='autumn'?'#d69e43':'#559345';
        for (let i = 0; i < 3; i++) {
          g.beginPath();
          g.arc(
            Math.cos(i * 2.1) * 7 * s,
            Math.sin(i * 2.1) * 7 * s,
            (9 - i * 1.6) * s, 0, TAU
          );
          g.fill();
        }
      } else if (p.type === 'lamp') {
        g.save();
        g.globalCompositeOperation = 'lighter';
        const lg = g.createRadialGradient(0, 0, 2, 0, 0, 62);
        lg.addColorStop(0, 'rgba(255,190,105,.30)');
        lg.addColorStop(1, 'rgba(255,170,80,0)');
        g.fillStyle = lg;
        g.beginPath();
        g.arc(0, 0, 62, 0, TAU);
        g.fill();
        g.restore();
        g.fillStyle = '#2b2226';
        g.beginPath();
        g.arc(0, 0, 5, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,205,130,.95)';
        g.beginPath();
        g.arc(0, 0, 2.6, 0, TAU);
        g.fill();
      } else if (p.type === 'well') {
        g.fillStyle = 'rgba(0,0,0,.5)';
        g.beginPath();
        g.arc(4, 5, 26, 0, TAU);
        g.fill();
        g.fillStyle = '#2b2530';
        g.beginPath();
        g.arc(0, 0, 22, 0, TAU);
        g.fill();
        g.fillStyle = '#111a20';
        g.beginPath();
        g.arc(0, 0, 15, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(201,164,92,.16)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(0, 0, 22, 0, TAU);
        g.stroke();
      } else if (p.type === 'cart') {
        g.rotate(p.rot || 0);
        g.fillStyle = '#33251f';
        g.fillRect(-18, -9, 36, 18);
        g.fillStyle = '#241b18';
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            g.beginPath();
            g.ellipse(sx * 16, sz * 9, 4, 6, 0, 0, TAU);
            g.fill();
          }
        }
      } else if (p.type === 'barrel') {
        g.fillStyle = '#35261f';
        g.beginPath();
        g.arc(0, 0, 7, 0, TAU);
        g.fill();
      } else if (p.type === 'crate') {
        g.fillStyle = '#3a2c22';
        g.fillRect(-7, -7, 14, 14);
      } else if (p.type === 'rock') {
        g.fillStyle = 'rgba(0,0,0,.4)';
        g.beginPath();
        g.ellipse(2, 3, p.r, p.r * 0.6, 0.4, 0, TAU);
        g.fill();
        g.fillStyle = '#221c27';
        g.beginPath();
        g.ellipse(0, 0, p.r, p.r * 0.62, 0.4, 0, TAU);
        g.fill();
      } else if (p.type === 'grave') {
        g.fillStyle = '#2c2631';
        g.fillRect(-5, -8, 10, 16);
      }
      g.restore();
    }

    /* ── gate towers ── */
    for (const t of W.gateTowers) {
      g.save();
      g.translate(t.x, t.y);
      g.fillStyle = 'rgba(0,0,0,.55)';
      g.beginPath();
      g.ellipse(6, 8, t.r + 8, t.r * 0.7, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#241d2c';
      g.beginPath();
      g.arc(0, 0, t.r, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(201,164,92,.28)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, t.r * 0.95, 0, TAU);
      g.stroke();
      g.save();
      g.globalCompositeOperation = 'lighter';
      const lg = g.createRadialGradient(0, -4, 2, 0, -4, 44);
      lg.addColorStop(0, 'rgba(255,150,70,.4)');
      lg.addColorStop(1, 'rgba(255,120,50,0)');
      g.fillStyle = lg;
      g.beginPath();
      g.arc(0, -4, 44, 0, TAU);
      g.fill();
      g.restore();
      g.restore();
    }

    /* ── the portal ── */
    const p = W.portal;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const pg = g.createRadialGradient(p.x, p.y, 4, p.x, p.y, 230);
    const pulse = 0.8 + Math.sin(time * 2.4) * 0.2;
    pg.addColorStop(0, `rgba(255,240,200,${0.34 * pulse})`);
    pg.addColorStop(0.35, `rgba(255,190,105,${0.16 * pulse})`);
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = pg;
    g.beginPath();
    g.arc(p.x, p.y, 230, 0, TAU);
    g.fill();
    g.restore();

    g.save();
    g.translate(p.x, p.y);
    // standing stones
    for (const s of W.portalStones) {
      g.fillStyle = '#2b2431';
      g.beginPath();
      g.arc(s.x - p.x, s.y - p.y, 13, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(255,215,154,.5)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(s.x - p.x, s.y - p.y, 10, 0, TAU);
      g.stroke();
    }
    // threshold
    g.save();
    g.globalCompositeOperation = 'lighter';
    const disc = g.createRadialGradient(0, 0, 2, 0, 0, 50);
    disc.addColorStop(0, 'rgba(255,248,225,.85)');
    disc.addColorStop(0.45, 'rgba(255,205,130,.42)');
    disc.addColorStop(1, 'rgba(201,164,92,0)');
    g.fillStyle = disc;
    g.beginPath();
    g.arc(0, 0, 50, 0, TAU);
    g.fill();
    for (let i = 0; i < 4; i++) {
      const a = time * (0.5 + i * 0.17) + i * 1.4;
      g.strokeStyle = `rgba(255,226,170,${0.10 + i * 0.03})`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(0, 0, 18 + i * 9, a, a + 1.6);
      g.stroke();
    }
    g.restore();
    g.restore();

    // objective beacon while the pilgrim is still in the village
    if (!titleMode && game.player && !game.ringEntered) {
      const bob = Math.sin(time * 2) * 4;
      g.save();
      g.translate(p.x, p.y + 92 + bob);
      g.rotate(Math.PI / 4);
      g.fillStyle = 'rgba(255,224,166,.85)';
      g.fillRect(-6, -6, 12, 12);
      g.restore();
      g.save();
      g.font = '600 12px Cinzel, Georgia, serif';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(236,211,154,.75)';
      g.fillText('THE ASHEN GATE', p.x, p.y + 128 + bob);
      g.restore();
    }
  }

  /* ─────────────────────── the open world ──────────────────────
     The nine named regions, their waystones, their stalls, and the
     biome props that dress them. Drawn under the entities so the
     pilgrim always reads as being in front of the scenery. */
  function drawOpenWorld(game) {
    const g = ctx;
    const p = game.player;

    /* ── region props ─────────────────────────────────────── */
    for (const prop of AC.World.regionProps || []) {
      const s = prop.scale || 1;
      const r = prop.r || 8;
      g.save();
      g.translate(prop.x, prop.y);

      if (prop.type === 'tree') {
        // A dark trunk with a ragged crown, seen from above.
        g.fillStyle = 'rgba(0,0,0,.42)';
        g.beginPath();
        g.ellipse(5 * s, 6 * s, 15 * s, 9 * s, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#1b1619';
        g.beginPath();
        g.arc(0, 0, 4 * s, 0, TAU);
        g.fill();
        const canopy = prop.species==='autumn'?['#d8ad48','#c97c39','#d09b40']:prop.species==='birch'?['#a4c678','#88b16b','#7eaa61']:prop.species==='pine'?['#3a7551','#42805c','#315e46']:['#559344','#75aa50','#448747'];
        for (let i = 0; i < 3; i++) {
          g.fillStyle = canopy[i];
          g.beginPath();
          g.arc(
            Math.cos(i * 2.1) * 7 * s,
            Math.sin(i * 2.1) * 7 * s,
            (9 - i * 1.6) * s, 0, TAU
          );
          g.fill();
        }
        // a hint of moonlight on the crown
        g.fillStyle = 'rgba(150,168,140,.09)';
        g.beginPath();
        g.arc(-3 * s, -3.5 * s, 4.4 * s, 0, TAU);
        g.fill();
      } else if (prop.type === 'flower') {
        for(let i=0;i<4;i++){g.fillStyle=['#e2cb67','#b29bd7','#eec6c5'][i%3];g.beginPath();g.arc(Math.cos(i*2.4)*5,Math.sin(i*2.4)*5,2.2,0,TAU);g.fill();}
      } else if (prop.type === 'rock') {
        g.fillStyle = 'rgba(0,0,0,.4)';
        g.beginPath();
        g.ellipse(2, 3, r, r * 0.6, 0.4, 0, TAU);
        g.fill();
        g.fillStyle = '#221c27';
        g.beginPath();
        g.ellipse(0, 0, r, r * 0.62, 0.4, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(160,150,150,.07)';
        g.beginPath();
        g.ellipse(-r * 0.25, -r * 0.2, r * 0.4, r * 0.24, 0.4, 0, TAU);
        g.fill();
      } else if (prop.type === 'grave') {
        g.fillStyle = 'rgba(0,0,0,.45)';
        g.fillRect(-3, -4, 11, 18);
        g.fillStyle = '#2c2631';
        g.fillRect(-5, -8, 10, 16);
        g.fillStyle = 'rgba(180,170,160,.10)';
        g.fillRect(-5, -8, 10, 2.5);
      } else if (prop.type === 'bone') {
        // A rib arc and a skull, half-buried.
        g.fillStyle = 'rgba(0,0,0,.4)';
        g.beginPath();
        g.ellipse(2, 3, r * 1.1, r * 0.6, 0, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(186,178,162,.5)';
        g.lineWidth = 2.2;
        g.beginPath();
        g.arc(0, 0, r * 0.85, Math.PI * 0.15, Math.PI * 0.95);
        g.stroke();
        g.fillStyle = 'rgba(196,188,170,.62)';
        g.beginPath();
        g.arc(r * 0.9, r * 0.2, r * 0.3, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(20,18,22,.7)';
        g.beginPath();
        g.arc(r * 0.85, r * 0.12, 0.9, 0, TAU);
        g.arc(r * 1.0, r * 0.12, 0.9, 0, TAU);
        g.fill();
      } else if (prop.type === 'reed') {
        g.strokeStyle = 'rgba(84,76,44,.7)';
        g.lineWidth = 1.4;
        for (let i = 0; i < 6; i++) {
          const a = i * 1.05;
          g.beginPath();
          g.moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4);
          g.lineTo(
            Math.cos(a) * r * 0.9 + Math.sin(time * 0.7 + i) * 2,
            Math.sin(a) * r * 0.9 + Math.cos(time * 0.6 + i) * 2
          );
          g.stroke();
        }
      } else if (prop.type === 'stone') {
        // A menhir: a long shadow with a lit face.
        g.fillStyle = 'rgba(0,0,0,.45)';
        g.beginPath();
        g.ellipse(4, 5, r * 0.9, r * 0.5, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#262030';
        g.beginPath();
        g.ellipse(0, 0, r * 0.62, r * 1.5, 0.06, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(190,182,178,.11)';
        g.beginPath();
        g.ellipse(-r * 0.16, -r * 0.2, r * 0.2, r * 0.95, 0.06, 0, TAU);
        g.fill();
      } else if (prop.type === 'obelisk') {
        g.fillStyle = 'rgba(0,0,0,.5)';
        g.beginPath();
        g.ellipse(4, 6, r * 0.7, r * 0.42, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#1a1622';
        g.beginPath();
        g.ellipse(0, 0, r * 0.55, r * 1.8, 0, 0, TAU);
        g.fill();
        // the void glow at the crown
        g.save();
        g.globalCompositeOperation = 'lighter';
        const og = g.createRadialGradient(0, 0, 0, 0, 0, r * 2.2);
        og.addColorStop(0, 'rgba(150,120,255,.45)');
        og.addColorStop(1, 'rgba(120,90,220,0)');
        g.fillStyle = og;
        g.beginPath();
        g.arc(0, 0, r * 2.2, 0, TAU);
        g.fill();
        g.restore();
      } else if (prop.type === 'emberrock') {
        g.fillStyle = 'rgba(0,0,0,.45)';
        g.beginPath();
        g.ellipse(2, 4, r, r * 0.55, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#241c1c';
        g.beginPath();
        g.ellipse(0, 0, r * 0.9, r * 0.6, 0.3, 0, TAU);
        g.fill();
        // molten seams
        g.save();
        g.globalCompositeOperation = 'lighter';
        const eg = g.createRadialGradient(0, 0, 0, 0, 0, r * 1.8);
        const pulse = 0.5 + Math.sin(time * 2.4 + prop.x * 0.05) * 0.18;
        eg.addColorStop(0, `rgba(255,140,60,${0.42 * pulse})`);
        eg.addColorStop(1, 'rgba(255,90,30,0)');
        g.fillStyle = eg;
        g.beginPath();
        g.arc(0, 0, r * 1.8, 0, TAU);
        g.fill();
        g.restore();
        g.strokeStyle = `rgba(255,170,90,${0.35 + pulse * 0.3})`;
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(-r * 0.5, -r * 0.1);
        g.lineTo(r * 0.1, r * 0.1);
        g.lineTo(r * 0.5, -r * 0.2);
        g.stroke();
      }

      g.restore();
    }

    /* ── waystones ─────────────────────────────────────────── */
    for (const w of AC.World.waystones || []) {
      const lit = game.merchantGifts && game.merchantGifts.has(w.id);
      const near = p ? U.dist(p.x, p.y, w.x, w.y) < 150 : false;
      const pulse = 0.6 + Math.sin(time * 2 + (w.index || 0)) * 0.4;

      g.save();
      g.translate(w.x, w.y);

      // shadow, thrown away from the moon
      g.fillStyle = 'rgba(0,0,0,.5)';
      g.beginPath();
      g.ellipse(6, 8, 20, 11, 0, 0, TAU);
      g.fill();

      // the slab, seen from above: a narrow lozenge
      g.fillStyle = '#282231';
      g.beginPath();
      g.ellipse(0, 0, 9, 21, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#332b3d';
      g.beginPath();
      g.ellipse(-1.5, 0, 6, 17, 0, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(196,188,190,.10)';
      g.beginPath();
      g.ellipse(-2.5, -3, 2.6, 10, 0, 0, TAU);
      g.fill();

      // the rune
      g.save();
      g.globalCompositeOperation = 'lighter';
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, 30);
      rg.addColorStop(0, U.rgba(w.accent || '#c9a45c', lit ? 0.55 * pulse : 0.14));
      rg.addColorStop(1, U.rgba(w.accent || '#c9a45c', 0));
      g.fillStyle = rg;
      g.beginPath();
      g.arc(0, 0, 30, 0, TAU);
      g.fill();
      g.restore();

      g.strokeStyle = U.rgba(w.accent || '#c9a45c', lit ? 0.9 : 0.28);
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, 8, 0, TAU);
      g.stroke();
      g.rotate(time * (lit ? 0.9 : 0.2));
      g.strokeStyle = U.rgba(w.accent || '#c9a45c', lit ? 0.8 : 0.22);
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(-8, 0); g.lineTo(8, 0);
      g.moveTo(0, -8); g.lineTo(0, 8);
      g.stroke();

      g.restore();

      if (near) {
        g.save();
        g.font = '600 11px Cinzel, Georgia, serif';
        g.textAlign = 'center';
        g.fillStyle = U.rgba(w.accent || '#c9a45c', 0.9);
        g.fillText((w.name || 'WAYSTONE').toUpperCase(), w.x, w.y - 30);
        g.font = '500 10px Cinzel, Georgia, serif';
        g.fillStyle = 'rgba(236,211,154,.7)';
        g.fillText(lit ? 'RESTORED' : 'F — TOUCH', w.x, w.y - 16);
        g.restore();
      }
    }

    /* ── merchant stalls ───────────────────────────────────── */
    for (const m of AC.World.MERCHANTS || []) {
      const near = p ? U.dist(p.x, p.y, m.x, m.y) < 150 : false;
      const accent = m.accent || '#c9a45c';

      g.save();
      g.translate(m.x, m.y);

      // the warm pool the lamp throws on the ground
      g.save();
      g.globalCompositeOperation = 'lighter';
      const lg = g.createRadialGradient(0, 0, 4, 0, 0, 74);
      const flick = 0.82 + Math.sin(time * 5.7 + m.x * 0.06) * 0.14;
      lg.addColorStop(0, U.rgba(accent, 0.24 * flick));
      lg.addColorStop(1, U.rgba(accent, 0));
      g.fillStyle = lg;
      g.beginPath();
      g.arc(0, 0, 74, 0, TAU);
      g.fill();
      g.restore();

      // shadow of the awning
      g.fillStyle = 'rgba(0,0,0,.5)';
      g.beginPath();
      g.ellipse(4, 6, 30, 18, 0, 0, TAU);
      g.fill();

      // the awning, seen from above: a striped rectangle
      g.fillStyle = '#4a2f2a';
      g.fillRect(-24, -13, 48, 26);
      g.fillStyle = '#5c3a34';
      g.fillRect(-24, -13, 48, 6);
      g.strokeStyle = 'rgba(0,0,0,.35)';
      g.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        g.beginPath();
        g.moveTo(-24 + i * 12, -13);
        g.lineTo(-24 + i * 12, 13);
        g.stroke();
      }
      g.strokeStyle = U.rgba(accent, 0.4);
      g.lineWidth = 1.2;
      g.strokeRect(-24, -13, 48, 26);

      // the counter
      g.fillStyle = '#3a2c22';
      g.fillRect(-19, -6, 38, 12);
      g.fillStyle = 'rgba(196,168,132,.12)';
      g.fillRect(-19, -6, 38, 2);

      // wares
      g.fillStyle = '#6a5a48';
      for (let i = 0; i < 4; i++) {
        g.fillRect(-14 + i * 9, -4, 4, 4 + (i % 2) * 3);
      }

      // the lamp
      g.save();
      g.globalCompositeOperation = 'lighter';
      ellipse(g, 0, 0, 5, 5, U.rgba(accent, 0.9));
      g.restore();

      g.restore();

      // the merchant's name over their head
      if (near) {
        g.save();
        g.font = '600 11px Cinzel, Georgia, serif';
        g.textAlign = 'center';
        g.fillStyle = accent;
        g.fillText(m.name.toUpperCase(), m.x, m.y - 34);
        g.font = '500 10px Cinzel, Georgia, serif';
        g.fillStyle = 'rgba(236,211,154,.78)';
        g.fillText('F — TRADE', m.x, m.y - 20);
        g.restore();
      }
    }
  }

  /** Top-down footprints of the mountain ring beyond the wall. */
  function drawMountains() {
    const g = ctx;
    for (const m of AC.World.mountains) {
      // The 3D ranges sit 1.2–2.8k units out; compress them into the
      // visible ring around the arena so the top-down view keeps its frame.
      const dist = Math.hypot(m.x, m.y) || 1;
      const ringR = 1900 + (dist - 2350) * 0.1;
      const mx = (m.x / dist) * ringR;
      const my = (m.y / dist) * ringR;
      const R = m.r * 0.14;
      g.save();
      g.translate(mx, my);
      g.rotate(m.rot);

      // shadow cast away from the ring
      g.beginPath();
      g.ellipse(8, 10, R * 1.25, R * 0.85, 0, 0, TAU);
      g.fillStyle = 'rgba(0,0,0,.5)';
      g.fill();

      // rocky footprint
      g.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        const ridge = 0.78 + 0.22 * Math.sin(i * 2.7 + m.shade * 9);
        const px = Math.cos(a) * R * ridge;
        const py = Math.sin(a) * R * ridge * 0.78;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = '#15111c';
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,.55)';
      g.lineWidth = 1.5;
      g.stroke();

      // inner ridge
      g.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + 0.3;
        const ridge = 0.42 + 0.18 * Math.sin(i * 3.1 + m.shade * 7);
        const px = Math.cos(a) * R * ridge;
        const py = Math.sin(a) * R * ridge * 0.78;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = `rgba(38,32,46,${0.5 + m.shade * 0.35})`;
      g.fill();

      // pale peak dust on the tall ones
      if (m.h > 200) {
        g.beginPath();
        g.ellipse(0, 0, R * 0.22, R * 0.16, 0, 0, TAU);
        g.fillStyle = `rgba(186,178,196,${0.1 + m.shade * 0.12})`;
        g.fill();
      }

      g.beginPath();
      g.arc(0, 0, R * 1.02, 0, TAU);
      g.strokeStyle = 'rgba(201,164,92,.05)';
      g.lineWidth = 1;
      g.stroke();
      g.restore();
    }
  }

  /** The hooded guide who waits beside the pilgrim at the ring's edge. */
  function drawGuide(game) {
    const gd = AC.World.guide;
    if (!gd) return;
    const g = ctx;
    const p = game.player;
    const facing = p ? Math.atan2(p.y - gd.y, p.x - gd.x) : Math.PI / 2;
    const bob = Math.sin(time * 1.6) * 1.2;

    ellipse(g, gd.x + 3, gd.y + 10, 17, 8.5, 'rgba(0,0,0,.5)');

    // lantern pool
    g.save();
    g.globalCompositeOperation = 'lighter';
    const glow = g.createRadialGradient(gd.x + 18, gd.y - 2, 2, gd.x + 18, gd.y - 2, 46);
    glow.addColorStop(0, 'rgba(255,214,140,.22)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(gd.x + 18, gd.y - 2, 46, 0, TAU);
    g.fill();
    g.restore();

    // consecrated ring
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    g.arc(gd.x, gd.y, 24 + Math.sin(time * 2) * 2, 0, TAU);
    g.strokeStyle = 'rgba(201,164,92,.2)';
    g.lineWidth = 1.6;
    g.stroke();
    g.restore();

    g.save();
    g.translate(gd.x, gd.y + bob);
    g.rotate(facing);

    // robe and hood
    ellipse(g, -2, 0, 13, 9.5, '#2f2630');
    ellipse(g, 2, 0, 11, 8, '#443729');
    ellipse(g, 2, 0, 11, 8, null, 'rgba(201,164,92,.35)', 1.2);
    ellipse(g, 6, 0, 7.5, 6.5, '#5a4a34');
    ellipse(g, 10, 0, 5.6, 4.8, '#2a2228');

    // staff and lantern
    g.strokeStyle = '#6b5638';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(-4, -10);
    g.lineTo(-12, 10);
    g.stroke();
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    g.arc(-13, 7, 5.5, 0, TAU);
    g.fillStyle = 'rgba(255,214,140,.85)';
    g.fill();
    g.restore();
    g.restore();
  }

  /** Soft lantern of visibility around the pilgrim. */
  function drawPlayerLight(game) {
    const p = game.player;
    if (!p || p.dead) return;
    const g = ctx;
    g.save();
    g.globalCompositeOperation = 'screen';
    const light = g.createRadialGradient(p.x, p.y, 18, p.x, p.y, 280);
    light.addColorStop(0, 'rgba(130,116,150,.16)');
    light.addColorStop(0.45, 'rgba(95,84,118,.07)');
    light.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = light;
    g.beginPath();
    g.arc(p.x, p.y, 280, 0, TAU);
    g.fill();
    g.restore();
  }

  function drawPillars() {
    const g = ctx;
    for (const p of AC.World.pillars) {
      // shadow
      ellipse(g, p.x + 16, p.y + 14, p.r * 1.35, p.r * 0.65, 'rgba(0,0,0,.5)');

      // base
      ellipse(g, p.x, p.y + p.r * 0.18, p.r * 1.15, p.r * 0.55, '#161219', 'rgba(201,164,92,.08)', 2);

      // column
      const grad = g.createRadialGradient(
        p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.2,
        p.x, p.y, p.r
      );
      grad.addColorStop(0, '#3b3442');
      grad.addColorStop(0.55, '#2a2431');
      grad.addColorStop(1, '#151119');
      g.beginPath();
      g.ellipse(p.x, p.y, p.r, p.r * 0.86, 0, 0, TAU);
      g.fillStyle = grad;
      g.fill();
      g.strokeStyle = 'rgba(201,164,92,.13)';
      g.lineWidth = 2;
      g.stroke();

      // broken top / rune
      if (p.broken) {
        g.beginPath();
        g.arc(p.x, p.y, p.r * 0.56, -2.4, 0.7);
        g.strokeStyle = 'rgba(0,0,0,.5)';
        g.lineWidth = 4;
        g.stroke();
      } else {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(0.3 + p.x * 0.001);
        g.strokeStyle = 'rgba(201,164,92,.28)';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(-6, -8);
        g.lineTo(0, 6);
        g.lineTo(7, -4);
        g.stroke();
        g.restore();
      }
    }
  }

  function drawGodflame(game, titleMode) {
    const g = ctx;
    const gf = AC.World.godflame;
    const lit = game.sentinelsDown >= 3 || game.bossDefeated;
    const pulse = 0.75 + Math.sin(time * 2.2) * 0.25;
    const r = lit ? 70 : 44;

    g.save();
    g.globalCompositeOperation = 'lighter';
    const glow = g.createRadialGradient(gf.x, gf.y, 4, gf.x, gf.y, r * 2.1);
    glow.addColorStop(0, lit ? `rgba(255,210,130,${0.34 * pulse})` : `rgba(170,80,50,${0.2 * pulse})`);
    glow.addColorStop(0.45, lit ? 'rgba(201,164,92,0.14)' : 'rgba(130,55,40,0.07)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(gf.x, gf.y, r * 2.1, 0, TAU);
    g.fill();

    // flame tongues
    const tongues = lit ? 5 : 3;
    for (let i = 0; i < tongues; i++) {
      const f = (time * (1.4 + i * 0.23) + i * 1.7) % TAU;
      const dx = Math.sin(f) * (lit ? 8 : 5);
      const dy = Math.cos(f * 0.7) * 4;
      const h = (lit ? 26 : 16) + Math.sin(time * 3 + i) * 6;
      g.beginPath();
      g.moveTo(gf.x + dx - 6, gf.y + dy + 6);
      g.quadraticCurveTo(gf.x + dx, gf.y + dy - h, gf.x + dx + 6, gf.y + dy + 6);
      g.fillStyle = lit
        ? `rgba(255,${150 + i * 15},80,${0.18 + i * 0.04})`
        : `rgba(200,90,60,${0.12 + i * 0.03})`;
      g.fill();
    }

    ellipse(g, gf.x, gf.y, lit ? 13 : 9, lit ? 6 : 4, lit ? 'rgba(255,235,190,.85)' : 'rgba(230,140,90,.6)');
    g.restore();

    if (!titleMode && lit && game.sentinelsDown >= 3 && !game.bossSpawned) {
      g.save();
      g.globalAlpha = 0.7 + Math.sin(time * 3) * 0.2;
      g.font = '600 12px Cinzel, Georgia, serif';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(236,211,154,.75)';
      g.fillText('◈  THE GODFLAME AWAITS  ◈', gf.x, gf.y + 74);
      g.restore();
    }
  }

  function drawMonolith(game, titleMode) {
    const g = ctx;
    const m = AC.World.monolith;
    const glow = 0.55 + Math.sin(time * 1.6) * 0.18;

    g.save();
    g.globalCompositeOperation = 'lighter';
    const halo = g.createRadialGradient(m.x, m.y - 30, 10, m.x, m.y - 20, 150);
    halo.addColorStop(0, `rgba(201,164,92,${0.16 * glow})`);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(m.x, m.y - 20, 150, 0, TAU);
    g.fill();
    g.restore();

    // base
    ellipse(g, m.x + 8, m.y + 8, 52, 24, 'rgba(0,0,0,.5)');
    ellipse(g, m.x, m.y, 44, 20, '#161219', 'rgba(201,164,92,.18)', 2);

    // slab (drawn upright for a sense of scale)
    g.save();
    g.translate(m.x, m.y);
    const slab = g.createLinearGradient(-22, -96, 24, 0);
    slab.addColorStop(0, '#38313f');
    slab.addColorStop(0.55, '#221d2a');
    slab.addColorStop(1, '#100d15');
    g.beginPath();
    g.moveTo(-22, 2);
    g.lineTo(-17, -84);
    g.lineTo(-8, -98);
    g.lineTo(10, -95);
    g.lineTo(20, -78);
    g.lineTo(22, 2);
    g.closePath();
    g.fillStyle = slab;
    g.fill();
    g.strokeStyle = 'rgba(201,164,92,.22)';
    g.lineWidth = 1.5;
    g.stroke();

    // cracks
    g.strokeStyle = 'rgba(201,164,92,.25)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(-6, -16);
    g.lineTo(0, -46);
    g.lineTo(-7, -66);
    g.stroke();
    g.beginPath();
    g.moveTo(8, -20);
    g.lineTo(2, -34);
    g.lineTo(9, -52);
    g.stroke();

    // rune
    g.save();
    g.translate(0, -58);
    g.globalAlpha = glow;
    g.strokeStyle = '#ecd39a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -12);
    g.lineTo(8, 0);
    g.lineTo(0, 12);
    g.lineTo(-8, 0);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.moveTo(0, -5);
    g.lineTo(0, 5);
    g.stroke();
    g.restore();
    g.restore();

    if (!titleMode) {
      g.save();
      g.font = '500 11px Cinzel, Georgia, serif';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(201,164,92,.42)';
      g.fillText('THE ASHEN MONOLITH', m.x, m.y + 46);
      g.restore();
    }
  }

  function drawTitleSword() {
    const g = ctx;
    const x = 0;
    const y = 120;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const halo = g.createRadialGradient(x, y - 60, 10, x, y - 40, 190);
    halo.addColorStop(0, 'rgba(201,164,92,.16)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(x, y - 40, 190, 0, TAU);
    g.fill();
    g.restore();

    // ground split
    g.beginPath();
    g.ellipse(x, y + 4, 46, 14, 0, 0, TAU);
    g.fillStyle = 'rgba(0,0,0,.55)';
    g.fill();

    // blade
    const blade = g.createLinearGradient(x - 12, 0, x + 12, 0);
    blade.addColorStop(0, '#6d6472');
    blade.addColorStop(0.5, '#cfc6b8');
    blade.addColorStop(1, '#59505f');
    g.beginPath();
    g.moveTo(x - 11, y);
    g.lineTo(x - 7, y - 175);
    g.lineTo(x, y - 208);
    g.lineTo(x + 7, y - 175);
    g.lineTo(x + 11, y);
    g.closePath();
    g.fillStyle = blade;
    g.fill();
    g.strokeStyle = 'rgba(236,211,154,.3)';
    g.lineWidth = 1;
    g.stroke();

    // guard
    g.fillStyle = '#3a3027';
    g.fillRect(x - 46, y - 182, 92, 11);
    g.fillStyle = 'rgba(201,164,92,.55)';
    g.fillRect(x - 46, y - 182, 92, 2);

    // grip
    g.fillStyle = '#241d22';
    g.fillRect(x - 6, y - 244, 12, 62);
    g.fillStyle = 'rgba(201,164,92,.5)';
    g.beginPath();
    g.arc(x, y - 248, 9, 0, TAU);
    g.fill();
  }

  /* ────────────────────────── telegraphs ─────────────────────── */

  function drawTelegraphs(game) {
    const g = ctx;
    for (const e of game.enemies) {
      if (!e.alive) continue;

      // ── boss ──
      if (e.isBoss) {
        if ((e.state === 'windup' || e.state === 'active') && e.action) {
          const act = e.action;
          const t = e.state === 'windup'
            ? U.clamp(e.stateT / act.windup, 0, 1)
            : 1;
          const alpha = 0.05 + t * 0.2;
          const col = (a) => `rgba(200,60,60,${a})`;

          if (act.kind === 'cleave') {
            sector(g, e.x, e.y, e.facing, act.reach, act.arc,
              col(alpha * 0.7), col(alpha + 0.15), 2.5);
            if (e.state === 'active') {
              const sw = U.easeOut(U.clamp(e.stateT / act.active, 0, 1));
              sector(g, e.x, e.y, e.facing, act.reach, act.arc * (0.5 + sw * 0.5),
                'rgba(255,220,150,.12)', 'rgba(255,230,180,.35)', 3);
            }
          } else if (act.kind === 'slam' || act.kind === 'storm') {
            const maxR = act.maxR;
            g.beginPath();
            g.arc(e.x, e.y, maxR, 0, TAU);
            g.fillStyle = `rgba(170,35,45,${alpha * 0.16})`;
            g.fill();
            g.strokeStyle = col(alpha + 0.2);
            g.lineWidth = 3;
            g.setLineDash([14, 10]);
            g.stroke();
            g.setLineDash([]);

            g.beginPath();
            g.arc(e.x, e.y, maxR * t, 0, TAU);
            g.fillStyle = `rgba(220,80,70,${alpha * 0.18})`;
            g.fill();

            if (e.state === 'active') {
              g.beginPath();
              g.arc(e.x, e.y, maxR * 0.55, 0, TAU);
              g.strokeStyle = 'rgba(255,210,150,.4)';
              g.lineWidth = 2;
              g.stroke();
            }
          } else if (act.kind === 'charge') {
            const len = 560;
            g.save();
            g.translate(e.x, e.y);
            g.rotate(e.facing);
            g.beginPath();
            g.rect(0, -62, len, 124);
            g.fillStyle = col(alpha * 0.5);
            g.fill();
            g.strokeStyle = col(alpha + 0.12);
            g.lineWidth = 2;
            g.stroke();
            g.beginPath();
            g.moveTo(0, 0);
            g.lineTo(len, 0);
            g.strokeStyle = col(alpha + 0.25);
            g.lineWidth = 2;
            g.setLineDash([18, 12]);
            g.stroke();
            g.setLineDash([]);
            g.restore();
          } else if (act.kind === 'summon') {
            g.beginPath();
            g.arc(e.x, e.y, 220 * (0.6 + t * 0.4), 0, TAU);
            g.strokeStyle = col(alpha + 0.18);
            g.lineWidth = 2;
            g.setLineDash([6, 12]);
            g.stroke();
            g.setLineDash([]);
          }
        }
        continue;
      }

      // ── normal enemies ──
      if (e.state === 'windup' && e.attack) {
        const t = U.clamp(e.stateT / e.attack.windup, 0, 1);
        const alpha = 0.04 + t * 0.22;
        const reach = e.def.lunge ? 150 : e.attack.reach;
        const arc = e.def.lunge ? 1.0 : e.attack.arc;
        sector(g, e.x, e.y, e.facing, reach, arc,
          `rgba(190,45,55,${alpha * 0.8})`,
          `rgba(220,80,70,${alpha + 0.12})`, 1.6);
      } else if (e.state === 'active' && !e.attack.dash && e.attack) {
        sector(g, e.x, e.y, e.facing, e.attack.reach, e.attack.arc,
          'rgba(255,190,120,.10)', 'rgba(255,210,150,.22)', 2);
      }
    }
  }

  /* ───────────────────────── shockwaves ──────────────────────── */

  function drawShockwaves(game) {
    const g = ctx;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const s of game.shockwaves) {
      if (s.delay > 0) continue;
      const a = U.clamp(1 - s.r / s.maxR, 0, 1);
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, TAU);
      g.strokeStyle = U.rgba(s.color, 0.15 + a * 0.45);
      g.lineWidth = s.width * (0.4 + a * 0.8);
      g.stroke();

      g.beginPath();
      g.arc(s.x, s.y, Math.max(1, s.r - s.width * 1.4), 0, TAU);
      g.strokeStyle = U.rgba(s.color, 0.08 + a * 0.14);
      g.lineWidth = 1.5;
      g.stroke();
    }
    g.restore();
  }

  /* ─────────────────────────── entities ──────────────────────── */

  function drawEntities(game) {
    const list = [];
    for (const e of game.enemies) {
      if (e.alive || e.deadT < 1.5) list.push({ e, y: e.y, kind: 'enemy' });
    }
    for (const npc of AC.World.npcs || []) {
      list.push({ npc, y: npc.y, kind: 'npc' });
    }
    for (const m of AC.World.MERCHANTS || []) {
      list.push({ merchant: m, y: m.y, kind: 'merchant' });
    }
    // In first person the 2D view stands in the pilgrim's eyes.
    const firstPerson = AC.Views && AC.Views.mode === 2;
    if (game.player && !firstPerson) {
      list.push({ e: game.player, y: game.player.y, kind: 'player' });
    }
    list.sort((a, b) => a.y - b.y);

    for (const item of list) {
      if (item.kind === 'player') drawPlayer(game.player);
      else if (item.kind === 'npc') drawNPC(item.npc, game);
      else if (item.kind === 'merchant') drawMerchant(item.merchant, game);
      else drawEnemy(item.e);
    }
  }

  /** A trader behind their stall, leaning on the counter. */
  function drawMerchant(m, game) {
    const g = ctx;
    const p = game.player;
    const near = p ? U.dist(p.x, p.y, m.x, m.y) < 150 : false;
    const bob = Math.sin(time * 1.4 + m.x * 0.013) * 1.1;
    const accent = m.accent || '#c9a45c';

    // the trader stands a little behind the counter
    const x = m.x, y = m.y - 20 + bob;
    const facing = p ? Math.atan2(p.y - m.y, p.x - m.x) : Math.PI / 2;

    ellipse(g, x + 3, y + 9, 15, 7.5, 'rgba(0,0,0,.5)');

    g.save();
    g.translate(x, y);
    g.rotate(facing);

    // cloak
    ellipse(g, -2, 0, 12, 8.5, '#2e211c');
    ellipse(g, 1, 0, 10, 7.2, '#33261f');
    ellipse(g, 1, 0, 10, 7.2, null, U.rgba(accent, 0.35), 1.2);
    // shoulders
    ellipse(g, 5, 0, 6.8, 5.8, '#43372c');
    // head
    ellipse(g, 8.5, 0, 5, 4.3, '#2a2230');
    // hood peak
    g.fillStyle = '#241d29';
    g.beginPath();
    g.moveTo(6, -3.4);
    g.lineTo(12, 0);
    g.lineTo(6, 3.4);
    g.closePath();
    g.fill();
    // eye glint
    g.save();
    g.globalCompositeOperation = 'lighter';
    ellipse(g, 11, -1.2, 1.5, 1.3, U.rgba(accent, 0.95));
    g.restore();

    g.restore();

    // floating trade marker
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(x, y - 40 + Math.sin(time * 2 + m.x * 0.01) * 2.4);
    g.rotate(time * 0.7);
    g.fillStyle = U.rgba(accent, near ? 0.95 : 0.55);
    g.fillRect(-3.2, -3.2, 6.4, 6.4);
    g.restore();
  }

  /** A hooded villager, with a waypoint and a name when close. */
  function drawNPC(npc, game) {
    const g = ctx;
    const p = game.player;
    const facing = p ? Math.atan2(p.y - npc.y, p.x - npc.x) : Math.PI / 2;
    const bob = Math.sin(time * 1.5 + npc.x * 0.01) * 1.2;
    const near = p ? U.dist(p.x, p.y, npc.x, npc.y) < 108 : false;

    ellipse(g, npc.x + 3, npc.y + 9, 16, 8, 'rgba(0,0,0,.5)');

    // consecrated ring
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    g.arc(npc.x, npc.y, 21 + Math.sin(time * 2 + npc.y * 0.01) * 2, 0, TAU);
    g.strokeStyle = U.rgba(npc.accent, near ? 0.5 : 0.22);
    g.lineWidth = 1.6;
    g.stroke();
    g.restore();

    // body
    g.save();
    g.translate(npc.x, npc.y + bob);
    g.rotate(facing);
    ellipse(g, -2, 0, 12, 8.5, '#2f2837');
    ellipse(g, 1, 0, 10, 7.2, npc.cloak || '#3a3342');
    ellipse(g, 1, 0, 10, 7.2, null, U.rgba(npc.accent, 0.4), 1.2);
    ellipse(g, 5, 0, 6.8, 5.8, '#4a3f34');
    ellipse(g, 8.5, 0, 5, 4.3, '#241d28');
    // eye glint
    g.save();
    g.globalCompositeOperation = 'lighter';
    ellipse(g, 11, -1.2, 1.5, 1.3, U.rgba(npc.accent, 0.95));
    g.restore();
    g.restore();

    // floating waypoint diamond
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(npc.x, npc.y - 42 + Math.sin(time * 2 + npc.x * 0.01) * 2.5);
    g.rotate(time * 0.8);
    g.fillStyle = U.rgba(npc.accent, near ? 0.95 : 0.6);
    g.fillRect(-3.4, -3.4, 6.8, 6.8);
    g.restore();

    if (near || (p && U.dist(p.x, p.y, npc.x, npc.y) < 300)) {
      g.save();
      g.font = '600 11px Cinzel, Georgia, serif';
      g.textAlign = 'center';
      g.fillStyle = U.rgba(npc.accent, near ? 1 : 0.55);
      g.shadowColor = 'rgba(0,0,0,.9)';
      g.shadowBlur = 4;
      g.fillText(npc.name.toUpperCase(), npc.x, npc.y - 56);
      if (near && game.state === 'playing') {
        g.font = '500 10px Cinzel, Georgia, serif';
        g.fillStyle = 'rgba(236,211,154,.9)';
        g.fillText('F — SPEAK', npc.x, npc.y - 70);
      }
      g.restore();
    }
  }

  function drawPlayer(p) {
    const g = ctx;
    if (!p) return;
    const lift = p.z || 0;

    if (p.dead) {
      g.save();
      g.globalAlpha = 0.6;
      g.translate(p.x, p.y);
      g.rotate(p.facing + Math.PI / 2);
      ellipse(g, 0, 0, 22, 12, '#241d2a');
      g.restore();
      return;
    }

    // shadow (fades as the pilgrim leaps)
    ellipse(g, p.x + 3, p.y + 10, 23, 10.5,
      `rgba(0,0,0,${0.5 - Math.min(0.32, lift * 0.0038)})`);

    // pool of light at the pilgrim's feet
    g.save();
    g.globalCompositeOperation = 'lighter';
    const pool = g.createRadialGradient(p.x, p.y + 4, 2, p.x, p.y + 4, 38);
    pool.addColorStop(0, U.rgba(p.race.accent, 0.3));
    pool.addColorStop(0.55, U.rgba(p.race.accent, 0.08));
    pool.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = pool;
    g.beginPath();
    g.arc(p.x, p.y + 4, 38, 0, TAU);
    g.fill();
    g.restore();
    ellipse(g, p.x, p.y + 9, 25, 12, null, U.rgba(p.race.accent, 0.28), 1.4);

    // dodge streak / i-frame aura
    if (p.dodgeTimer > 0 || p.iframeTimer > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.beginPath();
      g.arc(p.x, p.y, 24 + Math.sin(time * 20) * 2, 0, TAU);
      g.strokeStyle = p.iframeTimer > 0 && p.dodgeTimer <= 0
        ? 'rgba(120,200,255,.14)'
        : U.rgba(p.race.accent, 0.18);
      g.lineWidth = 2;
      g.stroke();
      g.restore();
    }

    // body
    g.save();
    g.translate(p.x, p.y - lift);
    g.rotate(p.facing);

    /* ── walk cycle ──────────────────────────────────────────
       A top-down pilgrim reads their gait through the legs and the
       cloak: the legs scissor fore and aft, the arms counter-swing,
       and the whole body rocks side to side with each stride. */
    const speed = Math.hypot(p.vx, p.vy);
    const moving = speed > 24 && !p.attack && p.dodgeTimer <= 0;
    const phase = p.walkPhase || 0;
    const stride = moving ? Math.min(1, speed / 260) : 0;
    const sw = Math.sin(phase) * stride;
    const sw2 = Math.sin(phase * 2) * stride;

    // Body sway: the pilgrim leans into the stride and rolls a little.
    const bodySway = sw2 * 1.7;
    const bodyRoll = -sw * 0.055;

    // faint aura so the pilgrim never sinks into the ash
    g.save();
    g.globalCompositeOperation = 'lighter';
    const aura = g.createRadialGradient(0, 0, 4, 0, 0, 38);
    aura.addColorStop(0, U.rgba(p.race.accent, 0.24));
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = aura;
    g.beginPath();
    g.arc(0, 0, 38, 0, TAU);
    g.fill();
    g.restore();

    /* ── legs ───────────────────────────────────────────────
       Drawn first so the cloak and torso overlap them. Each leg
       is a tapered stroke that swings fore and aft. */
    const legSwing = sw * 7.5;
    const legLift = Math.max(0, sw) * 2.2;
    for (const side of [-1, 1]) {
      const dir = side > 0 ? 1 : -1;
      const sx = 2 + dir * legSwing;
      const sy = side * 5.2 + bodySway * 0.3;
      const fx = sx - dir * 4.5;
      const fy = sy + dir * 0.4;
      // the trailing leg is dimmer, so the gait has depth
      const alpha = 0.55 + 0.45 * (dir * sw * 0.5 + 0.5);
      g.save();
      g.globalAlpha = alpha;
      g.strokeStyle = '#241d2c';
      g.lineWidth = 4.4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(1, side * 4.4 + bodySway * 0.3);
      g.quadraticCurveTo(sx * 0.6 + 1, sy, sx, sy);
      g.stroke();
      // boot
      g.fillStyle = '#191320';
      g.beginPath();
      g.ellipse(fx, fy, 2.9, 2.2, dir * 0.2, 0, TAU);
      g.fill();
      g.restore();
    }

    /* ── arms ──────────────────────────────────────────────
       The arms counter the legs. The right arm carries the
       weapon, so it tracks the swing pose instead. */
    const armSwing = -sw * 5.5;
    /* The off-hand has its own swing, so the left arm tracks that
       instead of the free counter-swing whenever it is busy. */
    const offBusy = !!p.offAttack;
    g.save();
    g.strokeStyle = '#2f2739';
    g.lineWidth = 3.4;
    g.lineCap = 'round';
    g.beginPath();
    if (offBusy) {
      /* The off-hand reaches out along its own swing angle. */
      const rel = p.offAttack
        ? (p.offAttack.phase === 'active' ? 0.7 : p.offAttack.phase === 'recovery' ? 0.2 : -0.6)
        : 0;
      g.moveTo(2, -7 + bodySway * 0.3);
      g.quadraticCurveTo(6, -11, 10, -6 + rel * 6);
    } else {
      g.moveTo(2, -7 + bodySway * 0.3);
      g.quadraticCurveTo(2 + armSwing * 0.5, -8.5, 3 + armSwing, -7.5);
    }
    g.stroke();
    g.restore();

    // right arm — reaches for the weapon
    const reach = p.attack ? 6 : 2.5;
    g.save();
    g.strokeStyle = '#3a3046';
    g.lineWidth = 3.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(2, 7 + bodySway * 0.3);
    g.quadraticCurveTo(2 + reach * 0.5, 8.5, 2 + reach, 6.5);
    g.stroke();
    g.restore();

    g.save();
    g.translate(bodySway, 0);
    g.rotate(bodyRoll);

    // cloak trailing behind
    const cloak = g.createLinearGradient(13, 0, -30, 0);
    cloak.addColorStop(0, '#5a4a68');
    cloak.addColorStop(0.55, '#3a2f4a');
    cloak.addColorStop(1, '#1d1628');
    g.beginPath();
    g.moveTo(13, 0);
    // the hem lifts and falls with the stride
    const hem = -12 - legLift * 0.5;
    g.quadraticCurveTo(5, -18 + sw2 * 1.4, -20, hem);
    g.quadraticCurveTo(-30, 0, -20, -hem);
    g.quadraticCurveTo(5, 18 + sw2 * 1.4, 13, 0);
    g.closePath();
    g.fillStyle = cloak;
    g.fill();
    g.strokeStyle = U.rgba(p.race.accent, 0.72);
    g.lineWidth = 2;
    g.stroke();

    // cloak trim
    g.beginPath();
    g.moveTo(-5, -11);
    g.quadraticCurveTo(-15, 0, -5, 11);
    g.strokeStyle = U.rgba(p.race.accent, 0.45);
    g.lineWidth = 1.2;
    g.stroke();

    // shoulders
    ellipse(g, 5, -9, 9, 5.5, '#3a2f45');
    ellipse(g, 5, 9, 9, 5.5, '#3a2f45');
    ellipse(g, 5, -9, 9, 5.5, null, U.rgba(p.race.accent, 0.28), 1);
    ellipse(g, 5, 9, 9, 5.5, null, U.rgba(p.race.accent, 0.28), 1);

    // hood
    ellipse(g, 7, 0, 10, 9, '#3d3149');
    g.strokeStyle = U.rgba(p.race.accent, 0.4);
    g.lineWidth = 1.2;
    g.stroke();
    ellipse(g, 9, 0, 7, 6.2, '#1e1727');
    // eye glint
    ellipse(g, 12, -1.8, 1.9, 1.6, U.rgba(p.race.accent, 0.98));
    // clasp
    g.fillStyle = 'rgba(201,164,92,.8)';
    g.fillRect(2, -1, 3, 2);

    // hurt flash
    if (p.hurtFlash > 0) {
      g.beginPath();
      g.arc(0, 0, 17, 0, TAU);
      g.fillStyle = `rgba(220,60,70,${p.hurtFlash * 0.55})`;
      g.fill();
    }
    g.restore();
    g.restore();

    // cast glow
    if (p.castFlash > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const a = p.castFlash / 0.4;
      g.beginPath();
      g.arc(p.x, p.y - lift, 26 + (1 - a) * 26, 0, TAU);
      g.strokeStyle = `rgba(255,220,150,${a * 0.5})`;
      g.lineWidth = 3;
      g.stroke();
      g.restore();
    }

    // god ward
    if (p.shield > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const a = 0.18 + Math.sin(time * 6) * 0.05;
      g.beginPath();
      g.arc(p.x, p.y - lift, 30, 0, TAU);
      g.strokeStyle = `rgba(164,140,216,${a + 0.3})`;
      g.lineWidth = 3;
      g.stroke();
      g.beginPath();
      g.arc(p.x, p.y - lift, 30, 0, TAU);
      g.fillStyle = `rgba(164,140,216,${a * 0.35})`;
      g.fill();
      g.restore();
    }

    drawAttackTrail(p);
    drawOffAttackTrail(p);
    drawWeapon(p);
    drawOffWeapon(p);
  }

  /** The off-hand's swing arc, drawn a little cooler in colour so the
      two strikes can be told apart at a glance. */
  function drawOffAttackTrail(p) {
    const a = p.offAttack;
    if (!a || p.secondary.ranged) return;
    const g = ctx;
    const arc = a.data.arc || p.secondary.arc;
    const reach = a.data.reach || p.secondary.reach;
    const startRel = -a.swingDir * arc * 0.6;
    const endRel = a.swingDir * arc * 0.6;
    let from = startRel;
    let to = startRel;
    let alpha = 0;

    if (a.phase === 'active') {
      const t = U.easeOut(U.clamp(a.t / a.active, 0, 1));
      to = U.lerp(startRel, endRel, t);
      alpha = 0.26 * (1 - t * 0.35);
    } else if (a.phase === 'recovery') {
      to = endRel;
      alpha = 0.10 * (1 - U.clamp(a.t / a.recovery, 0, 1));
    }
    if (alpha <= 0) return;

    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    if (hi - lo < 0.01) return;

    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(p.x, p.y - (p.z || 0));
    g.rotate(a.angle);
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, reach, lo, hi);
    g.closePath();
    g.fillStyle = `rgba(168,220,255,${alpha * 0.5})`;
    g.fill();

    g.beginPath();
    g.arc(0, 0, reach * 0.92, lo, hi);
    g.strokeStyle = `rgba(214,240,255,${alpha * 1.35})`;
    g.lineWidth = 2.4;
    g.stroke();
    g.restore();
  }

  /* The off-hand armament, seen from above. It is short, so it is
     drawn with its own small vocabulary rather than the full weapon
     drawings — a second longsword in the left hand would be a
     silhouette mess and would fight the main weapon for the frame. */
  function drawOffWeapon(p) {
    const s = p.secondary;
    if (!s) return;
    const g = ctx;
    const ang = p.offAngle;
    const busy = !!p.offAttack;

    g.save();
    g.translate(p.x, p.y - (p.z || 0));
    g.rotate(ang);

    if (s.id === 'buckler') {
      // a round guard, held up and slightly to the left
      g.fillStyle = '#3b3024';
      g.beginPath();
      g.arc(9, 0, 8, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(201,164,92,.55)';
      g.lineWidth = 1.6;
      g.stroke();
      g.fillStyle = '#c9a45c';
      g.beginPath();
      g.arc(9, 0, 2.4, 0, TAU);
      g.fill();
    } else if (s.id === 'dirk') {
      g.strokeStyle = '#2f2820';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(4, 0);
      g.lineTo(12, 0);
      g.stroke();
      g.fillStyle = '#c9a45c';
      g.fillRect(10, -2.4, 2.4, 4.8);
      const blade = g.createLinearGradient(12, -2, 32, 2);
      blade.addColorStop(0, '#5b5563');
      blade.addColorStop(0.6, '#cfc6bd');
      blade.addColorStop(1, '#766b7c');
      g.beginPath();
      g.moveTo(12, -2);
      g.lineTo(32, 0);
      g.lineTo(12, 2);
      g.closePath();
      g.fillStyle = blade;
      g.fill();
    } else if (s.id === 'wand') {
      g.strokeStyle = '#4a3b2b';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(3, 0);
      g.lineTo(22, 0);
      g.stroke();
      g.save();
      g.globalCompositeOperation = 'lighter';
      const glow = g.createRadialGradient(25, 0, 0, 25, 0, 9);
      glow.addColorStop(0, `rgba(168,220,255,${busy ? 0.9 : 0.5})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(25, 0, 9, 0, TAU);
      g.fill();
      g.restore();
    } else if (s.id === 'pistol') {
      // a short barrel, pointing where the hand points
      g.fillStyle = '#3a2a20';
      g.fillRect(2, -2, 9, 4);
      g.fillStyle = '#4a4a52';
      g.fillRect(9, -1.4, 13, 2.8);
      if (busy) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = 'rgba(255,208,138,.75)';
        g.beginPath();
        g.arc(23, 0, 4.5, 0, TAU);
        g.fill();
        g.restore();
      }
    }

    g.restore();
  }

  function drawAttackTrail(p) {
    const a = p.attack;
    if (!a || p.weapon.ranged) return;
    const g = ctx;
    const arc = a.data.arc || p.weapon.arc;
    const reach = a.data.reach || p.weapon.reach;
    const startRel = -a.swingDir * arc * 0.6;
    const endRel = a.swingDir * arc * 0.6;
    let from = startRel;
    let to = startRel;
    let alpha = 0;

    if (a.phase === 'active') {
      const t = U.easeOut(U.clamp(a.t / a.active, 0, 1));
      to = U.lerp(startRel, endRel, t);
      alpha = 0.30 * (1 - t * 0.35);
    } else if (a.phase === 'recovery') {
      to = endRel;
      alpha = 0.12 * (1 - U.clamp(a.t / a.recovery, 0, 1));
    }
    if (alpha <= 0) return;

    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    if (hi - lo < 0.01) return;

    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(p.x, p.y - (p.z || 0));
    g.rotate(a.angle);
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, reach, lo, hi);
    g.closePath();
    g.fillStyle = `rgba(255,226,164,${alpha * 0.55})`;
    g.fill();

    g.beginPath();
    g.arc(0, 0, reach * 0.92, lo, hi);
    g.strokeStyle = `rgba(255,244,214,${alpha * 1.5})`;
    g.lineWidth = 3;
    g.stroke();
    g.restore();
  }

  /** The chained censer (the non-gun ranged armament). */
  function drawCenser(g, swinging) {
    g.strokeStyle = '#5a4d3c';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(8, 0);
    g.quadraticCurveTo(30, 8, 40, 2);
    g.stroke();
    g.beginPath();
    g.arc(46, 2, 8, 0, TAU);
    g.fillStyle = '#241d29';
    g.fill();
    g.strokeStyle = 'rgba(127,184,224,.7)';
    g.lineWidth = 1.5;
    g.stroke();
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    g.arc(46, 2, 7, 0, TAU);
    g.fillStyle = `rgba(143,211,255,${swinging ? 0.75 : 0.45})`;
    g.fill();
    g.restore();
  }

  /** Top-down blackpowder: stock, receiver, barrel and a muzzle flash. */
  function drawGun(g, w, swinging) {
    const id = w.id;
    const len = id === 'repeater' ? 98
      : id === 'handcannon' ? 82
        : id === 'blunderbuss' ? 74 : 84;
    const bore = id === 'handcannon' ? 8
      : id === 'blunderbuss' ? 6.5
        : id === 'repeater' ? 4.4 : 5;

    // stock
    g.fillStyle = '#3a2a20';
    g.beginPath();
    g.moveTo(2, -5);
    g.lineTo(28, -6.5);
    g.lineTo(28, 6.5);
    g.lineTo(2, 5);
    g.closePath();
    g.fill();

    // receiver
    g.fillStyle = '#2a2430';
    g.fillRect(24, -7.5, 20, 15);
    g.fillStyle = 'rgba(201,164,92,.7)';
    g.fillRect(26, -7.5, 3, 15);

    // barrel
    const steel = g.createLinearGradient(40, -bore, len, bore);
    steel.addColorStop(0, '#4a4450');
    steel.addColorStop(0.5, '#d6ccba');
    steel.addColorStop(1, '#6b6274');
    g.strokeStyle = steel;
    g.lineWidth = bore;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(40, 0);
    g.lineTo(len, 0);
    g.stroke();

    if (id === 'blunderbuss') {
      g.beginPath();
      g.moveTo(len - 2, -bore * 0.6);
      g.lineTo(len + 14, -bore * 1.5);
      g.lineTo(len + 14, bore * 1.5);
      g.lineTo(len - 2, bore * 0.6);
      g.closePath();
      g.fillStyle = steel;
      g.fill();
    }

    // gold bands
    g.strokeStyle = 'rgba(201,164,92,.72)';
    g.lineWidth = 1.6;
    for (const x of [44, len - 7]) {
      g.beginPath();
      g.moveTo(x, -bore * 0.8);
      g.lineTo(x, bore * 0.8);
      g.stroke();
    }

    // grip + hammer
    g.fillStyle = '#2b211d';
    g.fillRect(22, 4, 8, 12);
    g.fillStyle = 'rgba(201,164,92,.8)';
    g.fillRect(30, -9, 3, 5);

    if (swinging) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const fx = id === 'blunderbuss' ? len + 16 : len + 6;
      const flash = g.createRadialGradient(fx, 0, 0, fx, 0, 22);
      flash.addColorStop(0, 'rgba(255,244,210,.92)');
      flash.addColorStop(0.4, U.rgba(w.accent, 0.7));
      flash.addColorStop(1, U.rgba(w.accent, 0));
      g.fillStyle = flash;
      g.beginPath();
      g.arc(fx, 0, 22, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(255,230,170,.8)';
      g.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        g.beginPath();
        g.moveTo(fx + Math.cos(a) * 3, Math.sin(a) * 3);
        g.lineTo(fx + Math.cos(a) * 17, Math.sin(a) * 17);
        g.stroke();
      }
      g.restore();
    }
  }

  function drawWeapon(p) {
    const g = ctx;
    const w = p.weapon;
    const id = w.id;
    const ang = p.weaponAngle;
    const swinging = !!p.attack;

    g.save();
    g.translate(p.x, p.y - (p.z || 0));
    g.rotate(ang);

    if (w.ranged) {
      if (w.gun) drawGun(g, w, swinging);
      else drawCenser(g, swinging);
      g.restore();
      return;
    }

    let len = 60;
    let width = 4;
    if (id === 'greatsword') { len = 86; width = 9; }
    else if (id === 'spear') { len = 112; width = 2.4; }
    else if (id === 'daggers') { len = 40; width = 3.4; }
    else if (id === 'greataxe') { len = 66; width = 4; }
    else { len = 66; width = 4.2; }

    // grip
    g.strokeStyle = '#2f2820';
    g.lineWidth = 4.5;
    g.beginPath();
    g.moveTo(6, 0);
    g.lineTo(24, 0);
    g.stroke();
    g.fillStyle = '#c9a45c';
    g.fillRect(20, -4.5, 3, 9);

    if (id === 'spear') {
      g.strokeStyle = '#4a3b2b';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(18, 0);
      g.lineTo(len, 0);
      g.stroke();
      g.beginPath();
      g.moveTo(len - 22, -4);
      g.lineTo(len + 6, 0);
      g.lineTo(len - 22, 4);
      g.closePath();
      g.fillStyle = '#c7ced8';
      g.fill();
    } else if (id === 'greataxe') {
      g.strokeStyle = '#4a3b2b';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(18, 0);
      g.lineTo(len + 4, 0);
      g.stroke();
      g.beginPath();
      g.moveTo(len - 10, -3);
      g.quadraticCurveTo(len + 22, -26, len + 8, -2);
      g.quadraticCurveTo(len + 18, 22, len - 10, 3);
      g.closePath();
      const ax = g.createLinearGradient(len - 10, -20, len + 14, 20);
      ax.addColorStop(0, '#9a919e');
      ax.addColorStop(0.5, '#d3cabb');
      ax.addColorStop(1, '#5c5566');
      g.fillStyle = ax;
      g.fill();
      g.strokeStyle = 'rgba(201,164,92,.5)';
      g.lineWidth = 1;
      g.stroke();
    } else if (id === 'daggers') {
      // main blade
      const blade = g.createLinearGradient(22, -3, len, 3);
      blade.addColorStop(0, '#5b5563');
      blade.addColorStop(0.6, '#cfc6bd');
      blade.addColorStop(1, '#766b7c');
      g.beginPath();
      g.moveTo(24, -width);
      g.lineTo(len, 0);
      g.lineTo(24, width);
      g.closePath();
      g.fillStyle = blade;
      g.fill();
      // offhand, slightly offset
      g.save();
      g.translate(0, 7);
      g.rotate(-0.12);
      g.beginPath();
      g.moveTo(20, -1.5);
      g.lineTo(len - 8, 0);
      g.lineTo(20, 1.5);
      g.closePath();
      g.fillStyle = '#a9a0b0';
      g.fill();
      g.restore();
    } else {
      const blade = g.createLinearGradient(24, -width, len, width);
      blade.addColorStop(0, '#5d5666');
      blade.addColorStop(0.55, '#d6cdbe');
      blade.addColorStop(1, '#7a7082');
      g.beginPath();
      g.moveTo(24, -width);
      g.lineTo(len, 0);
      g.lineTo(24, width);
      g.closePath();
      g.fillStyle = blade;
      g.fill();
      g.strokeStyle = 'rgba(255,240,210,.18)';
      g.lineWidth = 1;
      g.stroke();
    }

    g.restore();
  }

  function drawEnemy(e) {
    const g = ctx;
    if (!e.alive) {
      g.save();
      g.globalAlpha = Math.max(0, 1 - e.deadT / 1.5);
      ellipse(g, e.x + 3, e.y + 8, e.radius * 1.05, e.radius * 0.55, 'rgba(0,0,0,.45)');
      g.translate(e.x, e.y);
      g.rotate(e.facing + 0.9);
      ellipse(g, 0, 0, e.radius, e.radius * 0.7, 'rgba(35,29,38,.8)');
      g.restore();
      return;
    }

    // shadow
    ellipse(g, e.x + 3, e.y + e.radius * 0.55, e.radius * 1.15, e.radius * 0.55, 'rgba(0,0,0,.45)');

    if (e.stun > 0 || e.rooted > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.beginPath();
      g.arc(e.x, e.y - e.radius * 0.4, e.radius + 8, 0, TAU);
      g.strokeStyle = e.rooted > 0 ? 'rgba(216,192,106,.35)' : 'rgba(140,180,220,.25)';
      g.lineWidth = 2;
      g.stroke();
      g.restore();
    }

    if (e.kind === 'hollow') drawHollow(e);
    else if (e.kind === 'hound') drawHound(e);
    else if (e.kind === 'sentinel') drawSentinel(e);
    else if (e.isBoss) drawBoss(e);

    drawEnemyBar(e);
  }

  function flashBody(g, e, radius) {
    if (e.hitFlash > 0) {
      g.beginPath();
      g.arc(0, 0, radius + 4, 0, TAU);
      g.fillStyle = `rgba(255,240,210,${e.hitFlash * 2.4})`;
      g.fill();
    }
  }

  function drawHollow(e) {
    const g = ctx;
    g.save();
    g.translate(e.x, e.y);
    g.rotate(e.facing);

    // ragged back
    ellipse(g, -5, 0, 12, 10, '#4f4859');
    // body
    ellipse(g, 1, 0, 11, 8.5, e.hitFlash > 0 ? '#e8dfd0' : '#8b8494');
    g.strokeStyle = 'rgba(0,0,0,.45)';
    g.lineWidth = 1.5;
    g.stroke();
    // arms
    g.strokeStyle = '#6e6579';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(4, -7);
    g.lineTo(15, -11);
    g.moveTo(4, 7);
    g.lineTo(15, 11);
    g.stroke();
    // head
    ellipse(g, 9, 0, 6.5, 5.5, '#625a6a');
    // eyes
    g.save();
    g.globalCompositeOperation = 'lighter';
    ellipse(g, 13.5, -2.3, 1.8, 1.7, 'rgba(235,65,75,.98)');
    ellipse(g, 13.5, 2.3, 1.8, 1.7, 'rgba(235,65,75,.98)');
    g.restore();
    flashBody(g, e, 12);
    g.restore();
  }

  function drawHound(e) {
    const g = ctx;
    g.save();
    g.translate(e.x, e.y);
    g.rotate(e.facing);
    // tail
    g.strokeStyle = '#3a3443';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-14, 0);
    g.quadraticCurveTo(-26, -8, -30, -2);
    g.stroke();
    // legs
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(-8, -6); g.lineTo(-11, -13);
    g.moveTo(7, -6); g.lineTo(10, -13);
    g.moveTo(-8, 6); g.lineTo(-11, 13);
    g.moveTo(7, 6); g.lineTo(10, 13);
    g.stroke();
    // body
    ellipse(g, 0, 0, 16, 8, e.hitFlash > 0 ? '#e8dfd0' : '#514a5c');
    ellipse(g, 8, 0, 10, 6.5, '#5d5568');
    // head
    ellipse(g, 17, 0, 7, 5.5, '#443c50');
    // eyes
    g.save();
    g.globalCompositeOperation = 'lighter';
    ellipse(g, 20, -2.6, 1.6, 1.5, 'rgba(245,75,85,.98)');
    ellipse(g, 20, 2.6, 1.6, 1.5, 'rgba(245,75,85,.98)');
    g.restore();
    g.restore();
  }

  function drawSentinel(e) {
    const g = ctx;
    g.save();
    g.translate(e.x, e.y);
    g.rotate(e.facing);

    // cape
    ellipse(g, -10, 0, 17, 18, '#1c1723');

    // body armour
    const armour = g.createRadialGradient(-5, -6, 4, 0, 0, 22);
    armour.addColorStop(0, '#4a4152');
    armour.addColorStop(0.65, '#312a3a');
    armour.addColorStop(1, '#1a1521');
    ellipse(g, 0, 0, 19, 17, e.hitFlash > 0 ? '#cfc6b8' : armour);
    g.strokeStyle = 'rgba(201,164,92,.35)';
    g.lineWidth = 1.4;
    g.stroke();

    // shoulder plates
    ellipse(g, 2, -14, 7, 5, '#3d3446');
    ellipse(g, 2, 14, 7, 5, '#3d3446');

    // shield in front
    g.beginPath();
    g.arc(2, 0, 25, -1.05, 1.05);
    g.strokeStyle = '#575061';
    g.lineWidth = 8;
    g.stroke();
    g.strokeStyle = 'rgba(201,164,92,.35)';
    g.lineWidth = 1.5;
    g.stroke();

    // helm
    ellipse(g, 10, 0, 8.5, 7.5, '#2b2532');
    g.fillStyle = 'rgba(201,164,92,.85)';
    g.fillRect(13, -3.5, 3, 7);

    // rune core
    g.save();
    g.globalCompositeOperation = 'lighter';
    ellipse(g, -1, 0, 3.6, 3.6, 'rgba(201,164,92,.8)');
    g.restore();

    flashBody(g, e, 20);
    g.restore();
  }

  function drawBoss(e) {
    const g = ctx;
    g.save();
    g.translate(e.x, e.y);
    g.rotate(e.facing);

    const flash = e.hitFlash > 0;

    // oppressive aura
    g.save();
    g.globalCompositeOperation = 'lighter';
    const aura = g.createRadialGradient(0, 0, 14, 0, 0, e.radius * 2.4);
    aura.addColorStop(0, `rgba(201,164,92,${e.phase === 2 ? 0.2 : 0.12})`);
    aura.addColorStop(0.5, 'rgba(140,60,50,.05)');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = aura;
    g.beginPath();
    g.arc(0, 0, e.radius * 2.4, 0, TAU);
    g.fill();
    g.restore();

    // cape
    g.beginPath();
    g.moveTo(8, -34);
    g.quadraticCurveTo(-54, -46, -60, 0);
    g.quadraticCurveTo(-54, 46, 8, 34);
    g.closePath();
    const cape = g.createLinearGradient(12, 0, -58, 0);
    cape.addColorStop(0, '#33273d');
    cape.addColorStop(1, '#0f0b14');
    g.fillStyle = cape;
    g.fill();
    g.strokeStyle = 'rgba(201,164,92,.3)';
    g.lineWidth = 1.8;
    g.stroke();

    // body
    const armour = g.createRadialGradient(-9, -12, 9, 0, 0, 48);
    armour.addColorStop(0, flash ? '#e6ddcc' : '#584b61');
    armour.addColorStop(0.55, flash ? '#b7ad9c' : '#342a3d');
    armour.addColorStop(1, '#140f1a');
    ellipse(g, 0, 0, 43, 39, armour);
    g.strokeStyle = 'rgba(201,164,92,.55)';
    g.lineWidth = 2.4;
    g.stroke();

    // plate lines
    g.strokeStyle = 'rgba(201,164,92,.22)';
    g.lineWidth = 1.3;
    g.beginPath();
    g.arc(0, 0, 29, -1.1, 1.1);
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 16, 1.4, 4.9);
    g.stroke();

    // shoulders
    ellipse(g, 0, -32, 15, 10, '#443850');
    ellipse(g, 0, 32, 15, 10, '#443850');
    ellipse(g, 0, -32, 15, 10, null, 'rgba(201,164,92,.3)', 1.2);
    ellipse(g, 0, 32, 15, 10, null, 'rgba(201,164,92,.3)', 1.2);

    // helm
    ellipse(g, 13, 0, 17, 15, '#2a2233');
    g.strokeStyle = 'rgba(201,164,92,.3)';
    g.lineWidth = 1.4;
    g.stroke();
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(255,196,96,.98)';
    g.fillRect(20, -8, 5, 6);
    g.fillRect(20, 3, 5, 6);
    g.restore();

    // crown spikes
    g.fillStyle = '#c9a45c';
    for (let i = -2; i <= 2; i++) {
      const yy = i * 8.5;
      g.beginPath();
      g.moveTo(3 + Math.abs(i) * 1.5, yy - 3);
      g.lineTo(-14 - Math.abs(i) * 4, yy);
      g.lineTo(3 + Math.abs(i) * 1.5, yy + 3);
      g.closePath();
      g.fill();
    }

    // chest rune
    g.save();
    g.globalCompositeOperation = 'lighter';
    const pulse = 0.6 + Math.sin(time * 3) * 0.2 + (e.phase === 2 ? 0.2 : 0);
    g.beginPath();
    g.arc(-2, 0, 9, 0, TAU);
    g.fillStyle = `rgba(236,211,154,${pulse * 0.7})`;
    g.fill();
    g.beginPath();
    g.arc(-2, 0, 17, 0, TAU);
    g.fillStyle = `rgba(201,164,92,${pulse * 0.12})`;
    g.fill();
    g.restore();

    g.restore();

    // greatsword in world space
    let wa = e.facing + 0.9;
    if (e.action && e.action.kind === 'cleave') {
      const act = e.action;
      if (e.state === 'windup') {
        wa = e.facing - 1.1;
      } else if (e.state === 'active' || e.state === 'recover') {
        const t = e.state === 'active' ? U.easeOut(U.clamp(e.stateT / act.active, 0, 1)) : 1;
        wa = e.facing - 1.1 + 2.2 * t;
      }
    } else if (e.action && e.action.kind === 'charge' && e.state === 'windup') {
      wa = e.facing + 1.5;
    }

    g.save();
    g.translate(e.x, e.y);
    g.rotate(wa);
    g.strokeStyle = '#4a3b2b';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(20, 0);
    g.lineTo(52, 0);
    g.stroke();

    const blade = g.createLinearGradient(52, -12, 156, 12);
    blade.addColorStop(0, '#6a6075');
    blade.addColorStop(0.5, '#e0d6c4');
    blade.addColorStop(1, '#7d7184');
    g.beginPath();
    g.moveTo(52, -13);
    g.lineTo(158, 0);
    g.lineTo(52, 13);
    g.closePath();
    g.fillStyle = blade;
    g.fill();
    g.strokeStyle = 'rgba(236,211,154,.45)';
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
  }

  function drawEnemyBar(e) {
    if (!e.alive || e.isBoss) return;
    if (e.hp >= e.maxHp && e.hpVisible <= 0) return;
    const g = ctx;
    const w = e.def.elite ? 58 : 32;
    const h = e.def.elite ? 5 : 3;
    const x = e.x - w / 2;
    const y = e.y - e.radius - (e.def.elite ? 22 : 14);
    g.fillStyle = 'rgba(5,4,8,.75)';
    g.fillRect(x - 1, y - 1, w + 2, h + 2);
    g.fillStyle = e.def.elite ? '#b03b45' : '#8e3a42';
    g.fillRect(x, y, w * U.clamp(e.hp / e.maxHp, 0, 1), h);
    if (e.def.elite) {
      g.font = '500 9px Cinzel, Georgia, serif';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(233,226,210,.7)';
      g.fillText(e.def.name.toUpperCase(), e.x, y - 5);
    }
  }

  /* ───────────────────────── projectiles ─────────────────────── */

  function drawProjectiles(game) {
    const g = ctx;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const p of game.projectiles) {
      const px = p.prevX;
      const py = p.prevY;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(p.x, p.y);
      g.strokeStyle = U.rgba(p.color, 0.35);
      g.lineWidth = p.radius * 1.3;
      g.lineCap = 'round';
      g.stroke();

      g.beginPath();
      g.arc(p.x, p.y, p.radius * (1 + Math.sin(p.bob) * 0.08), 0, TAU);
      g.fillStyle = U.rgba(p.color, 0.35);
      g.fill();

      g.beginPath();
      g.arc(p.x, p.y, p.radius * 0.55, 0, TAU);
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.fill();

      if (p.type === 'lance') {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.angle);
        g.beginPath();
        g.moveTo(24, 0);
        g.lineTo(-20, -10);
        g.lineTo(-10, 0);
        g.lineTo(-20, 10);
        g.closePath();
        g.fillStyle = 'rgba(180,225,255,.55)';
        g.fill();
        g.restore();
      }
    }
    g.restore();
  }

  /* ─────────────────────────── particles ─────────────────────── */

  function drawParticles(game) {
    const g = ctx;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const p of game.particles) {
      const a = U.clamp(p.life / p.maxLife, 0, 1);
      const size = Math.max(0.4, p.size * (0.4 + a * 0.6));
      if (p.shape === 'spark') {
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        g.strokeStyle = U.rgba(p.color, a * 0.85);
        g.lineWidth = size * 0.7;
        g.stroke();
      } else {
        g.beginPath();
        g.arc(p.x, p.y, size, 0, TAU);
        g.fillStyle = U.rgba(p.color, a * (p.glow ? 0.85 : 0.55));
        g.fill();
        if (p.glow && size > 2) {
          g.beginPath();
          g.arc(p.x, p.y, size * 2.2, 0, TAU);
          g.fillStyle = U.rgba(p.color, a * 0.12);
          g.fill();
        }
      }
    }
    g.restore();
  }

  function drawFloatTexts(game) {
    const g = ctx;
    g.save();
    g.textAlign = 'center';
    for (const t of game.texts) {
      const a = U.clamp(t.life / t.maxLife, 0, 1);
      g.font = `${t.bold ? '600' : '500'} ${t.size}px Cinzel, Georgia, serif`;
      g.fillStyle = U.rgba(t.color, a);
      g.shadowColor = 'rgba(0,0,0,.9)';
      g.shadowBlur = 4;
      g.fillText(t.text, t.x, t.y);
    }
    g.restore();
  }

  /* ────────────────────────── lost runes ─────────────────────── */

  function drawLostRunes(game) {
    const lost = game.lostRunes;
    if (!lost) return;
    const g = ctx;
    const pulse = 0.7 + Math.sin(time * 3.2) * 0.3;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const halo = g.createRadialGradient(lost.x, lost.y, 2, lost.x, lost.y, 56);
    halo.addColorStop(0, `rgba(255,225,150,${0.5 * pulse})`);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(lost.x, lost.y, 56, 0, TAU);
    g.fill();
    g.restore();

    g.save();
    g.globalAlpha = 0.8;
    g.font = '600 18px Cinzel, Georgia, serif';
    g.textAlign = 'center';
    g.fillStyle = '#ecd39a';
    g.fillText('◆', lost.x, lost.y + 6);
    g.restore();
  }

  /* ───────────────────────── atmosphere ──────────────────────── */

  function drawAtmosphere(dt, game, titleMode) {
    const g = ctx;

    // drifting embers
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const e of embers) {
      e.y -= e.vy * dt * 1.4;
      e.x += e.vx * dt * 1.4;
      if (e.y < -0.02) { e.y = 1.02; e.x = Math.random(); }
      if (e.x < -0.02) e.x = 1.02;
      if (e.x > 1.02) e.x = -0.02;
      const flicker = 0.65 + Math.sin(time * 2 + e.phase) * 0.35;
      g.beginPath();
      g.arc(e.x * W, e.y * H, e.size, 0, TAU);
      g.fillStyle = e.ember
        ? `rgba(230,160,90,${e.alpha * flicker})`
        : `rgba(190,185,195,${e.alpha * 0.4 * flicker})`;
      g.fill();
    }
    g.restore();

    // slow fog
    g.save();
    g.globalCompositeOperation = 'screen';
    for (let i = 0; i < 3; i++) {
      const cx = W * (0.25 + 0.25 * i) + Math.sin(time * 0.06 + i * 2) * W * 0.12;
      const cy = H * (0.35 + 0.18 * i) + Math.cos(time * 0.05 + i) * H * 0.1;
      const r = Math.max(W, H) * (0.3 + i * 0.06);
      const fog = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      fog.addColorStop(0, `rgba(60,55,72,${titleMode ? 0.05 : 0.03})`);
      fog.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fog;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fill();
    }
    g.restore();

    /* ── time of day and weather ── */
    const wth = AC.Weather;
    const day = wth ? wth.daylight() : 0;
    const tw = wth ? wth.twilight() : 0;
    const rainAmt = wth ? wth.rain() : 0;
    const storm = wth ? wth.isStorm() : false;
    const flash = wth ? wth.flash : 0;

    if (day > 0.01) {
      g.save();
      g.globalCompositeOperation = 'screen';
      g.fillStyle = `rgba(126,152,190,${0.17 * day})`;
      g.fillRect(0, 0, W, H);
      g.restore();
    }

    if (tw > 0.02) {
      g.save();
      g.globalCompositeOperation = 'screen';
      g.fillStyle = `rgba(222,132,74,${0.11 * tw})`;
      g.fillRect(0, 0, W, H);
      g.restore();
    }

    if (rainAmt > 0.01) {
      g.save();
      g.fillStyle = `rgba(8,12,20,${0.22 * rainAmt})`;
      g.fillRect(0, 0, W, H);
      g.restore();
    }

    // rain streaks (screen space)
    if (rainAmt > 0.02) {
      if (!rainDrops.length) {
        for (let i = 0; i < 260; i++) {
          rainDrops.push({
            x: Math.random(),
            y: Math.random(),
            len: U.rand(14, 30),
            speed: U.rand(0.9, 1.8),
          });
        }
      }
      const count = Math.floor(rainDrops.length * Math.min(1, 0.3 + rainAmt));
      g.save();
      g.strokeStyle = `rgba(172,198,224,${0.14 + 0.2 * rainAmt})`;
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 0; i < count; i++) {
        const d = rainDrops[i];
        d.y += d.speed * dt * 1.15;
        d.x -= d.speed * dt * 0.16;
        if (d.y > 1.02) { d.y = -0.03; d.x = Math.random(); }
        if (d.x < -0.03) d.x = 1.03;
        g.moveTo(d.x * W, d.y * H);
        g.lineTo((d.x + 0.006) * W, (d.y - d.len / H) * H);
      }
      g.stroke();
      g.restore();
    }

    // lightning bolt
    if (flash > 0.3) drawBolt2D(g, flash);

    // vignette
    const vg = g.createRadialGradient(
      W / 2, H / 2, Math.min(W, H) * 0.28,
      W / 2, H / 2, Math.max(W, H) * 0.75
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.7, `rgba(4,3,7,${Math.max(0.08, 0.3 - 0.2 * day)})`);
    vg.addColorStop(1, `rgba(3,2,5,${Math.max(0.24, 0.82 - 0.55 * day)})`);
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);

    // low warm tint
    g.save();
    g.globalCompositeOperation = 'overlay';
    g.fillStyle = 'rgba(60,35,20,.05)';
    g.fillRect(0, 0, W, H);
    g.restore();
  }

  /** Screen-space lightning, deterministic for each strike. */
  function drawBolt2D(g, flash) {
    const wth = AC.Weather;
    let seed = (wth && wth.boltSeed) || 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const xTop = (wth ? wth.boltX : 0.5) * W;
    const yEnd = H * 0.68;
    const segs = 11;
    const pts = [[xTop, -20]];
    for (let i = 1; i <= segs; i++) {
      pts.push([xTop + (rnd() - 0.5) * 130 * (i / segs), (yEnd * i) / segs]);
    }
    const a = Math.min(1, flash * 1.3);

    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    g.lineJoin = 'round';

    const strokePath = () => {
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
    };

    g.strokeStyle = `rgba(140,175,255,${0.15 * a})`;
    g.lineWidth = 14;
    strokePath();
    g.strokeStyle = `rgba(235,245,255,${0.85 * a})`;
    g.lineWidth = 2.4;
    strokePath();

    g.strokeStyle = `rgba(210,230,255,${0.45 * a})`;
    g.lineWidth = 1.3;
    for (let b = 0; b < 3; b++) {
      const at = 2 + Math.floor(rnd() * (pts.length - 5));
      const bx = pts[at][0];
      const by = pts[at][1];
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + (rnd() - 0.5) * 150, by + 40 + rnd() * 70);
      g.stroke();
    }
    g.restore();
  }

  AC.Render = {
    init, resize, draw, screenToWorld,
    get width() { return W; },
    get height() { return H; },
    get zoom() { return zoom; },
  };
})(window.AC);
