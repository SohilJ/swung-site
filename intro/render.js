// Copied unchanged from SohilJ/Swung design/intro-animation/render.js (the app's intro sandbox). Edit it there and copy it here.
// Draws the swing as blocks. Each frame the body is painted into a small hidden mask, then
// a quadtree walks the mask: big blocks where the body is solid, smaller ones at the edges,
// down to the current smallest cell size. Shrinking that size over the swing is the
// "abstract to clear" effect.

const Render = (() => {
  const mask = document.createElement('canvas');
  const mctx = mask.getContext('2d', { willReadFrequently: true });
  const MASK_SCALE = 2; // device pixels per mask pixel

  let satCov = new Float32Array(0), satTone = new Float32Array(0);

  const rad = d => d * Math.PI / 180;

  function camera(yaw, pitch) {
    const a = rad(yaw), b = rad(pitch);
    const c = [Math.sin(a), 0, Math.cos(a)];
    const right = [Math.cos(a), 0, -Math.sin(a)];
    const c2 = [c[0] * Math.cos(b), Math.sin(b), c[2] * Math.cos(b)];
    const up2 = [-c[0] * Math.sin(b), Math.cos(b), -c[2] * Math.sin(b)];
    const d = (p, v) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
    return p => [d(p, right), d(p, up2), d(p, c2)];
  }

  // Small stable hash so a cell keeps its glyph from frame to frame.
  function hash(x, y, s, seed) {
    let h = (x * 374761393 + y * 668265263 + s * 2246822519 + seed * 3266489917) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // The golfer, posed and seen from the scene's camera, as a mask painter.
  function golfer(scene) {
    return (pc, w, h) => {
      const proj = camera(scene.yaw, scene.pitch);
      const scale = h * scene.zoom / 2.55;
      const centre = proj([scene.lefty ? -0.05 : 0.05, 1.08, 0.3]);
      // cx, cy: where the figure's middle sits, as a fraction of the frame.
      const ox = w * (scene.cx ?? 0.5) - centre[0] * scale, oy = h * (scene.cy ?? 0.5) + centre[1] * scale;
      const P = p => { const q = proj(p); return [ox + q[0] * scale, oy - q[1] * scale, q[2]]; };

      const J = Swing.pose(scene.t, scene);
      const { caps, blobs, polys } = Swing.parts(J, scene);
      const items = [];
      for (const c of caps) { const a = P(c.a), b = P(c.b); items.push({ z: (a[2] + b[2]) / 2, c, a, b, type: 'cap' }); }
      for (const b of blobs) { const p = P(b.c); items.push({ z: p[2] + b.r, c: b, p, type: 'blob' }); }
      for (const g of polys) { const pts = g.pts.map(P); items.push({ z: pts.reduce((s, q) => s + q[2], 0) / pts.length - 0.1, c: g, pts, type: 'poly' }); }

      // Clubhead trail: a fading arc behind the head.
      if (scene.trail > 0 && scene.club !== false) {
        const steps = 14;
        for (let i = 0; i < steps; i++) {
          const t0 = scene.t - scene.trail * (i + 1) / steps, t1 = scene.t - scene.trail * i / steps;
          if (t0 < 0) break;
          const a = P(Swing.pose(t0, scene).club), b = P(Swing.pose(t1, scene).club);
          items.push({ z: -9, c: { r: 0.022 * (1 - i / steps), tone: 0.35 * (1 - i / steps) }, a, b, type: 'cap', trail: true });
        }
      }

      items.sort((m, n) => m.z - n.z);
      pc.lineCap = 'round';
      for (const it of items) {
        const tone = Math.round(Math.max(0.05, it.c.tone) * 255);
        const col = `rgb(255,${tone},0)`;
        if (it.type === 'cap') {
          pc.strokeStyle = col;
          pc.lineWidth = Math.max(0.6, it.c.r * 2 * scale);
          pc.beginPath(); pc.moveTo(it.a[0], it.a[1]); pc.lineTo(it.b[0], it.b[1]); pc.stroke();
        } else if (it.type === 'blob') {
          pc.fillStyle = col;
          pc.beginPath(); pc.arc(it.p[0], it.p[1], it.c.r * scale, 0, Math.PI * 2); pc.fill();
        } else {
          pc.fillStyle = col;
          pc.beginPath();
          it.pts.forEach((q, i) => i ? pc.lineTo(q[0], q[1]) : pc.moveTo(q[0], q[1]));
          pc.closePath(); pc.fill();
        }
      }
    };
  }

  // The word as a mask painter. opts: text, family, weight, size (pt on a 393 pt wide
  // iPhone screen), tracking (em), cx / cy (frame fractions).
  function wordPainter(opts) {
    return (pc, w, h) => {
      const px = opts.size * w / 393;
      pc.font = `${opts.weight} ${px}px ${opts.family}`;
      pc.letterSpacing = `${opts.tracking * px}px`;
      const m = pc.measureText(opts.text);
      // letterSpacing also pads after the last letter; leave that out when centring.
      const textW = m.width - opts.tracking * px;
      pc.fillStyle = 'rgb(255,255,0)';
      pc.textAlign = 'left';
      pc.textBaseline = 'alphabetic';
      pc.fillText(opts.text, opts.cx * w - textW / 2, opts.cy * h + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      pc.letterSpacing = '0px';
    };
  }

  // The word's box in device px inside rect: its advance width by its ink height, laid out
  // exactly as wordPainter draws it.
  function wordBox(rect, opts) {
    const px = opts.size * rect.w / 393;
    mctx.font = `${opts.weight} ${px}px ${opts.family}`;
    mctx.letterSpacing = `${opts.tracking * px}px`;
    const m = mctx.measureText(opts.text);
    mctx.letterSpacing = '0px';
    const w = m.width - opts.tracking * px;
    const asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent;
    const baseline = rect.y + opts.cy * rect.h + (asc - desc) / 2;
    return { x: rect.x + opts.cx * rect.w - w / 2, y: baseline - asc, w, h: asc + desc };
  }

  // Two painters cross-faded: mix 0 is all `a`, 1 is all `b`. Each is drawn on its own layer
  // first so overlapping body parts don't double up. Halfway both are fully there (their union),
  // so the shape stays solid instead of thinning out to half coverage.
  const layers = [document.createElement('canvas'), document.createElement('canvas')];
  function blend(a, b, mix) {
    return (pc, w, h) => {
      [a, b].forEach((painter, i) => {
        const layer = layers[i];
        if (layer.width !== w || layer.height !== h) { layer.width = w; layer.height = h; }
        const lc = layer.getContext('2d');
        lc.setTransform(1, 0, 0, 1, 0, 0);
        lc.clearRect(0, 0, w, h);
        painter(lc, w, h);
      });
      pc.globalAlpha = Math.min(1, 2 * (1 - mix));
      pc.drawImage(layers[0], 0, 0);
      pc.globalCompositeOperation = 'lighter';
      pc.globalAlpha = Math.min(1, 2 * mix);
      pc.drawImage(layers[1], 0, 0);
      pc.globalCompositeOperation = 'source-over';
      pc.globalAlpha = 1;
    };
  }

  // Paint into the mask (alpha = coverage, green = tone) and build the lookup tables.
  function paintMask(w, h, painter) {
    if (mask.width !== w || mask.height !== h) { mask.width = w; mask.height = h; }
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, w, h);
    painter(mctx, w, h);

    // Summed-area tables so any block's coverage is four lookups.
    const data = mctx.getImageData(0, 0, w, h).data;
    const W = w + 1, n = W * (h + 1);
    if (satCov.length < n) { satCov = new Float32Array(n); satTone = new Float32Array(n); }
    for (let x = 0; x <= w; x++) { satCov[x] = 0; satTone[x] = 0; }
    for (let y = 1; y <= h; y++) {
      let rc = 0, rt = 0;
      satCov[y * W] = 0; satTone[y * W] = 0;
      for (let x = 1; x <= w; x++) {
        const i = ((y - 1) * w + (x - 1)) * 4;
        const cov = data[i + 3] / 255;
        rc += cov; rt += cov * data[i + 1] / 255;
        satCov[y * W + x] = satCov[(y - 1) * W + x] + rc;
        satTone[y * W + x] = satTone[(y - 1) * W + x] + rt;
      }
    }
    return { W, w, h };
  }

  function boxSum(sat, W, x0, y0, x1, y1) {
    return sat[y1 * W + x1] - sat[y0 * W + x1] - sat[y1 * W + x0] + sat[y0 * W + x0];
  }

  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // Add one block's glyph to the shared path. x, y, s in device pixels.
  function glyph(path, x, y, s, cov, tone, r, look) {
    const g = s * look.gap;
    const gx = x + g / 2, gy = y + g / 2, gs = s - g;
    const level = Math.min(1, cov * (0.55 + 0.45 * tone));
    switch (look.style) {
      case 'halftone': {
        const d = gs * 0.62 * Math.sqrt(level);
        const cx = x + s / 2, cy = y + s / 2;
        path.moveTo(cx, cy - d); path.lineTo(cx + d, cy); path.lineTo(cx, cy + d); path.lineTo(cx - d, cy); path.closePath();
        return;
      }
      case 'dots': {
        const rr = gs * 0.5 * Math.sqrt(level);
        path.moveTo(x + s / 2 + rr, y + s / 2); path.arc(x + s / 2, y + s / 2, rr, 0, Math.PI * 2);
        return;
      }
      case 'dither': {
        const sub = gs / 4;
        if (sub < 1.5) { path.rect(gx, gy, gs, gs); return; }
        const thresh = level * 16 + (r - 0.5) * 3;
        for (let i = 0; i < 16; i++) {
          if (BAYER[i] < thresh) path.rect(gx + (i % 4) * sub, gy + (i >> 2) * sub, sub * 0.86, sub * 0.86);
        }
        return;
      }
      default: { // mosaic
        const softness = 1.6 - tone; // arms and legs pick up more holes and dots
        if (cov < 0.6 && gs >= 9 && !look.solidEdges) { // solidEdges: big refine blocks stay whole
          const k = gs >= 24 ? 3 : 2, step = gs / k, rr = step * 0.3;
          for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
            const cx = gx + (i + 0.5) * step, cy = gy + (j + 0.5) * step;
            path.moveTo(cx + rr, cy); path.arc(cx, cy, rr, 0, Math.PI * 2);
          }
        } else if (r < look.ringMix * softness) {
          path.rect(gx, gy, gs, gs);
          const rr = gs * 0.3;
          path.moveTo(x + s / 2 + rr, y + s / 2); path.arc(x + s / 2, y + s / 2, rr, 0, Math.PI * 2, true);
        } else if (r < (look.ringMix + look.dotMix) * softness) {
          const rr = gs * 0.5;
          path.moveTo(x + s / 2 + rr, y + s / 2); path.arc(x + s / 2, y + s / 2, rr, 0, Math.PI * 2);
        } else {
          path.rect(gx, gy, gs, gs);
        }
      }
    }
  }

  // Turn what `painter` draws into a list of blocks, in device px inside rect.
  // look.cell: smallest block (device px). look.spread: how many times bigger solid blocks may be.
  // A block is { x, y, s, cov, tone, r }, or { x, y, s, r, stray: true } for a small edge mark.
  function blocks(rect, look, painter) {
    const mw = Math.max(8, Math.round(rect.w / MASK_SCALE)), mh = Math.max(8, Math.round(rect.h / MASK_SCALE));
    const { W } = paintMask(mw, mh, painter);
    const k = rect.w / mw;
    const minCell = Math.max(1, look.cell / k);
    // look.box (device px): tile only that box with even blocks, none bigger than the cell.
    const levels = look.box || !look.edgeSplit ? 0 : Math.max(0, Math.round(Math.log2(Math.max(1, look.spread))));
    const root = minCell * 2 ** levels;
    const out = [];
    const jitter = look.jitter;

    const visit = (x, y, s, depth) => {
      const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
      const x1 = Math.min(mw, Math.ceil(x + s)), y1 = Math.min(mh, Math.ceil(y + s));
      if (x1 <= x0 || y1 <= y0) return;
      const area = s * s;
      const c = boxSum(satCov, W, x0, y0, x1, y1);
      const cov = c / area;
      if (cov < 0.015) return;
      if (depth < levels && cov < look.solid) {
        const hs = s / 2;
        visit(x, y, hs, depth + 1); visit(x + hs, y, hs, depth + 1);
        visit(x, y + hs, hs, depth + 1); visit(x + hs, y + hs, hs, depth + 1);
        return;
      }
      const tone = c > 0 ? boxSum(satTone, W, x0, y0, x1, y1) / c : 1;
      const gi = Math.round(x / s), gj = Math.round(y / s), gs = Math.round(s * 100);
      const r = hash(gi, gj, gs, look.seed);
      if (cov < look.fill) {
        // Stray bits at the edge: a few survive as small marks.
        if (hash(gi, gj, gs + 7, look.seed) < look.scatter * cov / look.fill) {
          const ds = s * k * 0.45;
          out.push({ x: rect.x + x * k + (s * k - ds) / 2, y: rect.y + y * k + (s * k - ds) / 2, s: ds, r, stray: true });
        }
        return;
      }
      let dx = 0, dy = 0;
      if (jitter > 0) {
        dx = (hash(gi, gj, gs + 1, look.seed) - 0.5) * jitter * s * k;
        dy = (hash(gi, gj, gs + 2, look.seed) - 0.5) * jitter * s * k;
      }
      out.push({ x: rect.x + x * k + dx, y: rect.y + y * k + dy, s: s * k, cov: Math.min(1, cov), tone, r });
    };

    let cols, rows, offX, offY;
    if (look.box) {
      // Whole blocks inside the box, centred across it.
      const bx = (look.box.x - rect.x) / k, by = (look.box.y - rect.y) / k;
      const bw = look.box.w / k, bh = look.box.h / k;
      cols = Math.max(1, Math.floor(bw / root + 1e-6));
      rows = Math.max(1, Math.round(bh / root));
      offX = bx + (bw - cols * root) / 2;
      offY = by + (bh - rows * root) / 2;
    } else {
      // Root grid centred on the frame so cells split symmetrically.
      cols = Math.ceil(mw / root) + 1; rows = Math.ceil(mh / root) + 1;
      offX = (mw - cols * root) / 2; offY = (mh - rows * root) / 2;
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) visit(offX + i * root, offY + j * root, root, 0);

    return out;
  }

  // Add one block to a path; grow scales it about its centre (the morphs use this).
  function addBlock(path, b, look, grow = 1) {
    if (grow <= 0.01) return;
    const s = b.s * grow, x = b.x + (b.s - s) / 2, y = b.y + (b.s - s) / 2;
    if (b.stray) path.rect(x, y, s, s);
    else glyph(path, x, y, s, b.cov, b.tone, b.r, look);
  }

  function draw(ctx, list, look) {
    const path = new Path2D();
    for (const b of list) addBlock(path, b, look);
    ctx.fillStyle = look.ink;
    ctx.fill(path); // nonzero: ring holes are wound the other way, and overlapping blocks stay filled
  }

  function figure(ctx, rect, scene, look) { draw(ctx, blocks(rect, look, golfer(scene)), look); }
  function word(rect, look, opts) { return blocks(rect, look, wordPainter(opts)); }

  // The word as a tree of blocks inside its box, for a refine that splits block by block.
  // Root blocks are the biggest power-of-two multiple of look.cell that fits the word's height;
  // each level halves, so children sit exactly inside their parent. A block stops splitting
  // once it is solid and no bigger than look.cell * look.spread, the same rule as the still word.
  // Node: { x, y, s, cov, tone, r, d (depth), kids? } in device px.
  function wordTree(rect, look, opts) {
    const mw = Math.max(8, Math.round(rect.w / MASK_SCALE)), mh = Math.max(8, Math.round(rect.h / MASK_SCALE));
    const { W } = paintMask(mw, mh, wordPainter(opts));
    const k = rect.w / mw;
    const box = wordBox(rect, opts);
    const levels = Math.max(0, Math.floor(Math.log2(box.h / look.cell)));
    const top = look.cell * 2 ** levels;
    const maxSolid = look.cell * Math.max(1, look.spread);
    const node = (x, y, s, d) => {
      const x0 = Math.max(0, Math.floor((x - rect.x) / k)), y0 = Math.max(0, Math.floor((y - rect.y) / k));
      const x1 = Math.min(mw, Math.ceil((x + s - rect.x) / k)), y1 = Math.min(mh, Math.ceil((y + s - rect.y) / k));
      if (x1 <= x0 || y1 <= y0) return null;
      const c = boxSum(satCov, W, x0, y0, x1, y1);
      const cov = c / ((s / k) ** 2);
      if (cov < 0.015) return null;
      const n = {
        x, y, s, d, cov: Math.min(1, cov),
        tone: boxSum(satTone, W, x0, y0, x1, y1) / c,
        r: hash(Math.round(x / s), Math.round(y / s), Math.round(s * 100), look.seed),
      };
      if (d < levels && (cov < look.solid || s > maxSolid)) {
        const h = s / 2;
        n.kids = [node(x, y, h, d + 1), node(x + h, y, h, d + 1), node(x, y + h, h, d + 1), node(x + h, y + h, h, d + 1)].filter(Boolean);
      }
      return n;
    };
    const cols = Math.ceil(box.w / top), rows = Math.ceil(box.h / top);
    const ox = box.x + (box.w - cols * top) / 2, oy = box.y + (box.h - rows * top) / 2;
    const roots = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const n = node(ox + i * top, oy + j * top, top, 0);
      if (n) roots.push(n);
    }
    return { roots, levels, box };
  }

  // Debug overlay: the stick figure itself.
  function bones(ctx, rect, scene, color) {
    const proj = camera(scene.yaw, scene.pitch);
    const h = rect.h, w = rect.w;
    const scale = h * scene.zoom / 2.55;
    const centre = proj([scene.lefty ? -0.05 : 0.05, 1.08, 0.3]);
    const ox = rect.x + w * (scene.cx ?? 0.5) - centre[0] * scale, oy = rect.y + h * (scene.cy ?? 0.5) + centre[1] * scale;
    const P = p => { const q = proj(p); return [ox + q[0] * scale, oy - q[1] * scale]; };
    const { caps, blobs } = Swing.parts(Swing.pose(scene.t, scene), scene);
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, h / 500);
    ctx.beginPath();
    for (const c of caps) { const a = P(c.a), b = P(c.b); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    for (const b of blobs) { const p = P(b.c); const r = b.r * scale; ctx.moveTo(p[0] + r, p[1]); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); }
    ctx.stroke();
    ctx.restore();
  }

  return { figure, bones, blocks, golfer, word, wordTree, wordPainter, wordBox, blend, draw, addBlock, hash };
})();
