// node test.js : geometrie, suprapunere măsurată independent, KMZ
const Plan = require('../plan.js'), Kmz = require('../kmz.js'), fs = require('fs'), A = require('assert');
const B = { h: 50, mode: 'through', speed: 4, interval: 2, obst: 15, front: 80, side: 70, cross: false, margin: true, follow: false, angle: null, pitch: -90, pitch2: -70, mp: 12, maxMin: 18 };
const hav = (a, b) => { const r = Math.PI / 180, s = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 2 * 6371008.8 * Math.asin(Math.sqrt(s)); };
const polys = { quad: [[44.50935, 26.07265], [44.50960, 26.07460], [44.50830, 26.07500], [44.50800, 26.07310]], L: [[45, 25], [45, 25.003], [45.0008, 25.003], [45.0008, 25.001], [45.002, 25.001], [45.002, 25]], tri: [[46, 24], [46.002, 24.0005], [46.0003, 24.003]], big: [[45, 25], [45, 25.008], [45.005, 25.008], [45.005, 25]], strip: [[45, 25], [45.0001, 25], [45.0001, 25.02], [45, 25.02]] };
const inside = (q, p) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < (q[j][0] - q[i][0]) * (p[1] - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };
(async () => {
  for (const [name, poly] of Object.entries(polys)) for (const mode of ['through', 'stop', 'interval']) for (const cross of [false, true]) {
    const home = poly[0], p = Plan.make(poly, { ...B, mode, cross, h: name === 'big' ? 90 : 50 }, home, null), h = name === 'big' ? 90 : 50;
    A.deepEqual(p.stop, [], name + mode + p.stop);
    const f = Plan.frame(poly), q = poly.map(f.to);
    for (const part of p.parts) {
      A(part.pts.length <= 200 && part.pts.length >= 2); A(part.time <= 18 * 60 + 1, name + mode + part.time);
      if (mode === 'through') for (let i = 1; i < part.pts.length; i++) if (!part.pts[i].start) { const d = hav(part.pts[i - 1], part.pts[i]); A(Math.abs(d - p.step) / p.step < 0.006, 'pas ' + d + ' ' + p.step); A(d / p.speed >= 2.4, 'ritm'); }
    }
    // câte fotografii văd fiecare punct de pe teren
    if (mode !== 'interval') {
      const shots = []; let hd = 0; for (const part of p.parts) part.pts.forEach((x, i) => { const a = f.to([x.lat, x.lon]), nx = part.pts[i + 1], o = nx && !nx.start ? nx : part.pts[i - 1]; const b = f.to([o.lat, o.lon]); hd = Math.atan2(b[1] - a[1], b[0] - a[0]); shots.push([a, Math.cos(hd), Math.sin(hd)]); });
      let min = 1e9, sum = 0, n = 0; const xs = q.map(v => v[0]), ys = q.map(v => v[1]);
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 7) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 7) { if (!inside(q, [x, y])) continue; let c = 0; for (const [a, co, si] of shots) { const u = (x - a[0]) * co + (y - a[1]) * si, v = -(x - a[0]) * si + (y - a[1]) * co; if (Math.abs(u) <= p.along / 2 && Math.abs(v) <= p.across / 2) c++; } min = Math.min(min, c); sum += c; n++; }
      console.log(name, mode, cross ? 'x2' : 'x1', `${(p.area / 1e4).toFixed(2)} ha`, p.photos + ' poze', p.parts.length + ' părți', p.parts.map(z => Math.round(z.time / 60)).join('+') + ' min', 'acoperire min', min, 'medie', (sum / n).toFixed(1));
      A(min >= (cross ? 12 : 6), 'acoperire ' + min);
    } else console.log(name, mode, p.speed + ' m/s', p.photos + ' poze', p.parts.length + ' părți');
  }
  // teren înclinat 20%
  const q = polys.quad, dem = (la, lo) => 100 + (la - 44.508) * 111100 * 0.2, s = Plan.make(q, { ...B, follow: true }, q[3], dem);
  A.deepEqual(s.stop, []); A(s.agl[0] > 49.8 && s.agl[1] < 50.2, 'AGL ' + s.agl); console.log('pantă: AGL', s.agl, 'față de decolare', s.low, s.top);
  const s2 = Plan.make(q, { ...B }, q[3], dem); console.log('fără urmărire: AGL', s2.agl, s2.warn);
  A(Plan.make(q, { ...B, h: 50 }, q[3], (la) => (la - 44.508) * 111100 * 0.4).stop.length, 'coliziune cu dealul');
  A(Plan.make(q, { ...B, h: 100 }, q[1], dem && ((la) => (la - 44.508) * 111100 * 0.3)).stop.length, 'peste 120 m');
  A(Plan.make(q, { ...B, obst: 45 }, q[0], null).stop.length); A(Plan.make(q, { ...B, follow: true }, null, dem).stop.length);
  A(Plan.make(q, { ...B, mode: 'interval', mp: 48, interval: 2 }, q[0], null).stop.length); A(Plan.make([q[0], q[2], q[1], q[3]], B, q[0], null).stop.length);
  for (const mode of ['through', 'stop', 'interval']) { const p = Plan.make(q, { ...B, mode, cross: true }, q[0], null); const b = await Kmz.zip(Kmz.xml({ name: 'Teren <"ș&', pts: p.parts[0].pts, speed: p.speed, mode, now: 1767000000000 })); fs.writeFileSync(`/tmp/out/${mode}.kmz`, Buffer.from(await b.arrayBuffer())); }
  { const k = Kmz.xml({ name: 'x', pts: s.parts[0].pts, speed: 2, mode: 'stop', now: 1 }), C = require('../citeste.js'), u = await C.unzip(await (await Kmz.zip(k)).arrayBuffer()); A.deepEqual(u, k); await A.rejects(C.unzip(new ArrayBuffer(40)));
    const c = C.cone(90, 0, 10)[4], d = C.cone(139, -90, 10); A(Math.abs(c[0] - 10) < 1e-9 && Math.abs(c[1]) < 1e-9 && Math.abs(d[4][2] + 10) < 1e-9); }
  { const D = require('../drona.js'); for (const mp of [12, 48]) for (const h of [10, 57.4, 120]) { A(Math.abs(D.h(D.gsd(h, mp), mp) - h) < 1e-9); } A(Math.abs(D.gsd(100, 12) / D.gsd(100, 48) - 2) < 1e-9); A(Math.abs(Plan.make(q, { ...B, obst: 5 }, q[0], null).gsd - D.gsd(50, 12)) < 1e-9); }
  { const D = require('../drona.js'), big = polys.big, o = { ...B, h: 90, maxMin: 27 };
    A(D.factor(6) === 1 && Math.abs(D.factor(11.3) * 34 - 26.5) < 1e-9);
    for (const mode of ['through', 'stop', 'interval']) for (const speed of [3, 9]) { const p = Plan.make(big, { ...o, mode, speed }, big[0], null);
      for (const x of p.parts) A(Math.abs(Object.values(x.e).reduce((s, y) => s + y, 0) - x.time) < 1e-6); A.equal(p.speed, speed);
      const ok = Plan.make(big, { ...o, mode, speed: p.vOk }, big[0], null); A(ok.front >= o.front - .01, 'vOk'); if (p.vOk < 12) A(Plan.make(big, { ...o, mode, speed: p.vOk + .2 }, big[0], null).front < o.front);
      console.log(mode, speed, 'm/s:', p.parts.length, 'zboruri, suprapunere', Math.round(p.front), 'vOk', p.vOk, 'pct', p.single.pts, p.single.zone.map(z => z && z.v + '/' + Math.round(z.front)).join(' ')); 
      p.single.zone.forEach((z, k) => { if (z && p.single.ok) { const u = Plan.make(big, { ...o, mode, speed: z.v, maxMin: D.zone[k] }, big[0], null); A(u.parts.length === 1, 'un zbor'); } }); }
  }
  // la interval, curba desenată de DJI Fly trebuie să rămână dreaptă deasupra terenului; fără punctele ajutătoare nu rămâne
  for (const [name, poly] of Object.entries(polys)) for (const margin of [true, false]) {
    const p = Plan.make(poly, { ...B, mode: 'interval', margin, h: name === 'big' ? 90 : 50 }, poly[0], null), f = Plan.frame(poly), xy = a => f.to([a[0], a[1]]); let worst = 0, old = 0, out = 0;
    const off = (a, b, c) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / L; };
    for (const part of p.parts) {
      const P = part.pts.map(x => [x.lat, x.lon, x.h]); A(P.length <= 200);
      for (let i = 1; i < P.length; i++) { const a = xy(P[i - 1]), b = xy(P[i]); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1) throw Error('puncte prea apropiate'); }
      const C = Plan.curve(P).map(xy); let k = 0;
      for (let i = 1; i < P.length; i++) { const a = xy(P[i - 1]), b = xy(P[i]); while (Math.hypot(C[k][0] - b[0], C[k][1] - b[1]) > 1e-6) { const d = off(a, b, C[k]); if (!part.pts[i].start) { if (!part.pts[i - 1].stop && !part.pts[i].stop) worst = Math.max(worst, d); else out = Math.max(out, d); } k++; } }
      const Q = P.filter((_, i) => part.pts[i].stop), E = Plan.curve(Q).map(xy); k = 0; for (let i = 1; i < Q.length; i++) { const a = xy(Q[i - 1]), b = xy(Q[i]); while (Math.hypot(E[k][0] - b[0], E[k][1] - b[1]) > 1e-6) { old = Math.max(old, off(a, b, E[k])); k++; } }
    }
    console.log('viraje', name, margin ? 'cu margine' : 'fără', 'abatere pe linie', worst.toFixed(3), 'm; la capete', out.toFixed(2), 'm; numai cu capete', old.toFixed(1), 'm'); A(worst < .05); A(out < 2);
  }
  { const p = Plan.make(q, { ...B, mode: 'interval' }, q[0], null), x = Kmz.xml({ name: 'i', pts: p.parts[0].pts, speed: 4, mode: 'interval', now: 1 })['wpmz/waylines.wpml']; A(!/Discontinuity|takePhoto|useStraightLine>1/.test(x)); A.equal((x.match(/<wpml:hoverTime>1</g) || []).length, p.parts[0].pts.filter(y => y.stop).length - 1); }
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
