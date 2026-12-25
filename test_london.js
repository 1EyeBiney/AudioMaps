// Run with: node test_london.js
require('./city_data_london.js'); require('./city_addresses_london.js'); require('./city_geo.js');
const assert = require('assert'), C = AMAP.cityGeo, D = AMAP.city, net = C.network(D.verts, D.edges), search = C.finder(net, D.places, D.addresses);
const place = n => { const p = D.places.find(q => q.name === n); assert(p, n + ' is missing'); return net.nearest(p.p); };
const seen = new Set([0]); for (const v of seen) net.exits[v].forEach(x => seen.add(x.to));
assert.equal(seen.size, D.verts.length, 'every corner can be reached');
net.exits.forEach((xs, v) => { assert(xs.length); for (const x of xs) assert(net.exits[x.to].some(y => y.to === v && y.name === x.name)); });
// Known geography.
const at = n => D.places.find(q => q.name === n).p;
assert(at('Buckingham Palace')[0] < at('Big Ben')[0] && at('Big Ben')[0] < at("St Paul's Cathedral")[0] && at("St Paul's Cathedral")[0] < at('Tower Bridge')[0]);
assert(at('British Museum')[1] > at('Trafalgar Square')[1] && at('Tate Modern')[1] < at("St Paul's Cathedral")[1]);
const via = (a, b) => net.route(place(a), place(b)).map(x => x.name);
assert(via("St Paul's Cathedral", 'Tate Modern').includes('Millennium Bridge'));
assert(via('Big Ben', "St Thomas' Hospital").includes('Westminster Bridge'));
// The Thames is crossed only by bridges: every route over it uses one.
for (const l of D.lines) { const tr = C.track(l.pts, l.closed); console.log(l.name, l.closed ? 'loop' : 'line', tr.length.toFixed(1)); }
const river = C.track(D.lines.find(l => l.kind === 'river').pts), over = new Set();
D.edges.forEach(e => { if (C.crossings(C.track(e.pts), river).length) over.add(e.name); });
console.log('Crosses the Thames:', [...over].join(', '));
assert(![...over].includes('Connecting path'), 'no made-up link crosses the river');
// Search.
for (const q of ['10 Downing Street', 'downing st', 'SW1A 2AA', 'Strand and Savoy Street', 'st pauls cathedral', 'covent garden', '221b Baker Street', '58 kingsway', 'WC2B 6DX', 'fleet street', '9999 Strand', 'saint james street', 'zzzz', 'Oxford St', '12 gate st, london WC2A 3HP', 'the ritz']) {
    const t = Date.now(), r = search(q); console.log(`${q} (${r.found.length}, ${Date.now() - t} ms): ${r.note} ${r.found.slice(0, 4).map(e => `${e.label} [${D.verts[e.v].names.join('/')}]`).join(' | ')}`); }
const top = q => search(q).found[0]?.label || '';
assert.match(top('10 Downing Street'), /^10 Downing Street/); assert.match(top('SW1A 2AA'), /Downing Street/);
assert.match(top("saint james's street"), /^St James's Street/); assert.match(top('58 kingsway'), /^58 Kingsway/);
assert.equal(search('221b Baker Street').found.length, 0); assert.match(search('9999 Strand').note, /9999 is not on this map/);
console.log('All London tests passed.');
