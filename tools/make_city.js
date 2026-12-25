// Builds a city's data file from the OpenStreetMap downloads in source_data. Run: node tools/make_city.js indianapolis
// Positions become miles east (x) and north (y) of the city's hub, such as Monument Circle.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const read = f => JSON.parse(fs.readFileSync(path.join(root, 'source_data', f), 'utf8')).elements;
const CITIES = {
    indianapolis: {
        out: 'city_data.js', streets: 'indy-downtown.json', overview: 'indy-overview.json',
        origin: [-86.15808, 39.76853], box: { s: 39.755, w: -86.178, n: 39.785, e: -86.140 },
        // "North Meridian Street" becomes "Meridian Street", but "East Street" stays whole.
        base: n => n.replace(/^(North|South|East|West) (?=\S+ \S)/, '').replace(/^Mc Carty/, 'McCarty'),
        show: ['Washington Street', 'Meridian Street', 'Monument Circle', 'Massachusetts Avenue', 'West Street'],
        info: { title: 'Downtown Indianapolis', hub: 'Monument Circle', beside: 'beside the monument', start: [0, 0.04],
                lineWords: 'the city limits, the interstates and the White River' },
        merge: 0.019, reach: 12.5,
        lines: () => [line('City limits', 'limit', rings[0]),
            // The I-465 loop has a short tagging gap in the north, so allow for it.
            ...[465, 65, 70, 69, 74].map(r => line(`I-${r}`, 'road', chain(roads(r)), r === 465 ? 1.6 : 0.1)),
            line('White River', 'river', chain(river('White River')))],
    },
    louisville: {
        out: 'city_data_louisville.js', streets: 'louisville-streets.json', overview: 'louisville-overview.json',
        addresses: 'louisville-addresses.csv', paths: 'louisville-paths.json',
        origin: [-85.75748, 38.25108], box: { s: 38.198, w: -85.785, n: 38.275, e: -85.730 },
        base: n => n.replace(/^(North|South|East|West) (?=\S+ \S)/, '').replace(/^(St|Saint)\.? (?=\S+ \S)/, 'Saint ').replace(/^(East|West) Broadway$/, 'Broadway'),
        skip: w => /^motorway/.test(w.tags.highway) || /Escalator|Skywalk|Accessibility Ramp|Louie ?Link/i.test(w.tags.name) || /^(sidewalk|crossing)$/.test(w.tags.footway),
        // Streets across the Ohio River in Indiana reuse many Louisville names, so mark those.
        across: ['River', ', Indiana'],
        ramp: /Big Four Bridge Ramp/,
        place: t => t.name === 'mosque' || t.historic === 'memorial' ? null : t.name,
        show: ['4th Street', 'Main Street', 'Broadway', 'Big Four Bridge', 'Central Avenue'],
        info: { title: 'Louisville', hub: '4th and Muhammad Ali', beside: 'at 4th and Muhammad Ali', start: [0, 0], near: 0.3, corners: false,
                lineWords: 'the city limits, the interstates and the Ohio River' },
        merge: 0.019, widest: 0.035, join: 0.04, reach: 22, bridge: 1.5,
        lines: () => [line('City limits', 'limit', rings[0]),
            ...[64, 65, 71, 264, 265].map(r => line(`I-${r}`, 'road', chain(roads(r)))),
            line('Ohio River', 'river', chain(river('Ohio River')))],
    },
    london: {
        out: 'city_data_london.js', streets: 'london-central.json', overview: 'london-overview.json', addresses: 'london-addresses.csv', paths: 'london-paths.json',
        origin: [-0.12776, 51.50735], box: { s: 51.4975, w: -0.1480, n: 51.5225, e: -0.0720 },
        base: n => n.replace(/^St\.? /, 'St ').replace(/ St\. /g, ' St '),
        // Pavements beside a street are mapped as extra lines with the street's name. Keep only real footpaths.
        skip: (w, streets) => /^(footway|path|steps)$/.test(w.tags.highway) && (/^(sidewalk|crossing)$/.test(w.tags.footway) || streets.has(w.tags.name)),
        // Central London is full of small statues and plaques, which would crowd out the places people ask for.
        place: t => t.historic === 'memorial' && !t.tourism && !/Cenotaph|Monument$/.test(t.name) || /Kiosk|railings/.test(t.name) ? null
            : t.railway === 'station' && !/station/i.test(t.name) ? t.name + ' station' : t.name,
        show: ['Strand', 'Whitehall', 'Westminster Bridge', 'Millennium Bridge', 'Oxford Street', 'Fleet Street'],
        info: { title: 'Central London', hub: 'Trafalgar Square', beside: 'at Trafalgar Square', start: [0, 0], near: 0.2, corners: false,
                lineWords: 'the Greater London boundary, the M25 and the River Thames' },
        merge: 0.014, widest: 0.03, join: 0.04, reach: 40, bridge: 1.5,
        lines: () => [line('Greater London boundary', 'limit', rings[0]),
            // The M25 is a ring except at the Dartford crossing, where the road is numbered A282. Close that gap.
            line('M25', 'road', chain(over.filter(e => e.tags.ref === 'M25').map(geom)), 8),
            line('River Thames', 'river', chain(river('River Thames')))],
    },
};
const city = CITIES[process.argv[2] || 'indianapolis'];
if (!city) throw Error('Unknown city. Choose from: ' + Object.keys(CITIES).join(', '));
const O = city.origin, KY = 69.05, KX = KY * Math.cos(O[1] * Math.PI / 180);
const BOX = city.box, base = city.base;
const xy = (lon, lat) => [(lon - O[0]) * KX, (lat - O[1]) * KY];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const len = p => p.slice(1).reduce((s, q, i) => s + dist(p[i], q), 0);
const round = p => p.map(n => +n.toFixed(4));

// ---------- Downtown streets as a graph ----------
const down = read(city.streets);
// Some ramps carry their name in the "ref" tag only. Treat them as named, so a bridge joins the streets at both ends.
if (city.ramp) { const extra = read(city.paths), have = new Set(down.map(e => e.id)), used = new Set();
    for (const w of extra) if (w.nodes && !have.has(w.id) && city.ramp.test(w.tags.ref || '')) { w.tags.name = w.tags.ref; down.push(w); w.nodes.forEach(i => used.add(i)); }
    for (const n of extra) if (n.type === 'node' && used.has(n.id) && !have.has(n.id)) down.push(n); }
const pos = new Map(), inBox = new Set();
for (const e of down) if (e.type === 'node') {
    pos.set(e.id, xy(e.lon, e.lat));
    if (e.lat >= BOX.s && e.lat <= BOX.n && e.lon >= BOX.w && e.lon <= BOX.e) inBox.add(e.id);
}
// Some cities have a river with the same street names on both sides. Mark the far, northern side.
const farSide = (() => {
    if (!city.across) return () => false;
    const bank = read(city.overview).filter(e => e.tags.waterway).flatMap(e => e.geometry.slice(1).map((g, i) => [xy(e.geometry[i].lon, e.geometry[i].lat), xy(g.lon, g.lat)]));
    return p => { let above = 0; for (const [a, b] of bank) if ((a[0] > p[0]) !== (b[0] > p[0]) && a[1] + (b[1] - a[1]) * (p[0] - a[0]) / (b[0] - a[0]) < p[1]) above++; return above % 2 === 1; };
})();
const nearNames = new Set();
if (city.across) for (const w of down) if (w.nodes && !w.center && w.tags.highway && !farSide(pos.get(w.nodes[w.nodes.length >> 1]))) nearNames.add(base(w.tags.name));
const local = (n, p) => city.across && nearNames.has(base(n)) && farSide(p) && !/Bridge/.test(n) ? base(n) + city.across[1] : base(n);
const streetNames = new Set(down.filter(w => w.type === 'way' && w.nodes && !w.center && !/^(footway|path|steps)$/.test(w.tags.highway)).map(w => w.tags.name));
const skip = w => city.skip && city.skip(w, streetNames);
const adj = new Map(), cut = new Set();
const link = (a, b, n) => { if (!adj.has(a)) adj.set(a, new Map()); adj.get(a).set(b, n); };
// How big each piece of street is: 3 main road, 2 ordinary street, 1 lane or footpath.
const size = new Map(), pair = (a, b) => a < b ? a + '|' + b : b + '|' + a;
const sizeOf = h => /^(motorway|trunk|primary|secondary)/.test(h) ? 3 : /^(tertiary|unclassified|residential)/.test(h) ? 2 : 1;
for (const w of down) if (w.type === 'way' && w.nodes && !w.center && w.tags.highway && !skip(w)) for (let i = 1; i < w.nodes.length; i++) {
    const [a, b] = [w.nodes[i - 1], w.nodes[i]], n = local(w.tags.name, pos.get(w.nodes[w.nodes.length >> 1]));
    if (inBox.has(a) && inBox.has(b)) { link(a, b, n); link(b, a, n); size.set(pair(a, b), Math.max(size.get(pair(a, b)) || 0, sizeOf(w.tags.highway))); }
    else { if (inBox.has(a)) cut.add(a); if (inBox.has(b)) cut.add(b); }
}
// Unnamed paths would add thousands of stops, so take only the ones that lead somewhere new: from each loose
// end or cut-off alley, the shortest real path to a different street.
if (city.paths) {
    const more = read(city.paths), P = new Map();
    for (const e of more) if (e.type === 'node') { if (!pos.has(e.id)) pos.set(e.id, xy(e.lon, e.lat));
        if (e.lat >= BOX.s && e.lat <= BOX.n && e.lon >= BOX.w && e.lon <= BOX.e) inBox.add(e.id); }
    const step = (a, b, stairs) => { if (!P.has(a)) P.set(a, []); P.get(a).push({ to: b, d: dist(pos.get(a), pos.get(b)), stairs }); };
    const open = w => !/^(private|no|customers)$/.test(w.tags.access || '') && !w.tags.indoor;
    for (const w of [...more.filter(e => e.nodes && open(e)), ...down.filter(e => e.nodes && !e.center && e.tags.highway && skip(e))])
        for (let i = 1; i < w.nodes.length; i++) { const [a, b] = [w.nodes[i - 1], w.nodes[i]], st = w.tags.highway === 'steps';
            if (inBox.has(a) && inBox.has(b)) { step(a, b, st); step(b, a, st); } }
    // Walks outward from some points until it meets a street that passes the test. Returns the way there.
    const reach = (sources, ok, most) => {
        const best = new Map(sources.map(s => [s, { d: 0 }])), todo = sources.map(s => [0, s]), seen = new Set();
        while (todo.length) {
            let k = 0; for (let i = 1; i < todo.length; i++) if (todo[i][0] < todo[k][0]) k = i;
            const [d, v] = todo.splice(k, 1)[0]; if (seen.has(v)) continue; seen.add(v);
            if (d > 0 && adj.has(v)) { if (!ok(v, d)) continue; const ids = [v]; let stairs = false;
                for (let c = best.get(v); c.from !== undefined; c = best.get(c.from)) { ids.unshift(c.from); stairs = stairs || c.stairs; } return { ids, stairs, d }; }
            for (const e of P.get(v) || []) if (d + e.d <= most && d + e.d < (best.get(e.to)?.d ?? Infinity)) { best.set(e.to, { d: d + e.d, from: v, stairs: e.stairs }); todo.push([d + e.d, e.to]); }
        }
        return null;
    };
    const add = r => { const n = r.stairs ? 'Unnamed path with steps' : 'Unnamed path';
        for (let i = 1; i < r.ids.length; i++) { link(r.ids[i - 1], r.ids[i], n); link(r.ids[i], r.ids[i - 1], n); size.set(pair(r.ids[i - 1], r.ids[i]), 1); } };
    const parts = () => { const group = new Map(), sets = [];
        for (const v of adj.keys()) if (!group.has(v)) { const g = new Set([v]); for (const u of g) { group.set(u, sets.length); for (const w of adj.get(u).keys()) g.add(w); } sets.push([...g]); }
        return { group, sets }; };
    // How far apart two points are along the streets, up to a limit.
    const along = (a, b, most) => { const best = new Map([[a, 0]]), todo = [a];
        while (todo.length) { const v = todo.shift(); for (const w of adj.get(v).keys()) { const d = best.get(v) + dist(pos.get(v), pos.get(w)); if (d <= most && d < (best.get(w) ?? Infinity)) { best.set(w, d); todo.push(w); } } }
        return best.get(b) ?? Infinity; };
    let ends = 0, joined = 0;
    const loose = [...adj.keys()].filter(v => adj.get(v).size === 1 && !cut.has(v));
    for (const v of loose) { const r = reach([v], (u, d) => along(v, u, d * 3 + 0.02) > d * 3 + 0.02, 0.12); if (r) { add(r); ends++; } }
    // Footpaths and bridges that end in a loop have no loose end. Join them where the mapped way out would be a long detour.
    let short = 0;
    for (const v of [...adj.keys()]) {
        if (!P.has(v) || [...adj.get(v).keys()].some(w => size.get(pair(v, w)) > 1)) continue;
        const r = reach([v], (u, d) => along(v, u, d * 5 + 0.08) > d * 5 + 0.08, 0.1); if (r) { add(r); short++; }
    }
    for (let again = true; again;) { again = false; const { group, sets } = parts(), main = sets.reduce((b, s, i) => s.length > sets[b].length ? i : b, 0);
        for (let i = 0; i < sets.length; i++) { if (i === main) continue; const r = reach(sets[i], u => group.get(u) !== i, 0.2); if (r) { add(r); joined++; again = true; break; } } }
    console.log('real paths added:', ends, 'from loose ends,', short, 'to save long detours,', joined, 'to reach cut-off places;', parts().sets.length - 1, 'places still cut off');
}
const names = id => new Set(adj.get(id).values());
const isV = id => adj.get(id).size !== 2 || names(id).size > 1;
const verts = [...adj.keys()].filter(isV);
let edges = [];
for (const v of verts) for (const [first, name] of adj.get(v)) {
    const ids = [v, first];
    while (!isV(ids.at(-1))) ids.push([...adj.get(ids.at(-1)).keys()].find(k => k !== ids.at(-2)));
    if (ids[0] < ids.at(-1) || (ids[0] === ids.at(-1) && ids[1] < ids.at(-2)))
        edges.push({ a: v, b: ids.at(-1), name, k: Math.max(...ids.slice(1).map((q, i) => size.get(pair(ids[i], q)))), pts: ids.map(i => pos.get(i)) });
}
// Divided roads give several map points for one real intersection, so merge close ones.
const parent = new Map(verts.map(v => [v, v]));
const find = v => { while (parent.get(v) !== v) v = parent.get(v); return v; };
const junction = verts.filter(v => adj.get(v).size > 1), pairs = [], members = new Map(verts.map(v => [v, [v]]));
for (let i = 0; i < junction.length; i++) for (let j = 0; j < i; j++) {
    const a = junction[i], b = junction[j], d = dist(pos.get(a), pos.get(b));
    if (d < city.merge && [...names(a)].some(n => names(b).has(n))) pairs.push([d, a, b]);
}
// Closest first, and never let a chain of alleys grow into one huge corner.
if (city.widest) pairs.sort((p, q) => p[0] - q[0]);
for (const [, a, b] of pairs) {
    const x = find(a), y = find(b); if (x === y) continue;
    if (city.widest && members.get(x).some(p => members.get(y).some(q => dist(pos.get(p), pos.get(q)) > city.widest))) continue;
    parent.set(x, y); members.set(y, members.get(y).concat(members.get(x)));
}
const groups = new Map();
for (const v of verts) { const r = find(v); groups.set(r, (groups.get(r) || []).concat(v)); }
const centre = new Map(); let widest = 0;
for (const [r, m] of groups) {
    const ps = m.map(v => pos.get(v));
    centre.set(r, [0, 1].map(k => ps.reduce((s, p) => s + p[k], 0) / ps.length));
    for (const p of ps) for (const q of ps) widest = Math.max(widest, dist(p, q));
}
edges = edges.map(e => { const a = find(e.a), b = find(e.b);
    return { a, b, name: e.name, k: e.k, pts: [centre.get(a), ...e.pts.slice(1, -1), centre.get(b)] }; }).filter(e => e.a !== e.b);

let index = null, indexed = null;                              // streets by corner, rebuilt when the list changes
const at = v => {
    if (indexed !== edges || index.n !== edges.length) { index = new Map(); index.n = edges.length; indexed = edges;
        for (const e of edges) for (const k of new Set([e.a, e.b])) { if (!index.has(k)) index.set(k, []); index.get(k).push(e); } }
    return index.get(v) || [];
};
const from = (e, v) => e.a === v ? e.pts : e.pts.slice().reverse();
function tidy() {
    for (let again = true; again;) {
        again = false;
        const best = new Map();
        for (const e of edges) {
            const k = [...[e.a, e.b].sort(), e.name].join('|');
            const old = best.get(k); if (old) old.k = e.k = Math.max(old.k, e.k);
            if (!old || len(e.pts) < len(old.pts)) best.set(k, e);
        }
        edges = [...best.values()];
        for (const v of centre.keys()) {                     // a bend or lane split is not a stop
            const es = at(v);
            if (es.length !== 2 || es[0].name !== es[1].name) continue;
            const [a, b] = es.map(e => e.a === v ? e.b : e.a);
            if (a === b) continue;
            edges = edges.filter(e => !es.includes(e));
            edges.push({ a, b, name: es[0].name, k: Math.max(es[0].k, es[1].k), pts: from(es[0], v).slice().reverse().concat(from(es[1], v).slice(1)) });
            again = true;
        }
    }
}
tidy();
// The far side of a divided road can skip a side street. Drop it when the near side covers the same trip.
for (const e of edges.slice().sort((p, q) => len(q.pts) - len(p.pts))) {
    const limit = len(e.pts) * 1.15 + 0.01, seen = new Map([[e.a, 0]]), todo = [e.a];
    while (todo.length) { const v = todo.shift();
        for (const f of at(v)) { if (f === e || f.name !== e.name) continue;
            const w = f.a === v ? f.b : f.a, d = seen.get(v) + len(f.pts);
            if (d <= limit && d < (seen.get(w) ?? Infinity)) { seen.set(w, d); todo.push(w); } } }
    if (seen.has(e.b)) edges = edges.filter(f => f !== e);
}
tidy();
// Unnamed paths are left out, which cuts off some footbridges and alleys. Tie their loose ends to the nearest corner.
if (city.join) {
    const group = new Map(); let n = 0;
    for (const v of centre.keys()) if (!group.has(v)) { n++; const g = new Set([v]); for (const u of g) { group.set(u, n); for (const e of at(u)) { g.add(e.a); g.add(e.b); } } }
    const sizes = new Map(); group.forEach(g => sizes.set(g, (sizes.get(g) || 0) + 1));
    const main = [...sizes].sort((a, b) => b[1] - a[1])[0][0], ties = [];
    for (const [v, g] of group) {
        if (g === main || at(v).length !== 1) continue;
        const near = [...group].filter(([u, h]) => h !== g && at(u).length).map(([u]) => [dist(centre.get(v), centre.get(u)), u]).sort((a, b) => a[0] - b[0])[0];
        if (near[0] <= city.join) ties.push([v, near[1]]);
    }
    const done = new Set();
    for (const [a, b] of ties) { const k = [a, b].sort().join(); if (done.has(k)) continue; done.add(k);
        edges.push({ a, b, name: 'Connecting path', k: 1, pts: [centre.get(a), centre.get(b)] }); }
    console.log(done.size, 'connecting paths added');
}
// Keep the largest connected network.
let keep = new Set(); const done = new Set();
for (const v of centre.keys()) { if (done.has(v)) continue;
    const group = new Set([v]); for (const u of group) for (const e of at(u)) { group.add(e.a); group.add(e.b); }
    group.forEach(u => done.add(u)); if (group.size > keep.size) keep = group; }
const total = edges.length, lost = new Map(); edges.filter(e => !keep.has(e.a)).forEach(e => lost.set(e.name, (lost.get(e.name) || 0) + len(e.pts)));
if (city.join) console.log('unconnected:', [...lost].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([n, l]) => `${n} ${l.toFixed(2)}`).join(', '));
edges = edges.filter(e => keep.has(e.a));
const order = [...keep], cutAt = new Set([...cut].filter(c => parent.has(c)).map(find));
const vOut = order.map(v => ({ p: round(centre.get(v)), names: ((all, real) => real.length ? real : all)(...[() => 1, n => !/^(Connecting|Unnamed) path/.test(n)].map(f => [...new Set(at(v).map(e => e.name))].filter(f).sort())), edge: cutAt.has(v) ? 1 : 0 }));
const eOut = edges.map(e => ({ a: order.indexOf(e.a), b: order.indexOf(e.b), name: e.name, k: e.k, len: +len(e.pts).toFixed(4), pts: e.pts.map(round) }));

const seen = new Map();
for (const e of down) if (e.tags && (!e.nodes || e.center) && e.tags.name) {
    const c = e.center || e, name = city.place ? city.place(e.tags) : e.tags.name;
    if (name && !seen.has(name)) seen.set(name, { name, p: round(xy(c.lon, c.lat)) });
}
const places = [...seen.values()].sort((a, b) => a.name < b.name ? -1 : 1);

// ---------- Big picture lines ----------
const over = read(city.overview), key = p => p.join();
const geom = w => w.geometry.map(g => xy(g.lon, g.lat));
// Joins one-way pieces end to end and returns the longest run, which is one side of the road.
function longest(ways) {
    const starts = new Map(); ways.forEach((w, i) => { const k = key(w[0]); starts.set(k, (starts.get(k) || []).concat(i)); });
    let best = [], bestLen = 0, bestUsed = new Set();
    ways.forEach((w, i) => {
        const used = new Set([i]); let pts = w.slice();
        for (;;) { const n = (starts.get(key(pts.at(-1))) || []).filter(j => !used.has(j)).sort((a, b) => len(ways[b]) - len(ways[a]))[0];
            if (n === undefined) break; used.add(n); pts = pts.concat(ways[n].slice(1)); }
        if (len(pts) > bestLen) { best = pts; bestLen = len(pts); bestUsed = used; }
    });
    return { pts: best, rest: ways.filter((_, i) => !bestUsed.has(i)) };
}
// Ramps are not in the data, so a highway can break where it joins another. Bridge gaps of up to a mile,
// but only end to start, which keeps to one direction of travel.
const offLine = (p, a, b) => { const l = dist(a, b) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l));
    return dist(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); };
function chain(ways) {
    const most = city.bridge || 1; let { pts, rest } = longest(ways), later = [];
    for (let n = 0; n < 40 && rest.length; n++) {
        const more = longest(rest); if (len(more.pts) < 1) break;
        // The other side of the same highway runs right alongside, so skip it.
        const beside = more.pts.filter(p => pts.some((q, i) => i && offLine(p, pts[i - 1], q) < 0.1)).length / more.pts.length;
        if (beside > 0.3) { rest = more.rest; continue; }
        const before = pts;
        if (dist(more.pts.at(-1), pts[0]) < most) { console.log('  bridged', dist(more.pts.at(-1), pts[0]).toFixed(2), 'mi, adding', len(more.pts).toFixed(1)); pts = more.pts.concat(pts); }
        else if (dist(pts.at(-1), more.pts[0]) < most && dist(pts[0], pts.at(-1)) > 2) { console.log('  bridged', dist(pts.at(-1), more.pts[0]).toFixed(2), 'mi, adding', len(more.pts).toFixed(1)); pts = pts.concat(more.pts); }
        // A piece that doesn't fit yet may fit once another has been added.
        rest = more.rest;
        if (pts === before) later.push(more.pts); else { rest = rest.concat(later); later = []; }
    }
    return pts;
}
function stitch(ways) {                                        // undirected, for the city limits
    ways = ways.slice(); const rings = [];
    while (ways.length) { let pts = ways.pop();
        while (key(pts[0]) !== key(pts.at(-1))) {
            const i = ways.findIndex(w => key(w[0]) === key(pts.at(-1)) || key(w.at(-1)) === key(pts.at(-1))); if (i < 0) break;
            let w = ways.splice(i, 1)[0]; if (key(w[0]) !== key(pts.at(-1))) w = w.slice().reverse(); pts = pts.concat(w.slice(1)); }
        rings.push(pts); }
    return rings.sort((a, b) => len(b) - len(a));
}
const thin = pts => pts.filter((p, i) => i === 0 || i === pts.length - 1 || i % 2 === 0 || pts.length < 400).map(round);
const roads = r => over.filter(e => e.tags.highway === 'motorway' && new RegExp(`\\bI ${r}\\b`).test(e.tags.ref || '')).map(geom);
const river = name => over.filter(e => e.tags.waterway && e.tags.name === name).map(geom);
// Keep the longest stretch near the city.
const near = pts => { let best = [], run = [];
    for (const p of pts) { if (Math.abs(p[0]) < city.reach && Math.abs(p[1]) < city.reach) run.push(p); else { if (run.length > best.length) best = run; run = []; } }
    return run.length > best.length ? run : best; };
const line = (name, kind, pts, gap = 0.1) => {
    pts = near(pts);
    const closed = dist(pts[0], pts.at(-1)) < gap;
    if (closed) { if (key(pts[0]) !== key(pts.at(-1))) pts = pts.concat([pts[0]]);
        const area = pts.slice(1).reduce((s, q, i) => s + pts[i][0] * q[1] - q[0] * pts[i][1], 0); if (area > 0) pts = pts.slice().reverse(); }
    return { name, kind, closed, pts: thin(pts) }; };
const rings = stitch(over.find(e => e.type === 'relation').members.filter(m => m.type === 'way' && m.role === 'outer').map(geom));
const lines = city.lines();
// Streets that cross a river, and how far along the block the middle of the river is.
for (const e of eOut) for (const l of lines) if (l.kind === 'river') {
    let run = 0;
    for (let i = 1; i < e.pts.length && !e.over; i++) { const [p, q] = [e.pts[i - 1], e.pts[i]];
        for (let j = 1; j < l.pts.length; j++) { const [r, s] = [l.pts[j - 1], l.pts[j]], d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]); if (!d) continue;
            const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
            if (t >= 0 && t < 1 && u >= 0 && u < 1) { e.over = l.name; e.mid = +((run + t * dist(p, q)) / len(e.pts)).toFixed(3); break; } }
        run += dist(p, q); }
}
console.log('river crossings:', eOut.filter(e => e.over).map(e => e.name).join(', ') || 'none');
console.log('main, street, lane:', [3, 2, 1].map(k => eOut.filter(e => e.k === k).length).join(' '));

fs.writeFileSync(path.join(root, city.out), `/* ${city.out} - AudioMaps. Made by tools/make_city.js; do not edit by hand.
   Map data (c) OpenStreetMap contributors, Open Database License. x and y are miles from ${city.info.hub}. */
globalThis.AMAP = globalThis.AMAP || {};
AMAP.city = ${JSON.stringify({ info: city.info, verts: vOut, edges: eOut, places, lines })};
`);
if (city.addresses) {                                         // street, number, postcode, name, x, y
    const rows = fs.readFileSync(path.join(root, 'source_data', city.addresses), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split('|'))
        .filter(r => r.length === 6).map(([lat, lon, no, street, code, name]) => { const p = xy(+lon, +lat), s = local(street, p), full = s.replace(base(street), street);
            return [s, no, code, name, ...p.map(n => +n.toFixed(3)), ...(full === s || !city.across ? [] : [full])]; });
    fs.writeFileSync(path.join(root, city.out.replace('data', 'addresses')), '/* Addresses for AudioMaps. Made by tools/make_city.js.\n'
        + '   Map data (c) OpenStreetMap contributors, Open Database License. */\nAMAP.city.addresses = ' + JSON.stringify(rows) + ';\n');
    console.log(rows.length, 'addresses');
}
console.log(vOut.length, 'stops', eOut.length, 'blocks', total - eOut.length, 'blocks dropped as unconnected; widest merged intersection', (widest * 5280).toFixed(0), 'ft');
console.log('outer rings', rings.map(r => len(r).toFixed(1)).join(' '));
for (const l of lines) console.log(l.name, l.closed ? 'closed' : 'open', len(l.pts).toFixed(1), 'mi', l.pts.length, 'pts', l.pts[0], l.pts.at(-1));
const show = n => vOut.filter(v => v.names.includes(n)).sort((a, b) => a.p[0] - b.p[0] || a.p[1] - b.p[1]).map(v => v.names.filter(x => x !== n).join('+') + '@' + v.p.map(q => q.toFixed(2)));
for (const n of city.show) console.log(n, '->', show(n).join(' | '));
