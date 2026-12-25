/* city_geo.js - AudioMaps: street network, routes and lines. No sound or page access, so Node can test it.
   Units are miles east (x) and north (y) of the city's hub. */
globalThis.AMAP = globalThis.AMAP || {};

AMAP.cityGeo = (() => {
    const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mod = (a, n) => ((a % n) + n) % n;
    const bearing = (a, b) => mod(Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI, 360);
    const turn = (from, to) => mod(to - from + 180, 360) - 180;           // positive = right
    const NAMES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
    const compass = deg => NAMES[Math.round(mod(deg, 360) / 45) % 8];

    // A line you can move along by distance.
    function track(pts, closed = false) {
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
        const length = cum[cum.length - 1];
        const fix = s => closed ? mod(s, length) : Math.max(0, Math.min(length, s));
        const at = s => {
            s = fix(s);
            let i = 1;
            while (i < cum.length - 1 && cum[i] < s) i++;
            const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), a = pts[i - 1], b = pts[i];
            return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        };
        return { pts, cum, length, closed, fix, at };
    }

    // Where line a crosses line b, as distances along a.
    function crossings(a, b) {
        const out = [];
        for (let i = 1; i < a.pts.length; i++) for (let j = 1; j < b.pts.length; j++) {
            const [p, q, r, s] = [a.pts[i - 1], a.pts[i], b.pts[j - 1], b.pts[j]];
            const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
            if (Math.abs(d) < 1e-12) continue;
            const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d;
            const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
            if (t >= 0 && t < 1 && u >= 0 && u < 1) out.push(a.cum[i - 1] + t * (a.cum[i] - a.cum[i - 1]));
        }
        return out.sort((x, y) => x - y);
    }

    // Stretches of a that run along b, such as two interstates sharing the same road.
    function shared(a, b, near = 0.05, least = 0.7) {
        const gap = 0.1, n = Math.floor(a.length / gap), runs = [];
        const off = p => { let d = Infinity;
            for (let j = 1; j < b.pts.length; j++) {
                const [r, s] = [b.pts[j - 1], b.pts[j]], l = dist(r, s) ** 2 || 1;
                const t = Math.max(0, Math.min(1, ((p[0] - r[0]) * (s[0] - r[0]) + (p[1] - r[1]) * (s[1] - r[1])) / l));
                d = Math.min(d, dist(p, [r[0] + (s[0] - r[0]) * t, r[1] + (s[1] - r[1]) * t]));
            }
            return d; };
        for (let i = 0; i <= n; i++) {
            if (off(a.at(i * gap)) > near) continue;
            const last = runs[runs.length - 1];
            if (last && i * gap - last[1] < 0.6) last[1] = i * gap; else runs.push([i * gap, i * gap]);
        }
        return runs.filter(r => r[1] - r[0] >= least);
    }

    function network(verts, edges) {
        const exits = verts.map(() => []);
        const add = (v, to, e, pts) => {
            const tr = track(pts), look = Math.min(0.03, tr.length / 2);
            exits[v].push({ to, name: e.name, k: e.k || 2, over: e.over, mid: v === e.a ? e.mid : 1 - e.mid, len: e.len, pts, dir: bearing(pts[0], tr.at(look)),
                            arrive: bearing(tr.at(tr.length - look), pts[pts.length - 1]) });
        };
        edges.forEach(e => { add(e.a, e.b, e, e.pts); add(e.b, e.a, e, e.pts.slice().reverse()); });
        exits.forEach(x => x.sort((a, b) => a.dir - b.dir));

        // The exit closest to a compass bearing, within a tolerance.
        const toward = (v, deg, within = 45, name = null) => exits[v]
            .filter(x => Math.abs(turn(deg, x.dir)) <= within && (!name || x.name === name))
            .sort((a, b) => Math.abs(turn(deg, a.dir)) - Math.abs(turn(deg, b.dir)))[0];
        const nearest = p => verts.reduce((best, v, i) => dist(v.p, p) < dist(verts[best].p, p) ? i : best, 0);

        // Where to begin for a landmark: the closest corner, unless that is a cut-off alley and a proper one is nearly as close.
        // "Proper" means joined to the main network by mapped streets and paths, not by a guessed link.
        let solid = []; const placed = new Set();
        verts.forEach((_, i) => { if (placed.has(i)) return;
            const g = new Set([i]); for (const u of g) exits[u].forEach(x => { if (x.name !== 'Connecting path') g.add(x.to); });
            g.forEach(u => placed.add(u)); if (g.size > solid.length) solid = [...g]; });
        const start = p => { const any = nearest(p), best = solid.reduce((b, i) => dist(verts[i].p, p) < dist(verts[b].p, p) ? i : b, solid[0]);
            return dist(verts[best].p, p) - dist(verts[any].p, p) < 0.06 ? best : any; };

        // Shortest route by distance, with a small charge per turn so simple routes win ties.
        function route(a, b) {
            if (a === b) return [];
            const best = new Map(), queue = [{ v: a, cost: 0, path: null, x: null }];
            while (queue.length) {
                let k = 0;
                for (let i = 1; i < queue.length; i++) if (queue[i].cost < queue[k].cost) k = i;
                const cur = queue.splice(k, 1)[0];
                if (cur.v === b) {
                    const legs = [];
                    for (let c = cur; c.x; c = c.path) legs.unshift(c.x);
                    return legs;
                }
                if (cur.x) { if (best.get(cur.x) <= cur.cost && best.get(cur.x) !== cur.cost) continue; }
                for (const x of exits[cur.v]) {
                    if (x.to === (cur.path ? cur.path.v : -1) && cur.x) continue;       // no U-turns
                    const cost = cur.cost + x.len + (cur.x && isTurn(cur.x, x) ? 0.02 : 0);
                    if (cost < (best.has(x) ? best.get(x) : Infinity)) {
                        best.set(x, cost);
                        queue.push({ v: x.to, cost, path: cur, x });
                    }
                }
            }
            return null;
        }
        return { verts, exits, toward, nearest, start, route };
    }
    // ---------- Typed search ----------
    const SHORT = { rd: 'road', ave: 'avenue', av: 'avenue', sq: 'square', ln: 'lane', blvd: 'boulevard', dr: 'drive', ct: 'court', pl: 'place', saint: 'st', first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th',
        sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th' };
    const words = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/&/g, ' and ').split(/[^a-z0-9]+/)
        .filter(w => w && !['and', 'at', 'the', 'near', 'corner', 'of'].includes(w)).map(w => SHORT[w] || w);
    const number = t => /^\d+[a-z]?$/.test(t);
    // Finds landmarks, streets, corners, addresses and postcodes. Each match has a label, the corner to start
    // from, and the exact spot when it is not a corner. The note says what was left out to get a match.
    function finder(net, places, addresses = []) {
        const verts = net.verts, on = new Map();
        verts.forEach((v, i) => v.names.forEach(n => { if (!on.has(n)) on.set(n, []); on.get(n).push(i); }));
        const closest = (ids, p) => ids.reduce((b, i) => dist(verts[i].p, p) < dist(verts[b].p, p) ? i : b, ids[0]);
        const by = (kind, label, v, p, extra = {}) => ({ kind, label, v, p, w: words(label), ...extra });
        const list = places.map(q => by(0, q.name, net.start(q.p), q.p));
        for (const [n, ids] of on) {
            const mid = [0, 1].map(k => ids.reduce((s, i) => s + verts[i].p[k], 0) / ids.length);
            list.push(by(1, n, closest(ids, mid), null, { label: `${n}, near the middle of the street` , w: words(n) }));
        }
        verts.forEach((v, i) => { if (v.names.length > 1) list.push(by(2, v.names.length === 2 ? v.names.join(' and ') : `${v.names.slice(0, -1).join(', ')} and ${v.names.at(-1)}`, i, null)); });
        const homes = addresses.map(([street, no, code, name, x, y, full = street]) => ({ kind: 3, label: `${no} ${full}${name && name !== `${no} ${full}` ? `, ${name}` : ''}${code ? `, ${code}` : ''}`,
            p: [x, y], street, no: words(no), code: code.replace(/ /g, '').toLowerCase(), w: words(`${full} ${name}`) }));
        // An address starts from the closest corner on its own street when there is one nearby.
        const settle = h => { if (h.v === undefined) { const any = net.start(h.p), own = on.has(h.street) ? closest(on.get(h.street), h.p) : any;
            h.v = dist(verts[own].p, h.p) < 0.15 ? own : any; } return h; };
        // "St" can be Saint or Street.
        const fits = (ws, q) => q.every((t, i) => ws.some(w => t === 'st' ? w === 'st' || (i > 0 && w === 'street') : w.startsWith(t)));
        const inside = (no, t) => no.includes(t) || (no.length === 2 && +no[0] <= +t && +t <= +no[1] && (+t - +no[0]) % 2 === 0);
        function match(q) {
            const nums = q.filter(number), rest = q.filter(t => !number(t)), full = q.join(' ');
            const hits = list.filter(e => fits(e.w, q));
            if (nums.length === 1 && rest.length) hits.push(...homes.filter(h => inside(h.no, nums[0]) && fits(h.w, rest)));
            else if (!nums.length) hits.push(...homes.filter(h => h.w.length && fits(h.w, rest) && !fits(words(h.street), rest)));
            const rank = e => (e.kind === 3 && nums.length ? (e.no.join() === nums[0] ? 0 : 1) : e.w.join(' ') === full ? 0 : e.w.join(' ').startsWith(full) ? 1 : 2);
            return hits.map(e => [rank(e), e]).sort((a, b) => a[0] - b[0] || a[1].kind - b[1].kind || a[1].label.length - b[1].label.length).map(e => e[1]);
        }
        return text => {
            const post = text.match(/\b([a-z]{1,2}\d[a-z\d]?)\s*(\d[a-z]{2})\b/i);
            // A US ZIP code covers far too many addresses to list, so it only backs up a street or a house number.
            const zip = !post && homes.some(h => /^\d{5}$/.test(h.code)) && text.match(/\b\d{5}(-\d{4})?\s*$/);
            let q = words(post || zip ? text.replace((post || zip)[0], ' ') : text), note = '', found = [];
            if (zip && !q.length) return { note: 'A ZIP code covers too many addresses to list. Type a street or a house number too.', found };
            if (post) {
                const code = (post[1] + post[2]).toLowerCase(), all = homes.filter(h => h.code === code), num = q.find(number);
                const exact = num ? all.filter(h => inside(h.no, num)) : [];
                found = exact.length ? exact : !q.length || all.length ? all : [];
                if (!all.length) note = `Postcode ${post[0].toUpperCase()} is not on this map.`;
            }
            if (!found.length && q.length) {
                found = match(q);
                // "700 Central Avenue, Louisville, KY": drop the city and state from the end.
                const short = q.slice();
                while (short.length > 1 && /^(louisville|ky|kentucky|jeffersonville|clarksville|indianapolis|london|in|indiana|uk|england)$/.test(short.at(-1))) short.pop();
                if (!found.length && short.length < q.length) { q = short; found = match(q); }
                const plain = q.filter(t => !/^(north|south|east|west|n|s|e|w|london|indianapolis|uk|england|in|indiana)$/.test(t));
                // "North Meridian Street" is Meridian Street here.
                if (found.length && plain.length < q.length) found = list.filter(e => e.kind === 1 && e.w.join(' ') === plain.join(' ') && !found.includes(e)).concat(found);
                if (!found.length && plain.length && plain.length < q.length) { found = match(plain); q = plain; }
                const nums = q.filter(number), rest = q.filter(t => !number(t));
                if (!found.length && nums.length && rest.length) {          // the street is here, but not that number
                    const n = parseInt(nums[0], 10), gap = h => Math.abs(parseInt(h.no[0], 10) - n) || 0;
                    found = homes.filter(h => fits(words(h.street), rest) && number(h.no[0] || '')).sort((a, b) => gap(a) - gap(b)).slice(0, 5).concat(match(rest).filter(e => e.kind === 1));
                    if (found.length) note = `Number ${nums[0]} is not on this map. These are the closest.`;
                }
            }
            const seen = new Set();
            return { note, found: found.filter(e => !seen.has(e.label) && seen.add(e.label)).slice(0, 30).map(settle) };
        };
    }

    const isTurn = (from, to) => from.name !== to.name || Math.abs(turn(from.arrive, to.dir)) >= 50;

    return { finder, track, crossings, shared, network, isTurn, dist, mod, bearing, turn, compass };
})();
