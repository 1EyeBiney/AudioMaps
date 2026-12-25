// Run with: node test_geo.js
require('./map_data.js'); require('./map_geo.js');
const assert = require('assert'), G = AMAP.geo;
const t0 = Date.now(), us = G.country(AMAP.maps[0]), shapes = us.shapes;
console.log('built in', Date.now() - t0, 'ms');
const by = n => shapes.find(s => s.name === n), idx = n => shapes.indexOf(by(n));
const near = (a, b, t) => assert(Math.abs(a - b) <= t, `${a} is not within ${t} of ${b}`);
const co = by('Colorado');
assert.equal(shapes.length, 51);
assert.deepEqual(['Colorado', 'Wyoming', 'Utah', 'New Mexico'].map(n => by(n).corners.length), [4, 4, 6, 8]);
near(co.width, 376, 8); near(co.height, 276, 4);
assert.equal(G.compass(G.heading(co, 0, 1, 25)), 'east');
// Cities land in the right state.
for (const [n, lon, lat] of [['Texas', -97.74, 30.27], ['Michigan', -84.55, 42.73], ['Michigan', -87.4, 46.5],
    ['Alaska', -149.9, 61.2], ['Hawaii', -155.5, 19.6], ['District of Columbia', -77.02, 38.91], ['Rhode Island', -71.5, 41.7]])
    assert.equal(G.regionAt(shapes, [lon, lat]), idx(n), n);
assert.equal(G.regionAt(shapes, [-87, 43.5]), -1);          // Lake Michigan
// Walking a border meets the right neighbours.
const around = n => { const sh = by(n), set = new Set();
    for (let s = 0; s < sh.length; s += sh.size / 60) { const i = G.across(shapes, sh, s, 1); set.add(i < 0 ? '-' : shapes[i].name); }
    return [...set].sort(); };
console.log('Colorado:', around('Colorado').join(', '));
console.log('Tennessee:', around('Tennessee').join(', '));
for (const n of ['Wyoming', 'Nebraska', 'Kansas', 'Oklahoma', 'New Mexico', 'Utah']) assert(around('Colorado').includes(n), n);
assert(!around('Colorado').includes('-'));
for (const n of ['Kentucky', 'Virginia', 'North Carolina', 'Georgia', 'Alabama', 'Mississippi', 'Arkansas', 'Missouri'])
    assert(around('Tennessee').includes(n), n);
for (const base of shapes) for (let k = 0; k < base.pieces; k++) {
    const sh = G.build(base.region, k);
    assert(sh.inside(sh.mid), sh.name + ' middle');
    assert(sh.corners.length >= 2, sh.name + ' corners');
    for (const dir of [1, -1]) {                            // a full lap visits every corner and closes
        let s = 0, gone = 0, hit = 0; const step = sh.size / 10;
        while (gone < sh.length - 1e-3) {
            gone += Math.min(step, G.toCorner(sh, s, dir));
            s = G.advance(sh, s, dir, step);
            if (G.isCorner(sh, s)) hit++;
        }
        near(hit, sh.corners.length, 1);                    // start may count once when it is a corner
    }
}
console.log(shapes.map(s => `${s.name} ${s.corners.length}/${s.pieces}`).join(', '));
// The whole-country view.
const label = i => i === -1 ? 'Water' : i < 0 ? AMAP.maps[0].abroad[-2 - i].name : shapes[i].name;
const spot = n => us.spots[idx(n)], nb = n => G.neighbors(us, idx(n)).list.map(x => label(x.id));
assert(spot('Maine')[0] > spot('Ohio')[0] && spot('Ohio')[0] > spot('Utah')[0] && spot('Montana')[1] > spot('Texas')[1]);
assert.deepEqual(nb('Indiana'), ['Michigan', 'Ohio', 'Kentucky', 'Illinois']);
assert.deepEqual(nb('Colorado').slice().sort(), ['Kansas', 'Nebraska', 'New Mexico', 'Oklahoma', 'Utah', 'Wyoming']);
assert.deepEqual(nb('Maine'), ['Canada', 'New Hampshire']);
assert.deepEqual(nb('Hawaii'), []);
assert.equal(nb('Tennessee').length, 8); assert.equal(nb('Missouri').length, 8);
const go = (n, d) => shapes[G.toward(us, idx(n), d)].name;
assert.equal(go('Indiana', 90), 'Ohio'); assert.equal(go('Indiana', 270), 'Illinois');
assert.equal(go('Kansas', 0), 'Nebraska'); assert.equal(go('Oregon', 180), 'California');
const reach = new Set([idx('Indiana')]);
for (const i of reach) for (const d of [0, 90, 180, 270]) { const j = G.toward(us, i, d); if (j >= 0) reach.add(j); }
// Junctions: where the neighbor changes.
const meets = n => G.zoom(us, idx(n)).junctions.map(j => j.meets.map(m => m.id < 0 ? ['Water', 'Canada', 'Mexico'][-1 - m.id] : shapes[m.id].name));
assert.deepEqual(meets('Indiana'), [['Illinois', 'Water'], ['Water', 'Michigan'], ['Michigan', 'Ohio'], ['Ohio', 'Kentucky'], ['Kentucky', 'Illinois']]);
for (const [n, others] of [['Colorado', 'New Mexico,Arizona,Utah'], ['Utah', 'Colorado,New Mexico,Arizona'], ['Arizona', 'Utah,Colorado,New Mexico'], ['New Mexico', 'Arizona,Utah,Colorado']])
    assert(meets(n).some(m => m.join() === others), n + ' at Four Corners');
assert(meets('Arizona').flat().includes('Mexico') && !meets('Arizona').flat().includes('Water'));
assert.deepEqual(meets('Hawaii'), []);
for (let i = 0; i < shapes.length; i++) for (const j of G.zoom(us, i).junctions) for (const m of j.meets) assert(m.dir >= 0 && m.dir <= 360 && m.id !== i);
// Names are heard beside the junction they belong to, so the same neighbor moves as you go around.
const heard = (n, who) => { const z = G.zoom(us, idx(n)); return z.junctions.flatMap(j => j.meets.filter(m => m.id >= 0 && shapes[m.id].name === who).map(m => G.beyond(z, G.at(z, j.s), m.dir))); };
const [kySE, kySW] = heard('Indiana', 'Kentucky');
assert(kySE[0] > 0.5 && kySW[0] < -0.1 && kySW[1] < -1, 'Kentucky is right of center in the southeast, left in the southwest');
const [wyNW, wyNE] = heard('Colorado', 'Wyoming');
assert(wyNW[0] < -0.5 && wyNE[0] < wyNW[0] + 1 && wyNE[0] > wyNW[0], 'Wyoming moves east along the top of Colorado');
for (let i = 0; i < shapes.length; i++) { const z = G.zoom(us, i); for (const j of z.junctions) for (const m of j.meets) {
    const p = G.at(z, j.s), e = G.ear(z, p), b = G.beyond(z, p, m.dir), a = m.dir * Math.PI / 180;
    assert(Math.abs(e[0]) <= 0.61 && Math.abs(b[0]) <= 1 && (b[0] - e[0]) * Math.sin(a) >= -1e-9 && (b[1] - e[1]) * Math.cos(a) >= -1e-9);
} }
console.log('Not reachable by arrows:', shapes.filter((_, i) => !reach.has(i)).map(s => s.name).join(', ') || 'none');
for (const q of shapes) console.log(q.name + ':', nb(q.name).join(', '), '| open', G.neighbors(us, idx(q.name)).open.join(', '));
console.log('All geometry tests passed.');
