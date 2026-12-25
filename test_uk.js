// Run with: node test_uk.js
globalThis.AMAP = {}; require('./map_data_uk.js'); require('./map_geo.js');
const assert = require('assert'), G = AMAP.geo;
for (const m of AMAP.maps) {
    const c = G.country(m), idx = n => { const i = c.shapes.findIndex(s => s.name === n); assert(i >= 0, n); return i; };
    c.shapes.forEach(s => { assert(s.inside(s.mid), s.name); assert(s.corners.length >= 2, s.name); });
    const nb = n => G.neighbors(c, idx(n)).list.map(x => x.id < 0 ? m.abroad[-2 - x.id].name : c.shapes[x.id].name);
    const spot = (lon, lat) => (c.shapes[G.regionAt(c.shapes, [lon, lat])] || { name: '-' }).name;
    if (m.unit === 'nation') {
        assert.equal(c.shapes.length, 4);
        assert.deepEqual(nb('England').sort(), ['Scotland', 'Wales']); assert.deepEqual(nb('Northern Ireland'), ['the Republic of Ireland']);
        assert.equal(spot(-3.19, 55.95), 'Scotland'); assert.equal(spot(-5.93, 54.6), 'Northern Ireland'); assert.equal(spot(-3.4, 52.2), 'Wales');
    } else {
        for (const [n, x, y] of [['Devon', -3.8, 50.8], ['Greater London', -0.12, 51.5], ['West Yorkshire', -1.55, 53.8], ['Cornwall', -5.05, 50.3],
            ['Highland', -4.5, 57.5], ['Powys', -3.4, 52.3], ['Kent', 0.7, 51.2], ['Rutland', -0.65, 52.66], ['Edinburgh', -3.25, 55.93]]) assert.equal(spot(x, y), n);
        assert.deepEqual(nb('Cornwall'), ['Devon']); assert.deepEqual(nb('Devon').sort(), ['Cornwall', 'Dorset', 'Somerset']);
        assert.deepEqual(nb('Surrey').sort(), ['Berkshire', 'East Sussex', 'Greater London', 'Hampshire', 'Kent', 'West Sussex'].sort());
        assert.deepEqual(nb('Isle of Wight'), []);
    }
    const reach = new Set([0]); for (const i of reach) for (const d of [0, 90, 180, 270]) { const j = G.toward(c, i, d); if (j >= 0) reach.add(j); }
    console.log(m.name, c.shapes.length, Math.round(c.width) + ' by ' + Math.round(c.height) + ' miles; not reachable by arrows:', c.shapes.filter((_, i) => !reach.has(i)).map(s => s.name).join(', ') || 'none');
    console.log(c.shapes.map(s => `${s.name} ${Math.round(s.length)}mi`).join(', '));
}
console.log('All UK tests passed.');
