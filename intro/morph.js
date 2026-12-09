// Copied unchanged from SohilJ/Swung design/intro-animation/morph.js (the app's intro sandbox). Edit it there and copy it here.
// Morphs from the golfer's blocks into the word's blocks. m runs 0..1 over the morph.
// Each function adds blocks to a Path2D; the caller fills it with the ink.

const Morph = (() => {
  const clamp = u => Math.min(1, Math.max(0, u));
  const ease = u => u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
  const cx = b => b.x + b.s / 2, cy = b => b.y + b.s / 2;
  const leftToRight = (a, b) => cx(a) - cx(b) || cy(a) - cy(b);

  // Every block flies to a spot in the word. Both lists are ordered left to right, so the
  // figure unrolls across the word. When the counts differ, spare blocks split off or merge in.
  // stagger: 0 = all move together, 1 = a wave from the first letter to the last.
  function fly(path, from, to, m, look, stagger) {
    const A = [...from].sort(leftToRight), B = [...to].sort(leftToRight);
    const N = A.length, M = B.length;
    if (!N || !M) {
      const g = N ? 1 - ease(m) : ease(m);
      for (const b of N ? A : B) Render.addBlock(path, b, look, g);
      return;
    }
    const minX = cx(B[0]), span = Math.max(1, cx(B[M - 1]) - minX);
    const L = Math.max(N, M);
    let prevI = -1, prevJ = -1;
    for (let k = 0; k < L; k++) {
      const i = Math.floor(k * N / L), j = Math.floor(k * M / L);
      const a = A[i], b = B[j];
      const firstA = i !== prevI, firstB = j !== prevJ;
      prevI = i; prevJ = j;
      const h = Render.hash(k, 3, 1, look.seed);
      const delay = stagger * (0.65 * (cx(b) - minX) / span + 0.35 * h);
      const u = ease(clamp((m - delay) / Math.max(0.05, 1 - stagger)));
      // Each block bows off the straight line a little, so the move reads as a swirl.
      const dx = cx(b) - cx(a), dy = cy(b) - cy(a), dl = Math.hypot(dx, dy) || 1;
      const bow = Math.sin(Math.PI * u) * (h - 0.5) * 0.35 * dl;
      let s = a.s + (b.s - a.s) * u;
      if (!firstA) s *= u;     // extra blocks split off a shared golfer block
      if (!firstB) s *= 1 - u; // spare golfer blocks merge into a shared letter block
      const src = u < 0.5 ? a : b;
      Render.addBlock(path, {
        ...src, s,
        x: cx(a) + dx * u - dy / dl * bow - s / 2,
        y: cy(a) + dy * u + dx / dl * bow - s / 2,
      }, look);
    }
  }

  // Golfer blocks wink out at random while the letters' blocks wink in.
  function dissolve(path, from, to, m, look) {
    from.forEach((b, i) => {
      const t0 = 0.55 * Render.hash(i, 5, 2, look.seed);
      Render.addBlock(path, b, look, 1 - ease(clamp((m - t0) / 0.2)));
    });
    to.forEach((b, i) => {
      const t0 = 0.25 + 0.55 * Render.hash(i, 6, 2, look.seed);
      Render.addBlock(path, b, look, ease(clamp((m - t0) / 0.2)));
    });
  }

  // The intro in reverse, then forward again, as one continuous move: blocks grow from the
  // golfer's final size up to `cells.peak`, then shrink to the word's size, while the shapes
  // underneath cross-fade. blocksAt(mix, cell, blockiness) builds that frame's blocks.
  function repixelate(path, m, look, cells, blocksAt) {
    // One smooth swell, 0 at the ends and 1 in the middle, with no pause at the top.
    const blockiness = Math.sin(Math.PI * m) ** 2;
    const base = m < 0.5 ? cells.from : cells.to;
    const cell = base * (cells.peak / base) ** blockiness;
    const u = clamp((m - 0.2) / 0.6);
    const mix = u * u * (3 - 2 * u);
    for (const b of blocksAt(mix, cell, blockiness)) Render.addBlock(path, b, look);
  }

  return { fly, dissolve, repixelate };
})();
