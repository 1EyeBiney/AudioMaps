// Rebuilds map_data.js from source_data/states-10m.json. Run: node tools/make_data.js
// Source: us-atlas 3.0.1 (US Census Bureau cartographic boundaries), TopoJSON format.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const topo = JSON.parse(fs.readFileSync(path.join(root, 'source_data', 'states-10m.json'), 'utf8'));
const { scale: k, translate: t } = topo.transform;
const arcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(d => {
    x += d[0]; y += d[1]; return [+(x * k[0] + t[0]).toFixed(4), +(y * k[1] + t[1]).toFixed(4)]; }); });
const ring = ids => {
    const pts = ids.flatMap(i => (i < 0 ? arcs[~i].slice().reverse() : arcs[i]).slice(0, -1));
    return pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return p[0] !== q[0] || p[1] !== q[1]; });
};
const regions = topo.objects.states.geometries
    .filter(g => +g.id <= 56)                                  // 50 states and DC, no territories
    .map(g => ({ name: g.properties.name, rings: (g.type === 'Polygon' ? [g.arcs] : g.arcs).flat().map(ring)
        .filter(r => r.length > 2)
        .map(r => r.map(p => [p[0] > 0 ? +(p[0] - 360).toFixed(4) : p[0], p[1]])) }))   // Aleutians past 180
    .sort((a, b) => a.name < b.name ? -1 : 1);
const nation = topo.objects.nation.geometries ? topo.objects.nation.geometries[0] : topo.objects.nation;
const outline = (nation.type === 'Polygon' ? [nation.arcs] : nation.arcs).flat().map(ring).sort((a, b) => b.length - a.length)
    .find(r => r.every(p => p[0] > -126 && p[1] < 50));            // the lower 48, not Alaska
// Rough areas just beyond the land borders, enough to tell another country from water. They may overlap the US.
const abroad = [
    { name: 'Canada', rings: [
        [[-122.76, 48.9], [-95.3, 48.9], [-95, 48.6], [-93.5, 48.3], [-92, 48], [-90.8, 47.9], [-89.6, 47.98], [-89.5, 52], [-122.76, 52]],
        [[-79.3, 42.89], [-78.9, 42.89], [-78.9, 43.25], [-79.3, 43.25]],
        [[-76.3, 44.2], [-75.5, 44.3], [-74.8, 44.8], [-71, 44.9], [-69, 45.3], [-67.6, 45.1], [-67.1, 45.1], [-66.9, 44.9], [-66.5, 45.1], [-66.5, 48.5], [-76.3, 48.5]],
        [[-141.05, 69.6], [-141.05, 60.25], [-139, 59.95], [-137.5, 58.85], [-136.5, 59.1], [-135.7, 59.6], [-135, 59.5], [-134.4, 58.9], [-133.2, 58.25], [-131.8, 56.5], [-130.1, 55.9], [-130, 55.2], [-125, 55], [-125, 69.6]]] },
    { name: 'Mexico', rings: [[[-97.14, 25.96], [-97.4, 26.2], [-98.3, 26.6], [-99.3, 27.6], [-100.2, 28.7], [-101, 30], [-103, 30.2], [-104.6, 30.5],
        [-106.6, 32.3], [-109, 32.3], [-114.6, 33], [-117.1, 32.8], [-117.125, 32.53], [-117.12, 30], [-97.1, 20]]] },
];
fs.writeFileSync(path.join(root, 'map_data.js'),
`/* map_data.js - AudioMaps. Made by tools/make_data.js; do not edit by hand.
   Points are [longitude, latitude]. US Census Bureau borders, from us-atlas 3.0.1. */
globalThis.AMAP = globalThis.AMAP || {};
AMAP.maps = AMAP.maps || [];
// "aside" lists places far from the rest, which are left out when scaling the whole-country map.
AMAP.maps.push({ name: 'United States', title: 'the United States', unit: 'state', plural: 'states', outsideName: 'water',
    abroad: ${JSON.stringify(abroad)},
    aside: ['Alaska', 'Hawaii'], outline: ${JSON.stringify(outline)},
    regions: ${JSON.stringify(regions)} });
`);
console.log(regions.length, 'regions,', regions.reduce((n, r) => n + r.rings.flat().length, 0), 'points; outline', outline.length);
