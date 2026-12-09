// Plays the Swung intro once on the waitlist page: the golfer made of blocks swings, breaks up,
// and SWUNG refines in. It's the "Locked in" look with Ending 2 ("refine") from the app's
// intro sandbox (SohilJ/Swung, design/intro-animation/app.js), with the editing panel, the
// other endings and the haptics left out. Swing, Render and Morph come from that sandbox
// unchanged. When the word locks in, the page's `intro-done` event fires and the form fades in.

(() => {
  // The sandbox's DEFAULTS with the "Locked in" preset applied.
  const S = {
    duration: 2.2, tempo: 3.7, preroll: 0.5, hold: 0.1,
    coarse: 56, fine: 13.5, resolveStart: 0, resolveEnd: 0.57, curve: 1, snap: true, spread: 4, edgeSplit: true,
    style: 'mosaic', gap: 0.06, ringMix: 0.19, dotMix: 0.25, fill: 0.42, solid: 0.94, scatter: 0.45, jitter: 0.2,
    seed: 7, ink: '#196d17',
    yaw: 0, pitch: 6, zoom: 1.08, orbit: 111, lefty: false,
    size: 0.4, posX: 0, posY: -0.04,
    club: true, clubLength: 0.8, trail: 0,
    word: 'SWUNG', family: '-apple-system, "SF Pro Display", system-ui, sans-serif', weight: 800, tracking: -0.01,
    fontSize: 75, wordY: 0, wordCell: 4.5,
    outLen: 0.15, vanishLen: 0.3, gapLen: 0.05, inLen: 0.75,
  };
  // The phone screen the look was designed on, in points. The intro is drawn on a box of this
  // shape, scaled to the window, so blocks, golfer and word keep the proportions of the app.
  const STAGE_W = 393, STAGE_H = 852;

  const canvas = document.getElementById('intro');
  const ctx = canvas.getContext('2d');
  let unit = 1; // device pixels per stage point

  const morphStart = S.preroll + S.duration + S.hold;
  const revealAt = morphStart + S.outLen + S.vanishLen + S.gapLen;
  const end = revealAt + S.inLen;            // the word is complete
  const lockIn = revealAt + 0.95 * S.inLen;  // the app's "Logo locks in" moment

  // ---------- Timing and looks (as in app.js) ----------

  function swingT(sec) {
    const u = Math.min(1, Math.max(0, sec / S.duration));
    const follow = 1.6, back = S.tempo, sum = back + 1 + follow;
    const a = back / sum, b = (back + 1) / sum;
    const top = Swing.TOP_T, imp = Swing.IMPACT_T;
    if (u < a) return top * (u / a);
    if (u < b) return top + (imp - top) * ((u - a) / (b - a));
    return imp + (1 - imp) * ((u - b) / (1 - b));
  }

  function detailAt(t) {
    const span = Math.max(0.001, S.resolveEnd - S.resolveStart);
    return Math.min(1, Math.max(0, (t - S.resolveStart) / span)) ** S.curve;
  }

  function cellBetween(coarse, fine, detail) {
    const steps = Math.max(1, Math.round(Math.log2(coarse / fine)));
    if (S.snap) detail = Math.floor(detail * steps + 1e-6) / steps;
    return coarse * (fine / coarse) ** detail;
  }

  function lookFor(detail) {
    return {
      cell: cellBetween(S.coarse, S.fine, detail) * unit, spread: S.spread, edgeSplit: S.edgeSplit, style: S.style,
      gap: S.gap, ringMix: S.ringMix, dotMix: S.dotMix, fill: S.fill, solid: S.solid,
      scatter: S.scatter * (1 - 0.6 * detail), jitter: S.jitter * (1 - detail), seed: S.seed, ink: S.ink,
    };
  }

  function golferScene(t, yaw) {
    return {
      t, yaw, pitch: S.pitch, zoom: S.zoom * S.size * 0.92, lefty: S.lefty, club: S.club,
      clubLength: S.clubLength, trail: S.trail, cx: 0.5 + S.posX, cy: 0.5 + S.posY,
    };
  }

  function golferLook(detail) {
    const look = lookFor(detail);
    look.cell *= S.size;
    return look;
  }

  function wordLook(detail) {
    const look = lookFor(detail);
    look.fill = S.fill * (0.5 + 0.5 * detail);
    look.cell = cellBetween(Math.max(S.coarse * S.size, S.wordCell * 2), S.wordCell, detail) * unit;
    return look;
  }

  const wordOpts = () => ({
    text: S.word, family: S.family, weight: S.weight, tracking: S.tracking,
    size: S.fontSize, cx: 0.5 + S.posX, cy: 0.5 + S.posY + S.wordY,
  });

  // ---------- Drawing ----------

  function draw(clock) {
    const rect = { x: 0, y: 0, w: canvas.width, h: canvas.height };
    ctx.clearRect(0, 0, rect.w, rect.h);
    if (clock <= morphStart) {
      const sec = clock - S.preroll;
      const t = swingT(sec);
      const detail = sec < 0 ? 0 : detailAt(t);
      const ease = 1 - (1 - Math.min(1, Math.max(0, sec / S.duration))) ** 3;
      Render.figure(ctx, rect, golferScene(t, S.yaw - S.orbit * (1 - ease)), golferLook(detail));
      return;
    }
    const sec = clock - morphStart;
    const look = wordLook(1);
    const path = new Path2D();
    const golferAt = d => Render.blocks(rect, golferLook(d), Render.golfer(golferScene(1, S.yaw)));
    const stepped = (v, coarse, fine) => {
      const n = Math.max(1, Math.round(Math.log2(coarse / fine)));
      return Math.min(n, Math.floor(v * (n + 1))) / n;
    };
    const vanishAt = S.outLen, gapAt = vanishAt + S.vanishLen, wordAt = gapAt + S.gapLen;
    if (sec < vanishAt) {
      // The golfer breaks up into big blocks, through the same size steps as the swing.
      for (const b of golferAt(detailAt(1) * stepped(1 - sec / S.outLen, S.coarse, S.fine))) Render.addBlock(path, b, look);
    } else if (sec < gapAt) {
      // The blocks drop out one at a time, at full size.
      const p = (sec - vanishAt) / S.vanishLen;
      golferAt(0).forEach((b, i) => { if (Render.hash(i, 9, 4, S.seed) > p) Render.addBlock(path, b, look); });
    } else if (sec >= wordAt) {
      // The word starts as blocks no taller than the word and each block halves on its own
      // schedule, rippling from the first letter to the last.
      const v = Math.min(1, (sec - wordAt) / S.inLen);
      const { box, levels, roots } = Render.wordTree(rect, wordLook(1), wordOpts());
      const when = n => 0.55 * (n.x + n.s / 2 - box.x) / box.w + 0.45 * Render.hash(Math.round(n.x), Math.round(n.y), 17, S.seed);
      const waiting = { ...look, solidEdges: true };
      const visit = n => {
        const splitAt = levels ? 0.2 + 0.75 * (n.d + when(n)) / levels : 1;
        if (n.kids && v >= splitAt) n.kids.forEach(visit);
        else if (n.cov >= S.fill * (0.6 + 0.4 * (levels ? n.d / levels : 1))) Render.addBlock(path, n, n.kids ? waiting : look);
      };
      for (const n of roots) if (0.2 * when(n) < v) visit(n);
    }
    ctx.fillStyle = S.ink;
    ctx.fill(path);
  }

  // ---------- Layout ----------

  // The stage fills the window's height (or its width, on a window narrower than a phone) and
  // stays centred, so the word sits a little above the middle of the screen as in the app.
  // On a wide screen the stage is a little taller than the window, so the word isn't tiny. It's
  // also lifted, so the word and the form under it sit together in the middle of the window.
  function layout() {
    const vw = window.innerWidth, vh = window.innerHeight;
    let h = vh * (vw > 700 ? 1.25 : 1), w = h * STAGE_W / STAGE_H;
    if (w > vw) { w = vw; h = w * STAGE_H / STAGE_W; }
    const lift = vh > 520 ? Math.min(0.12 * vh, 110) : 0;
    // Snap size and position to whole device pixels. A canvas at a fractional position, or
    // drawn at a size slightly off its backing store, gets resampled by the browser and every
    // block edge goes soft.
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = canvas.width / dpr + 'px';
    canvas.style.height = canvas.height / dpr + 'px';
    canvas.style.left = Math.round((vw - canvas.width / dpr) / 2 * dpr) / dpr + 'px';
    unit = canvas.width / STAGE_W;
    // Tell the page where the word's bottom edge is, in CSS pixels, so the form sits under it.
    const box = Render.wordBox({ x: 0, y: 0, w: canvas.width, h: canvas.height }, wordOpts());
    const top = Math.round(((vh - h) / 2 - lift) * dpr) / dpr;
    canvas.style.top = top + 'px';
    document.documentElement.style.setProperty('--word-bottom', `${top + (box.y + box.h) / dpr}px`);
    document.documentElement.style.setProperty('--word-width', `${box.w / dpr}px`);
  }

  // ---------- Playback ----------

  let startedAt = null, clock = 0, done = false, raf = 0;

  function finish() {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    clock = end;
    draw(clock);
    document.dispatchEvent(new Event('intro-done'));
  }

  let announced = false;
  function tick(now) {
    startedAt ??= now;
    clock = (now - startedAt) / 1000;
    if (clock >= end) return finish();
    draw(clock);
    // Bring the form in as the word locks in, not after it has sat there.
    if (!announced && clock >= lockIn) { announced = true; document.dispatchEvent(new Event('intro-locking')); }
    raf = requestAnimationFrame(tick);
  }

  layout();
  addEventListener('resize', () => { layout(); draw(done ? end : clock); });

  // Every visit opens on the swing. With Reduce Motion on, only the finished word shows.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish();
  } else {
    // A click, tap or key press skips to the end. Wait for the font so the word's first frame
    // is set in it.
    addEventListener('pointerdown', finish, { once: true });
    addEventListener('keydown', finish, { once: true });
    (document.fonts?.ready ?? Promise.resolve()).then(() => { layout(); raf = requestAnimationFrame(tick); });
  }
})();
