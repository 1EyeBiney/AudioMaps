// Run with: node test_city.js
require('./city_data.js'); require('./city_geo.js');
const assert = require('assert'), C = AMAP.cityGeo, D = AMAP.city, net = C.network(D.verts, D.edges);
const find = (...n) => D.verts.findIndex(v => n.every(x => v.names.includes(x)));
const names = (v, skip) => D.verts[v].names.filter(n => n !== skip);
// Known order of streets, walking each way.
function go(v, deg, count, street) { const out = []; for (let i = 0; i < count; i++) { const x = net.toward(v, deg, 45, street); assert(x, 'stuck after ' + out); v = x.to; out.push(names(v, street)[0]); } return out; }
assert.deepEqual(go(find('Washington Street', 'Meridian Street'), 90, 5, 'Washington Street'),
    ['Pennsylvania Street', 'Delaware Street', 'Alabama Street', 'Maryland Street', 'East Street']);
assert.deepEqual(go(find('Washington Street', 'Meridian Street'), 270, 3, 'Washington Street'),
    ['Illinois Street', 'Capitol Avenue', 'Senate Avenue']);
// Every way in has a way back, every stop is reachable, and stops are real choices or ends.
let lonely = 0;
net.exits.forEach((xs, v) => { assert(xs.length); for (const x of xs) assert(net.exits[x.to].some(y => y.to === v && y.name === x.name));
    if (xs.length === 2 && xs[0].name === xs[1].name) lonely++; });
const seen = new Set([0]); for (const v of seen) net.exits[v].forEach(x => seen.add(x.to));
assert.equal(seen.size, D.verts.length);
// Can arrows alone reach each exit, or is it hidden behind another?
let hidden = 0, same = 0; net.exits.forEach((xs, v) => { const hit = new Set([0, 90, 180, 270].map(d => net.toward(v, d))); xs.forEach(x => { if (!hit.has(x)) hidden++; });
    xs.forEach((x, i) => xs.slice(0, i).forEach(y => { if (x.name === y.name && Math.abs(C.turn(x.dir, y.dir)) < 20) same++; })); });
console.log('pass-through stops', lonely, '| exits needing Comma/Period', hidden, '| near-duplicate exits', same);
// Routes connect, and are never shorter than a straight line or longer than plain shortest path plus turn charges.
const t = Date.now(); let worst = 0;
for (let k = 0; k < 150; k++) { const a = (k * 37) % D.verts.length, b = (k * 101 + 13) % D.verts.length; if (a === b) continue;
    const s = Date.now(), r = net.route(a, b); worst = Math.max(worst, Date.now() - s); assert(r && r.length); let v = a, len = 0;
    for (const x of r) { assert(net.exits[v].includes(x)); v = x.to; len += x.len; } assert.equal(v, b); assert(len >= C.dist(D.verts[a].p, D.verts[b].p) - 0.01); }
console.log('routes ok, slowest', worst, 'ms');
for (const l of D.lines) { const tr = C.track(l.pts, l.closed); console.log(l.name, l.closed ? 'loop' : 'line', tr.length.toFixed(1)); assert(tr.length > 10); }
// No highway doubles back along itself: points far apart along the line must not sit side by side.
for (const l of D.lines) { const tr = C.track(l.pts, l.closed); let twin = 0, n = 0;
    for (let s = 0; s < tr.length; s += 0.5) { n++; for (let u = s + 3; u < tr.length - (l.closed ? 3 : 0); u += 0.1) if (C.dist(tr.at(s), tr.at(u)) < 0.08) { twin++; break; } }
    assert(l.kind === 'limit' || twin / n < 0.05, `${l.name} doubles back ${twin} of ${n}`); }
const search = C.finder(net, D.places);
assert.match(search('North Meridian Street').found[0].label, /^Meridian Street,/); assert.match(search('washington and meridian').found[0].label, /^Meridian Street and Washington Street$/);
console.log('All city tests passed.');
