// Copied unchanged from SohilJ/Swung design/intro-animation/swing.js (the app's intro sandbox). Edit it there and copy it here.
// A right-handed golf swing as a small 3D stick figure.
// World units are metres: y is up, the golfer faces +z (the ball), the target is +x.
// Each key pose is a handful of angles; the body is rebuilt from them every frame,
// so any camera angle works and the in-betweens stay smooth.

const Swing = (() => {
  // phi: hands around the arm plane (0 = address, + = back, - = through), degrees.
  // hinge: extra club angle from the wrists. sh / hip: shoulder and pelvis turn
  // (+ = turned away from the target). fwd / side: spine bend toward the ball and away
  // from the target. shift: pelvis slide toward the target (m). knee: knee flex.
  // heel: trail heel lift (m). wrap: how far the hands and club have moved from the swing
  // plane into the held finish (hands above the head, club dropped behind the back).
  const KEYS = [
    { t: 0.00, name: 'Address',      phi:    0, hinge:   0, sh:    0, hip:   0, fwd: 34, side:   6, shift:  0.00,  knee: .14, heel: .00, wrap: 0 },
    { t: 0.16, name: 'Takeaway',     phi:   42, hinge:  14, sh:   38, hip:  14, fwd: 34, side:   8, shift: -0.02,  knee: .14, heel: .00, wrap: 0 },
    { t: 0.30, name: 'Halfway back', phi:   92, hinge:  72, sh:   72, hip:  32, fwd: 33, side:  10, shift: -0.035, knee: .14, heel: .00, wrap: 0 },
    { t: 0.44, name: 'Top',          phi:  128, hinge: 108, sh:   92, hip:  46, fwd: 32, side:  12, shift: -0.04,  knee: .15, heel: .00, wrap: 0 },
    { t: 0.52, name: 'Transition',   phi:  110, hinge: 116, sh:   72, hip:  16, fwd: 32, side:  14, shift:  0.03,  knee: .17, heel: .00, wrap: 0 },
    { t: 0.60, name: 'Delivery',     phi:   50, hinge:  96, sh:   30, hip: -22, fwd: 31, side:  16, shift:  0.07,  knee: .16, heel: .02, wrap: 0 },
    { t: 0.655,name: 'Impact',       phi:   -4, hinge:   0, sh:  -18, hip: -42, fwd: 30, side:  18, shift:  0.09,  knee: .12, heel: .04, wrap: 0 },
    { t: 0.71, name: 'Release',      phi:  -60, hinge: -22, sh:  -60, hip: -62, fwd: 26, side:  15, shift:  0.11,  knee: .09, heel: .07, wrap: 0 },
    { t: 0.78, name: 'Follow-through', phi: -122, hinge: -60, sh: -96, hip: -82, fwd: 14, side: 14, shift:  0.14,  knee: .06, heel: .10, wrap: .3 },
    { t: 0.88, name: 'Finish',       phi: -165, hinge: -76, sh: -102, hip: -94, fwd:  2, side:  26, shift:  0.19,  knee: .04, heel: .14, wrap: 1 },
    { t: 1.00, name: 'Finish',       phi: -165, hinge: -76, sh: -102, hip: -94, fwd:  2, side:  26, shift:  0.19,  knee: .04, heel: .14, wrap: 1 },
  ];
  const PARAMS = ['phi', 'hinge', 'sh', 'hip', 'fwd', 'side', 'shift', 'knee', 'heel', 'wrap'];
  const IMPACT_T = KEYS.find(k => k.name === 'Impact').t;
  const TOP_T = KEYS.find(k => k.name === 'Top').t;

  // Vector helpers.
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const norm = a => mul(a, 1 / (len(a) || 1));
  const lerp = (a, b, u) => add(a, mul(sub(b, a), u));
  const rad = d => d * Math.PI / 180;
  const rotX = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
  const rotY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
  const rotZ = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];

  // Cubic Hermite through the keys, with tangents from neighbouring keys (in real time),
  // so speed carries through impact instead of stopping at every key.
  function params(t) {
    t = Math.min(1, Math.max(0, t));
    let i = 0;
    while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
    const k0 = KEYS[i], k1 = KEYS[i + 1];
    const dt = k1.t - k0.t;
    const u = (t - k0.t) / dt;
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u;
    const h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
    const tangent = (j, p) => {
      if (j === 0 || j === KEYS.length - 1) return 0;
      const a = KEYS[j - 1], b = KEYS[j + 1];
      return (b[p] - a[p]) / (b.t - a.t);
    };
    const out = {};
    for (const p of PARAMS) {
      out[p] = h00 * k0[p] + h10 * dt * tangent(i, p) + h01 * k1[p] + h11 * dt * tangent(i + 1, p);
    }
    return out;
  }

  // Two-bone IK: elbow or knee between a and c, bending toward `pole`.
  function ik(a, c, l1, l2, pole) {
    const ac = sub(c, a);
    const d = Math.min(len(ac), l1 + l2 - 1e-4);
    const n = norm(ac);
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const perp = norm(sub(pole, mul(n, dot(pole, n))));
    return add(add(a, mul(n, x)), mul(perp, h));
  }

  const ARM_DOWN = norm([0, -0.97, 0.24]);   // hands' plane, steep
  const CLUB_DOWN = norm([0, -0.75, 0.66]);  // shaft plane, flatter
  const AWAY = [-1, 0, 0];
  const FINISH_SHAFT = norm([-0.45, -0.84, -0.34]);

  // Build the body for swing position t (0..1).
  function pose(t, opts = {}) {
    const p = params(t);
    const J = {};

    // Feet. The trail heel peels up until that foot stands on its toe at the finish.
    const lAnk = [0.21, 0.08, 0], rAnkBase = [-0.21, 0.08, 0];
    J.lAnk = lAnk;
    J.lToe = add(lAnk, [0.06, -0.06, 0.15]);
    J.rToe = add(rAnkBase, [-0.02, -0.06, 0.16]);
    const onToe = add(J.rToe, [0.01, 0.16, -0.04]);
    J.rAnk = lerp(rAnkBase, onToe, Math.min(1, Math.max(0, p.heel / 0.14)));

    // Pelvis.
    const P = [p.shift, 0.99 - p.knee * 0.5, -0.07];
    const hipDir = rotY([1, 0, 0], rad(-p.hip));
    J.lHip = add(P, mul(hipDir, 0.12));
    J.rHip = add(P, mul(hipDir, -0.12));

    // Torso frame: turn about the spine, then bend toward the ball and sideways.
    const frame = v => rotZ(rotX(rotY(v, rad(-p.sh)), rad(p.fwd)), rad(p.side));
    const up = frame([0, 1, 0]);
    const right = frame([1, 0, 0]);
    const base = add(P, [0, 0.04, 0]);
    const S = add(base, mul(up, 0.52));
    J.pelvis = P;
    J.chest = add(base, mul(up, 0.3));
    J.neck = S;
    J.lSh = add(S, mul(right, 0.17));
    J.rSh = add(S, mul(right, -0.17));
    const headUp = norm(add(mul(up, 0.45), [0, 0.55, 0]));
    J.head = add(add(S, mul(headUp, 0.2)), [0, 0, 0.03]);

    // Hands travel around a tilted plane anchored at the shoulders; the lead arm keeps them
    // within reach.
    const phi = rad(p.phi);
    let H = add(add(S, mul(ARM_DOWN, 0.58 * Math.cos(phi))), mul(AWAY, 0.5 * Math.sin(phi)));
    const reach = sub(H, J.lSh);
    if (len(reach) > 0.62) H = add(J.lSh, mul(norm(reach), 0.62));
    const psi = phi + rad(p.hinge);
    let shaft = norm(add(mul(CLUB_DOWN, Math.cos(psi)), mul(AWAY, Math.sin(psi))));
    // Into the finish the hands leave the plane: they settle above and ahead of the head
    // and the club drops behind the back, pointing down and away from the target.
    const wrap = Math.min(1, Math.max(0, p.wrap));
    if (wrap > 0) {
      H = lerp(H, add(J.head, [0.25, 0.23, 0.05]), wrap);
      shaft = norm(lerp(shaft, FINISH_SHAFT, wrap));
    }
    J.lHand = H;
    J.rHand = add(H, mul(shaft, 0.08));
    J.club = add(H, mul(shaft, opts.clubLength ?? 0.9)); // hands to clubhead, metres
    J.clubToe = add(J.club, mul(norm([1, 0, 0.15]), 0.06));

    const elbowPole = add([0, -1, -0.2], [1.2 * wrap, 0, 0]); // folded toward the target at the finish
    J.lElb = ik(J.lSh, J.lHand, 0.3, 0.3, add(elbowPole, mul(right, 0.4)));
    J.rElb = ik(J.rSh, J.rHand, 0.3, 0.3, add(elbowPole, mul(right, -0.4)));
    J.lKnee = ik(J.lHip, J.lAnk, 0.46, 0.45, [0.05, 0, 1]);
    J.rKnee = ik(J.rHip, J.rAnk, 0.46, 0.45, norm([0.15 + p.heel * 8, 0, 1]));


    if (opts.lefty) for (const k in J) J[k] = [-J[k][0], J[k][1], J[k][2]];
    return J;
  }

  // Body as drawable pieces. tone: how solid it should read (1 = densest).
  function parts(J, opts = {}) {
    const caps = [
      ['lHip', 'lKnee', 0.085, 0.82], ['lKnee', 'lAnk', 0.062, 0.78], ['lAnk', 'lToe', 0.045, 0.9],
      ['rHip', 'rKnee', 0.085, 0.82], ['rKnee', 'rAnk', 0.062, 0.78], ['rAnk', 'rToe', 0.045, 0.9],
      ['lHip', 'rHip', 0.1, 0.95], ['pelvis', 'chest', 0.13, 1], ['chest', 'neck', 0.12, 1],
      ['lSh', 'rSh', 0.075, 1], ['neck', 'head', 0.05, 0.9],
      ['lSh', 'lElb', 0.055, 0.7], ['lElb', 'lHand', 0.045, 0.66],
      ['rSh', 'rElb', 0.055, 0.7], ['rElb', 'rHand', 0.045, 0.66],
    ].map(([a, b, r, tone]) => ({ a: J[a], b: J[b], r, tone, kind: 'body' }));
    const blobs = [
      { c: J.head, r: 0.115, tone: 0.92, kind: 'body' },
      { c: lerp(J.lHand, J.rHand, 0.5), r: 0.05, tone: 0.75, kind: 'body' },
    ];
    const polys = [{ pts: [J.lSh, J.rSh, J.rHip, J.lHip], tone: 1, kind: 'body' }];
    if (opts.club !== false) {
      caps.push({ a: J.lHand, b: J.club, r: 0.017, tone: 0.5, kind: 'club' });
      caps.push({ a: J.club, b: J.clubToe, r: 0.03, tone: 0.6, kind: 'club' });
    }
    return { caps, blobs, polys };
  }

  function phaseName(t) {
    let name = KEYS[0].name;
    for (const k of KEYS) if (t >= k.t - 0.02) name = k.name;
    return name;
  }

  return { KEYS, IMPACT_T, TOP_T, pose, parts, phaseName };
})();
