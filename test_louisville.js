// Run with: node test_louisville.js
require('./city_data_louisville.js'); require('./city_addresses_louisville.js'); require('./city_geo.js');
const assert = require('assert'), C = AMAP.cityGeo, D = AMAP.city, net = C.network(D.verts, D.edges), search = C.finder(net, D.places, D.addresses);
const seen = new Set([0]); for (const v of seen) net.exits[v].forEach(x => seen.add(x.to));
assert.equal(seen.size, D.verts.length, 'every corner can be reached');
const find = (...n) => D.verts.findIndex(v => n.every(x => v.names.includes(x)));
function go(v, deg, count, street) { const out = []; for (let i = 0; i < count; i++) { const x = net.toward(v, deg, 45, street); assert(x, 'stuck after ' + out); v = x.to; out.push(D.verts[v].names.filter(n => n !== street)[0]); } return out; }
assert.deepEqual(go(find('Main Street', '8th Street'), 90, 5, 'Main Street'), ['7th Street', '6th Street', '5th Street', '4th Street', '3rd Street']);
assert.deepEqual(go(find('4th Street', 'Muhammad Ali Boulevard'), 0, 4, '4th Street'), ['Liberty Street', 'Jefferson Street', 'Market Street', 'Main Street']);
assert.match(D.verts[net.nearest([0, 0])].names.join(), /4th Street,Muhammad Ali Boulevard/);
const at = n => { const p = D.places.find(q => q.name === n); assert(p, n + ' is missing'); return p.p; };
assert(at('Churchill Downs')[1] < at('University of Louisville')[1] && at('University of Louisville')[1] < at('Muhammad Ali Center')[1]);
const river = C.track(D.lines.find(l => l.kind === 'river').pts);
const over = [...new Set(D.edges.filter(e => C.crossings(C.track(e.pts), river).length).map(e => e.name))].sort(); assert.deepEqual(over, ['Big Four Bridge', 'Clark Memorial Bridge']);
for (const q of ['4th and Muhammad Ali', 'fourth street and main', '700 Central Avenue', '600 south 4th street', '119 west main', 'churchill downs', 'slugger museum', 'market street', 'broadway', '40202', 'yum center', '2301 south 3rd st louisville ky']) {
    const r = search(q); console.log(`${q} (${r.found.length}): ${r.note} ${r.found.slice(0, 3).map(e => `${e.label} [${D.verts[e.v].names.join('/')}]`).join(' | ')}`); }
let c = 0, t = 0; for (let i = 0; i < D.places.length; i += 2) for (let j = 1; j < D.places.length; j += 9) { const r = net.route(net.start(D.places[i].p), net.start(D.places[j].p)); t++; assert(r); if (r.some(x => x.name === 'Connecting path')) c++; }
assert.match(search('2301 south 3rd st louisville ky').found[0].label, /^2301 South 3rd Street/);
assert.match(search('700 Central Avenue, Louisville, KY 40208').found[0].label, /^700 Central Avenue/);
assert.match(search('40202').note, /ZIP code/);
assert(!D.edges.some(e => /escalator|accessibility ramp/i.test(e.name)));
{ const r = net.route(net.start(at('Waterfront Park')), net.start(at('Big Four Station'))), len = r.reduce((t, x) => t + x.len, 0);
  console.log('Waterfront Park to Big Four Station', len.toFixed(2), r.map(x => x.name).filter((n, i, a) => n !== a[i - 1]).join(' > '));
  assert(r.some(x => x.name === 'Big Four Bridge') && len < 1.6); }
console.log('routes using a guessed link', c, 'of', t);
for (const l of D.lines) { const tr = C.track(l.pts, l.closed); let twin = 0, n = 0;
    for (let s = 0; s < tr.length; s += 0.5) { n++; for (let u = s + 3; u < tr.length - (l.closed ? 3 : 0); u += 0.1) if (C.dist(tr.at(s), tr.at(u)) < 0.08) { twin++; break; } }
    assert(l.kind === 'limit' || twin / n < 0.05, `${l.name} doubles back ${twin} of ${n}`); }
console.log('All Louisville tests passed.');
