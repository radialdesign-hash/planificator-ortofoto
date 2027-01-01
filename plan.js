/* Geometria misiunilor. Fără DOM și fără rețea, ca să poată fi testată separat.
   Un plan este o listă de părți; fiecare parte are puncte {lat,lon,h,pitch,photo}.
   Alte tipuri de misiune (obiect de arhitectură, light painting) pot produce
   aceleași părți și folosesc apoi neschimbat kmz.js. */
const Plan = (() => {
  const DR = typeof module !== 'undefined' ? require('./drona.js') : Drona;
  const CAM = { across: DR.lat, along: DR.lung, px: DR.px, interval: DR.interval };
  const MAX_POINTS = DR.puncte, MAX_H = DR.inaltime[1], VMIN = 0.5, VMAX = DR.viteza[1], ACC = 2, HOVER = 1, CLIMB = 3, SINK = 2, LEAD = 8;
  const rad = Math.PI / 180;

  function frame(poly) {
    const la0 = poly.reduce((s, p) => s + p[0], 0) / poly.length, lo0 = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    const s = Math.sin(la0 * rad), w = Math.sqrt(1 - 0.00669437999 * s * s);
    const kx = 6378137 / w * Math.cos(la0 * rad) * rad, ky = 6378137 * (1 - 0.00669437999) / (w * w * w) * rad;
    return { to: p => [(p[1] - lo0) * kx, (p[0] - la0) * ky], from: q => [la0 + q[1] / ky, lo0 + q[0] / kx] };
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function area(q) { let s = 0; q.forEach((p, i) => { const n = q[(i + 1) % q.length]; s += p[0] * n[1] - n[0] * p[1]; }); return Math.abs(s) / 2; }
  function crosses(q) {
    const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), n = q.length;
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a = q[i], b = q[(i + 1) % n], c = q[j], d = q[(j + 1) % n];
      if (o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b)) return true;
    }
    return false;
  }
  // unghi: direcția de zbor în grade față de nord. În (u,v), u este de-a lungul liniei.
  const rot = (q, deg) => { const s = Math.sin(deg * rad), c = Math.cos(deg * rad); return q.map(p => [p[0] * s + p[1] * c, p[0] * c - p[1] * s]); };
  const unrot = (p, deg) => { const s = Math.sin(deg * rad), c = Math.cos(deg * rad); return [p[0] * s + p[1] * c, p[0] * c - p[1] * s]; };
  function bestAngle(q) {
    let best = 0, w = Infinity;
    q.forEach((p, i) => {
      const n = q[(i + 1) % q.length]; if (dist(p, n) < 0.5) return;
      const a = (Math.atan2(n[0] - p[0], n[1] - p[1]) / rad + 360) % 180, v = rot(q, a).map(x => x[1]);
      const k = Math.max(...v) - Math.min(...v); if (k < w - 0.01) { w = k; best = a; }
    });
    return best;
  }
  // Întinderea pe u a terenului aflat la cel mult m metri de linia v.
  function extent(r, v, m) {
    let lo = Infinity, hi = -Infinity; const add = u => { lo = Math.min(lo, u); hi = Math.max(hi, u); };
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      if (Math.abs(a[1] - v) <= m) add(a[0]);
      for (const w of [v - m, v + m]) if ((a[1] - w) * (b[1] - w) < 0) add(a[0] + (b[0] - a[0]) * (w - a[1]) / (b[1] - a[1]));
    });
    return lo <= hi ? [lo, hi] : null;
  }
  function lines(q, angle, step, gap, margin) {
    const r = rot(q, angle), v = r.map(p => p[1]), lo = Math.min(...v), hi = Math.max(...v), W = hi - lo;
    const n = Math.max(1, Math.ceil(W / gap - 1e-6)) + (margin ? 1 : 0), v0 = (lo + hi) / 2 - (n - 1) * gap / 2, out = [];
    for (let k = 0; k < n; k++) {
      const y = v0 + k * gap, e = extent(r, y, gap / 2 + margin * gap / 2) || extent(r, y, gap * 1.5); if (!e) continue;
      const len = e[1] - e[0] + 2 * margin * step, c = (e[0] + e[1]) / 2;
      const m = Math.max(1, Math.ceil(len / step - 1e-6));
      out.push({ ends: [[c - m * step / 2, y], [c + m * step / 2, y]], m, angle });
    }
    return out;
  }

  /* Curba pe care DJI Fly o desenează între puncte, oricare ar fi modul de viraj din fișier: Hermite cubic, cu tangenta în fiecare punct pe
     bisectoarea direcțiilor vecine și mărimea egală cu lungimea segmentului. Potrivită pe o captură din DJI Fly pentru iPad (2027-01-01):
     abatere mediană de circa 3 px, cât jumătate din grosimea liniei. Traseul zburat poate diferi. P: [[lat, lon, z]]. */
  function curve(P, n = 14) {
    if (P.length < 3) return P.slice();
    const c = Math.cos(P[0][0] * rad), m = P.map(p => [p[1] * 111320 * c, p[0] * 111195, p[2] || 0]), back = q => [q[1] / 111195, q[0] / (111320 * c), q[2]];
    const len = v => Math.hypot(...v), unit = v => { const l = len(v) || 1; return v.map(x => x / l); }, D = m.slice(1).map((q, i) => q.map((x, k) => x - m[i][k])), U = D.map(unit);
    const T = m.map((_, i) => !i ? U[0] : i === m.length - 1 ? U[i - 1] : (s => len(s) < 1e-6 ? U[i] : unit(s))(U[i - 1].map((x, k) => x + U[i][k]))), out = [P[0]];
    const same = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > .99999;
    for (let i = 0; i < D.length; i++) {
      const l = len(D[i]); if (l > .1 && !(same(T[i], U[i]) && same(T[i + 1], U[i]))) for (let j = 1; j < n; j++) { const t = j / n, a = t * t * t, b = t * t; out.push(back(m[i].map((x, k) => (2 * a - 3 * b + 1) * x + (a - 2 * b + t) * l * T[i][k] + (3 * b - 2 * a) * m[i + 1][k] + (a - b) * l * T[i + 1][k]))); }
      out.push(P[i + 1]);
    }
    return out;
  }

  /** dem(lat,lon) întoarce cota terenului sau null. takeoff: [lat,lon] sau null. */
  function make(poly, o, takeoff, dem) {
    const warn = [], stop = [], f = frame(poly), q = poly.map(f.to), h = +o.h;
    if (crosses(q)) return { stop: ['Conturul se intersectează cu el însuși. Mută punctele.'], warn, parts: [] };
    const A = area(q); if (A < 20) return { stop: ['Conturul este prea mic.'], warn, parts: [] };
    const across = CAM.across * h, along = CAM.along * h, gsd = across / CAM.px[o.mp] * 100;
    const step = along * (1 - o.front / 100), gap = across * (1 - o.side / 100);
    if (A / (step * gap) > 20000) return { stop: ['Terenul este prea mare pentru această înălțime și suprapunere.'], warn, parts: [] };
    const minT = CAM.interval[o.mp], T = o.mode === 'interval' ? +o.interval : minT + 0.5;
    if (o.mode === 'interval' && T < minT) stop.push(`La ${o.mp} MP intervalul minim din DJI Fly este de ${minT} s.`);
    // Viteza este cea aleasă (Global Speed), niciodată schimbată aici. vOk: cea mai mare la care camera ține suprapunerea cerută.
    const v = Math.min(VMAX, Math.max(VMIN, +o.speed)), vOk = o.mode === 'stop' ? VMAX : Math.min(VMAX, Math.floor(step / T * 10 + 1e-6) / 10);
    const space = w => o.mode === 'stop' ? step : o.mode === 'interval' ? w * T : Math.max(step, w * T), shot = o.mode === 'interval' ? space(v) : step;
    const front = w => Math.max(0, 1 - space(w) / along) * 100;
    const angle = o.angle == null ? bestAngle(q) : +o.angle;
    const to = takeoff && f.to(takeoff), home = to || q[0];
    const z = (p) => { if (!dem) return null; const g = f.from(p); return dem(g[0], g[1]); }, z0 = to ? z(to) : null;
    const follow = o.follow && z0 != null;
    if (o.follow && !to) stop.push('Pentru urmărirea terenului pune întâi punctul de decolare.');
    else if (o.follow && z0 == null) stop.push('Cotele terenului nu sunt încărcate. Ai nevoie de internet sau oprește urmărirea terenului.');

    const passes = [[angle, o.pitch]]; if (o.cross) passes.push([(angle + 90) % 180, o.pitch2]);
    let route = [], at = home;
    for (const [a, pitch] of passes) {
      let L = lines(q, a, step, gap, o.margin).map(l => ({ ...l, pitch, ends: l.ends.map(p => unrot(p, a)) }));
      const opts = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([rev, flip]) => { const l = rev ? L[L.length - 1] : L[0]; return { rev, flip, d: dist(at, l.ends[flip]) }; }).sort((x, y) => x.d - y.d)[0];
      if (opts.rev) L.reverse();
      L.forEach((l, i) => { if ((i + opts.flip) % 2) l.ends.reverse(); });
      route.push(...L); at = route[route.length - 1].ends[1];
    }
    /* Punctele fiecărei linii. La interval, linia are la fiecare capăt încă un punct, la LEAD metri, pe aceeași dreaptă: astfel DJI Fly o
       ține dreaptă între punctele interioare și curbează doar virajul, în afara terenului. Drona stă 1 s la capete, deci intră încet în viraj. */
    if (o.mode === 'interval') { const e = Math.max(0, LEAD - (o.margin ? step : 0)); for (const l of route) { const [a, b] = l.ends, d = dist(a, b), u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; l.ends = [[a[0] - u[0] * e, a[1] - u[1] * e], [b[0] + u[0] * e, b[1] + u[1] * e]]; } }
    let loAgl = Infinity, hiAgl = -Infinity, zmin = Infinity, zmax = -Infinity;
    for (const l of route) {
      const [a, b] = l.ends, iv = o.mode === 'interval', S = dist(a, b), D = Math.min(LEAD, S / 3) / S, n = follow ? Math.max(1, Math.ceil(S / 40)) : 1; l.pts = [];
      const at = iv ? [0, ...Array.from({ length: n + 1 }, (_, i) => D + (1 - 2 * D) * i / n), 1] : Array.from({ length: l.m + 1 }, (_, i) => i / l.m), k = at.length - 1;
      for (let i = 0; i <= k; i++) {
        const p = [a[0] + (b[0] - a[0]) * at[i], a[1] + (b[1] - a[1]) * at[i]], g = f.from(p), c = z(p);
        const hh = follow && c != null ? Math.round((h + c - z0) * 10) / 10 : h;
        if (follow && c == null) l.bad = 1;
        if (c != null && z0 != null) { const e = hh + z0 - c; loAgl = Math.min(loAgl, e); hiAgl = Math.max(hiAgl, e); zmin = Math.min(zmin, c - z0); zmax = Math.max(zmax, c - z0); }
        l.pts.push({ xy: p, lat: g[0], lon: g[1], h: hh, pitch: l.pitch, photo: !iv, start: i === 0, ...(iv && (!i || i === k) ? { stop: true } : {}) });
      }
      l.len = dist(a, b); l.photos = o.mode === 'interval' ? Math.floor(l.len / shot + 1e-6) + 1 : l.pts.length;
    }
    if (route.some(l => l.bad)) stop.push('Lipsesc cote pentru o parte din teren.');
    // O linie mai lungă decât o misiune se taie, cu un punct comun.
    route = route.flatMap(l => { if (l.pts.length <= MAX_POINTS) return [l]; const r = []; for (let i = 0; i < l.pts.length - 1; i += MAX_POINTS - 1) { const pts = l.pts.slice(i, i + MAX_POINTS).map(p => ({ ...p })); pts[0].start = true; r.push({ ...l, pts, len: dist(pts[0].xy, pts[pts.length - 1].xy), photos: pts.length }); } return r; });
    const cost = (L, w = v) => {   // secunde, de la decolare la aterizare, pe etape
      const leg = d => d / w + (o.mode === 'through' ? 0 : w / ACC), a = L[0].pts[0], z = L[L.length - 1].pts.at(-1);
      const e = { urcare: 15 + Math.max(a.h, 5) / CLIMB, drum: dist(home, a.xy) / Math.min(w, 5), linii: 0, viraje: 0, opriri: 0, retur: dist(z.xy, home) / 5, aterizare: 15 + Math.max(z.h, 5) / SINK }; let d = 0;
      L.forEach((l, i) => {
        d += l.len; if (o.mode === 'stop') { e.linii += l.len / w; e.opriri += (l.pts.length - 1) * w / ACC + l.pts.length * (HOVER + 1); } else e.linii += leg(l.len);
        if (i) { const g = dist(L[i - 1].pts.at(-1).xy, l.pts[0].xy); d += g; e.viraje += leg(g) + 3; }
      });
      return { t: Object.values(e).reduce((s, x) => s + x, 0), d, e };
    };
    // Un singur zbor: viteza cea mai mică la care tot traseul încape în Z minute, pentru fiecare zonă.
    const whole = route, nPts = whole.reduce((s, l) => s + l.pts.length, 0), one = nPts <= MAX_POINTS;
    const fits = (w, Z) => cost(whole, w).t <= Z * 60 * DR.factor(w), need = Z => { for (let w = 5; w <= VMAX * 10; w++) if (fits(w / 10, Z)) return w / 10; return null; };
    const at1 = w => ({ v: w, t: cost(whole, w).t, front: front(w), shutter: o.mode === 'stop' ? 0 : w / (gsd / 100) });
    const single = { pts: nPts, ok: one, now: at1(v), zone: DR.zone.map(Z => { if (fits(v, Z)) return { ...at1(v), now: true }; const w = need(Z); return w == null ? null : at1(w); }) };
    const cap = o.maxMin * 60 * DR.factor(v);
    // O linie care singură depășește limita pe baterie se împarte în două, cu un punct comun.
    for (let i = 0; i < route.length; i++) while (cost([route[i]]).t > cap && route[i].len > 100) {
      const l = route[i]; let k = l.pts.length >> 1;
      if (o.mode === 'interval') { k = l.pts.length >> 1; const a = l.pts[k - 1], b = l.pts[k], m = [(a.xy[0] + b.xy[0]) / 2, (a.xy[1] + b.xy[1]) / 2], g = f.from(m); l.pts.splice(k, 0, { ...a, xy: m, lat: g[0], lon: g[1], h: (a.h + b.h) / 2, start: false, stop: true }); }
      const cut = pts => { const d = dist(pts[0].xy, pts.at(-1).xy); return { ...l, pts, len: d, photos: o.mode === 'interval' ? Math.floor(d / shot + 1e-6) + 1 : pts.length }; };
      route.splice(i, 1, cut(l.pts.slice(0, k + 1)), cut(l.pts.slice(k).map((p, j) => j ? p : { ...p, start: true })));
    }
    const split = lim => { const P = []; let cur = []; for (const l of route) { const n = [...cur, l]; if (cur.length && (n.reduce((s, x) => s + x.pts.length, 0) > MAX_POINTS || cost(n).t > lim)) { P.push(cur); cur = [l]; } else cur = n; } P.push(cur); return P; };
    let P = split(cap);
    if (P.length > 1) { let a = 0, b = cap; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; split(m).length <= P.length ? b = m : a = m; } P = split(b); }
    const parts = P.map(L => { const c = cost(L); return { pts: L.flatMap(l => l.pts), photos: L.reduce((s, l) => s + l.photos, 0), lines: L.length, dist: c.d, time: c.t, e: c.e, over: c.t > cap + 1 }; });
    if (parts.some(p => p.over)) warn.push('O singură linie durează mai mult decât limita pe baterie. Zboară mai sus sau schimbă direcția.');

    const top = Math.max(...route.flatMap(l => l.pts.map(p => p.h))), low = Math.min(...route.flatMap(l => l.pts.map(p => p.h)));
    if (h > MAX_H || hiAgl > MAX_H + 0.5) stop.push(`Înălțimea deasupra terenului trece de ${MAX_H} m (maximum ${Math.round(Math.max(h, isFinite(hiAgl) ? hiAgl : 0))} m).`);
    if (isFinite(loAgl) && loAgl < 10) stop.push(`Drona ar ajunge la ${Math.round(loAgl)} m de teren. Ridică zborul sau pornește urmărirea terenului.`);
    if (low < 5) stop.push(`Un punct are ${low} m față de decolare. Decolează dintr-un loc mai jos.`);
    if (o.obst > 0 && low - o.obst < 10) stop.push(`Cel mai jos punct al traseului este la ${Math.round(low)} m, iar obstacolul la ${o.obst} m. Lasă cel puțin 10 m între ele.`);
    if (!(o.obst > 0)) warn.push('Nu ai completat cel mai înalt obstacol. Programul nu vede copaci, stâlpi, cabluri sau clădiri.');
    { const m = Math.max(...parts.map(p => p.time)) / 60 / DR.factor(v); if (m > DR.zone[1]) warn.unshift(`Zonă roșie: zborul durează ${Math.round(Math.max(...parts.map(p => p.time)) / 60)} min, aproape de maximul bateriei. La vânt sau cu baterie uzată drona poate întrerupe misiunea ori ateriza forțat.`); }
    if (!to) warn.push('Pune punctul de decolare: toate înălțimile se măsoară de acolo.');
    if (!follow && isFinite(loAgl)) {
      const fo = a => Math.round((1 - step / (CAM.along * a)) * 100), so = a => Math.round((1 - gap / (CAM.across * a)) * 100);
      if (loAgl < h * 0.9) warn.push(`Pe partea cea mai înaltă a terenului suprapunerea scade la ${fo(loAgl)}% frontal și ${so(loAgl)}% lateral.`);
    }
    const far = Math.max(...route.flatMap(l => l.ends.map(p => dist(home, p))));
    if (far > 400) warn.push(`Cel mai îndepărtat punct este la ${Math.round(far)} m. Drona trebuie să rămână la vedere.`);
    if (o.front < 70 || o.side < 60) warn.push('Suprapunere mică pentru reconstrucție. Recomandat: cel puțin 75% frontal și 65% lateral.');
    const photos = parts.reduce((s, p) => s + p.photos, 0);
    return { stop, warn, parts, single, vOk, front: front(v), angle, area: A, gsd, step, gap, across, along, speed: v, T, photos, lines: route.length, far, follow,
      time: parts.reduce((s, p) => s + p.time, 0), dist: parts.reduce((s, p) => s + p.dist, 0), top, low,
      relief: isFinite(zmin) ? [zmin, zmax] : null, agl: isFinite(loAgl) ? [loAgl, hiAgl] : null,
      shutter: o.mode === 'stop' ? 0 : v / (gsd / 100) };
  }
  /** Pătrat de probă, aliniat la nord, în jurul decolării. */
  function square(c, side) { const f = frame([c]), s = side / 2; return [[-s, -s], [s, -s], [s, s], [-s, s]].map(f.from); }
  return { make, curve, square, frame, area, CAM, MAX_POINTS };
})();
if (typeof module !== 'undefined') module.exports = Plan;
