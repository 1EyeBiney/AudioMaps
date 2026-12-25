/* map_geo.js - AudioMaps: geometry only. No sound, no page access, so Node can test it.
   Distances are miles, x is east, y is north. Each shape is flattened around its own
   middle latitude, which keeps north straight up. */
globalThis.AMAP = globalThis.AMAP || {};

AMAP.geo = (() => {
    const MI = 69.05;               // miles per degree of latitude
    const NAMES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
    const mod = (a, n) => ((a % n) + n) % n;
    const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const bearing = (a, b) => mod(Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI, 360);
    // Where a zoomed shape's points are heard: left-right, then pitch. The outline keeps to the middle 60
    // percent of the left-right range, which leaves room for the neighbors to be heard outside it.
    const ear = (shape, p) => [0.6 * p[0] / shape.half, p[1] / shape.half];
    // Where a neighbor's name is heard: a step from the junction itself, toward that neighbor.
    function beyond(shape, p, dir) {
        const [x, y] = ear(shape, p), a = dir * Math.PI / 180;
        return [Math.max(-1, Math.min(1, x + 0.4 * Math.sin(a))), y + 0.4 * Math.cos(a)];
    }
    const compass = deg => NAMES[Math.round(mod(deg, 360) / 45) % 8];
    const turn = (from, to) => mod(to - from + 180, 360) - 180;   // positive = right

    function inRing(p, ring) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const a = ring[i], b = ring[j];
            if ((a[1] > p[1]) !== (b[1] > p[1]) &&
                p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
        }
        return inside;
    }

    const area = r => r.reduce((s, a, i) => {
        const b = r[(i + 1) % r.length];
        return s + a[0] * b[1] - b[0] * a[1];
    }, 0) / 2;                                                  // negative = clockwise

    // The balance point of a ring, a better "where is it" than the middle of its bounding box.
    function centroid(r) {
        let x = 0, y = 0, a = 0;
        r.forEach((p, i) => { const q = r[(i + 1) % r.length], c = p[0] * q[1] - q[0] * p[1];
            a += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; });
        return [x / (3 * a), y / (3 * a)];
    }

    // Douglas-Peucker: keeps only the points that matter to the overall shape.
    function simplify(pts, tol) {
        if (pts.length < 3) return pts;
        const a = pts[0], b = pts[pts.length - 1], len = dist(a, b);
        let worst = 0, at = 0;
        for (let i = 1; i < pts.length - 1; i++) {
            const p = pts[i];
            const d = len < 1e-9 ? dist(a, p)
                : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len;
            if (d > worst) { worst = d; at = i; }
        }
        if (worst <= tol) return [a, b];
        return simplify(pts.slice(0, at + 1), tol).slice(0, -1).concat(simplify(pts.slice(at), tol));
    }

    // A closed ring is split at its farthest point first, so both halves have a real baseline.
    function simplifyRing(closed, tol) {
        let far = 0;
        closed.forEach((p, i) => { if (dist(closed[0], p) > dist(closed[0], closed[far])) far = i; });
        return simplify(closed.slice(0, far + 1), tol).slice(0, -1).concat(simplify(closed.slice(far), tol));
    }

    function build(region, piece = 0) {
        const all = region.rings.flat();
        const lons = all.map(p => p[0]), lats = all.map(p => p[1]);
        const lon0 = (Math.min(...lons) + Math.max(...lons)) / 2;
        const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2;
        const kx = MI * Math.cos(lat0 * Math.PI / 180);
        const toXY = p => [(p[0] - lon0) * kx, (p[1] - lat0) * MI];
        const toLL = p => [p[0] / kx + lon0, p[1] / MI + lat0];

        const rings = region.rings.map(r => r.map(p => Object.assign(toXY(p), { key: p.join() })));
        // Pieces are the separate landmasses worth tracing, largest first.
        const bySize = rings.slice().sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
        const pieces = bySize.filter(q => Math.abs(area(q)) > 0.005 * Math.abs(area(bySize[0]))).slice(0, 10);
        let ring = pieces[piece].slice();
        if (area(ring) > 0) ring.reverse();
        // Start at the northwest-most point.
        let start = 0;
        ring.forEach((p, i) => { if (p[1] - p[0] > ring[start][1] - ring[start][0]) start = i; });
        ring = ring.slice(start).concat(ring.slice(0, start));

        const closed = ring.concat([ring[0]]);
        const cum = [0];
        for (let i = 1; i < closed.length; i++) cum.push(cum[i - 1] + dist(closed[i - 1], closed[i]));
        const width = (Math.max(...lons) - Math.min(...lons)) * kx;
        const height = (Math.max(...lats) - Math.min(...lats)) * MI;

        const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
        const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
        const main = simplifyRing(closed, 0.03 * size).slice(0, -1);
        const corners = main.filter((p, i) => {
            const before = main[mod(i - 1, main.length)], after = main[(i + 1) % main.length];
            return Math.abs(turn(bearing(before, p), bearing(p, after))) >= 30;
        }).map(p => cum[ring.indexOf(p)]);

        // A dependable interior point: the middle, or the roomiest spot if the middle is not inside.
        let mid = [0, 0];
        const inside = p => rings.filter(q => inRing(p, q)).length % 2 === 1;
        if (!inside(mid)) {
            let best = -1;
            for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
                const p = [(i / 12 - 1) * width / 2, (j / 12 - 1) * height / 2];
                if (!inside(p)) continue;
                const room = Math.min(...rings.flat().map(q => dist(p, q)));
                if (room > best) { best = room; mid = p; }
            }
        }

        return { name: region.name, region, piece, center: centroid(pieces[0]), pieces: pieces.length, size, mid, inside, toXY, toLL, rings, ring, closed, cum, corners, width, height,
                 length: cum[cum.length - 1], half: Math.max(width, height) / 2 };
    }

    // Point at a distance s along the border, clockwise from the start.
    function at(shape, s) {
        s = mod(s, shape.length);
        let i = 1;
        while (i < shape.cum.length - 1 && shape.cum[i] < s) i++;
        const a = shape.closed[i - 1], b = shape.closed[i];
        const t = (s - shape.cum[i - 1]) / ((shape.cum[i] - shape.cum[i - 1]) || 1);
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }

    const EPS = 1e-6;
    // Distance ahead to the next corner or junction in the direction of travel (dir is 1 or -1).
    function toCorner(shape, s, dir) {
        let best = Infinity;
        for (const c of shape.stops || shape.corners) {
            const d = mod((c - s) * dir, shape.length);
            if (d > EPS && d < shape.length - EPS) best = Math.min(best, d);
        }
        return best === Infinity ? shape.length : best;
    }
    const isCorner = (shape, s) => shape.corners.some(c => {
        const d = mod(c - s, shape.length);
        return d < EPS || d > shape.length - EPS;
    });
    // Moves along the border but never skips past a corner.
    const advance = (shape, s, dir, step) => mod(s + dir * Math.min(step, toCorner(shape, s, dir)), shape.length);
    const heading = (shape, s, dir, look) =>
        bearing(at(shape, s), at(shape, s + dir * Math.min(look, toCorner(shape, s, dir))));

    function nearest(shape, p) {
        let best = Infinity, s = 0;
        for (let i = 1; i < shape.closed.length; i++) {
            const a = shape.closed[i - 1], b = shape.closed[i], len = shape.cum[i] - shape.cum[i - 1];
            if (!len) continue;
            const t = Math.max(0, Math.min(1,
                ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len)));
            const d = dist(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
            if (d < best) { best = d; s = shape.cum[i - 1] + t * len; }
        }
        return mod(s, shape.length);
    }

    // Which region a place is in. Outside them all: -1 is open water, and -2, -3 and so on are other countries.
    function regionAt(shapes, ll) {
        const i = shapes.findIndex(sh => {
            const p = sh.toXY(ll);
            return Math.abs(p[0]) <= sh.width / 2 && Math.abs(p[1]) <= sh.height / 2 && sh.inside(p);
        });
        if (i >= 0) return i;
        const k = (shapes.abroad || []).findIndex(a => a.rings.some(r => inRing(ll, r)));
        return k < 0 ? -1 : -2 - k;
    }

    // A point just off the border: side 1 = outside, -1 = inside.
    function beside(shape, s, side, miles = 2) {
        const a = at(shape, s - 0.5), b = at(shape, s + 0.5), p = at(shape, s), len = dist(a, b) || 1;
        return [p[0] - side * miles * (b[1] - a[1]) / len, p[1] + side * miles * (b[0] - a[0]) / len];
    }
    // Which region lies across the border, looking slightly ahead in the travel direction.
    // Real borders wiggle, so step outward until the point is no longer in this region.
    function across(shapes, shape, s, dir) {
        const q = s + dir * Math.min(3, shape.size / 100, toCorner(shape, s, dir) / 2);
        for (const m of [0.5, 1, 2, 4, 8, 16]) {
            const i = regionAt(shapes, shape.toLL(beside(shape, q, 1, m)));
            if (i < 0 || shapes[i].name !== shape.name) return i;
        }
        return -1;
    }

    // Miles from p to every border crossing going north, east, south, west, nearest first.
    function rays(shape, p) {
        return [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([dx, dy]) => {
            const hits = [];
            for (const r of shape.rings) for (let i = 0; i < r.length; i++) {
                const a = r[i], b = r[(i + 1) % r.length];
                const u = dx ? 1 : 0, v = 1 - u;           // u: axis crossed, v: axis travelled
                if ((a[u] > p[u]) === (b[u] > p[u])) continue;
                const d = (a[v] + (b[v] - a[v]) * (p[u] - a[u]) / (b[u] - a[u]) - p[v]) * (dx + dy);
                if (d > 0) hits.push(d);
            }
            return hits.sort((a, b) => a - b);
        });
    }

    // The whole country from above: one flat frame holding every region's position.
    function country(map) {
        const shapes = map.regions.map(q => build(q));
        shapes.abroad = map.abroad;
        const main = map.regions.filter(q => !(map.aside || []).includes(q.name)).flatMap(q => q.rings.flat());
        const lons = main.map(p => p[0]), lats = main.map(p => p[1]);
        const range = v => v.reduce(([a, b], n) => [Math.min(a, n), Math.max(b, n)], [Infinity, -Infinity]);
        const [w, e] = range(lons), [so, no] = range(lats), lat0 = (so + no) / 2;
        const kx = MI * Math.cos(lat0 * Math.PI / 180);
        const toXY = p => [(p[0] - (w + e) / 2) * kx, (p[1] - lat0) * MI];
        const width = (e - w) * kx, height = (no - so) * MI;
        return { map, shapes, toXY, width, height,
                 spots: shapes.map(q => toXY(q.toLL(q.center))), around: [] };
    }

    // Which regions own each border point and each stretch between points. Neighbors share both exactly.
    function owners(c) {
        if (c.owned) return c.owned;
        const points = new Map(), edges = new Map();
        const put = (m, k, i) => { const v = m.get(k); if (!v) m.set(k, [i]); else if (!v.includes(i)) v.push(i); };
        c.map.regions.forEach((q, i) => q.rings.forEach(ring => ring.forEach((p, j) => {
            const a = p.join(), b = ring[(j + 1) % ring.length].join();
            put(points, a, i);
            put(edges, a < b ? a + '|' + b : b + '|' + a, i);
        })));
        return c.owned = { points, edges };
    }

    // A region ready to trace, with its junctions: the places where the neighbor across the border changes.
    // Each lists who meets there in the order you pass them, and which way each one lies.
    function zoom(c, i, piece = 0) {
        const cache = c.zoomed = c.zoomed || {}, id = i + '/' + piece;
        if (cache[id]) return cache[id];
        const sh = piece ? build(c.map.regions[i], piece) : c.shapes[i], { points, edges } = owners(c), pts = sh.closed;
        let runs = [];
        for (let j = 1; j < pts.length; j++) {
            const a = pts[j - 1].key, b = pts[j].key;
            const own = (edges.get(a < b ? a + '|' + b : b + '|' + a) || []).filter(x => x !== i);
            let who = own.length ? own[0] : -1;
            if (who < 0) {                                   // nobody shares it: look just outside
                const p = pts[j - 1], q = pts[j], len = dist(p, q) || 1, off = Math.min(2, sh.size / 50);
                who = Math.min(-1, regionAt(c.shapes, sh.toLL([(p[0] + q[0]) / 2 - off * (q[1] - p[1]) / len, (p[1] + q[1]) / 2 + off * (q[0] - p[0]) / len])));
            }
            const last = runs[runs.length - 1];
            if (last && last.who === who) last.end = sh.cum[j]; else runs.push({ who, start: sh.cum[j - 1], end: sh.cum[j] });
        }
        const join = () => {
            runs = runs.reduce((all, q) => {
                const last = all[all.length - 1];
                if (last && last.who === q.who) last.end = q.end; else all.push(q);
                return all;
            }, []);
            if (runs.length > 1 && runs[0].who === runs[runs.length - 1].who) runs[0].start = runs.pop().start - sh.length;
        };
        join();
        // River mouths and stray slivers are not worth a stop: absorb very short stretches, water more eagerly.
        for (;;) {
            const k = runs.findIndex(q => q.end - q.start < sh.size * (q.who === -1 ? 0.04 : 0.004));
            if (k < 0 || runs.length < 2) break;
            const gone = runs.splice(k, 1)[0];
            if (k > 0) runs[k - 1].end = gone.end; else runs[0].start = gone.start;
            join();
        }
        const junctions = runs.length < 2 ? [] : runs.map((after, k) => {
            const before = runs[mod(k - 1, runs.length)], s = mod(after.start, sh.length), here = at(sh, s);
            const near = q => Math.min(sh.size * 0.08, (q.end - q.start) / 2);
            // Travelling clockwise, the outside is always to the left.
            const nb = bearing(at(sh, s - near(before)), here) - 90, na = bearing(here, at(sh, s + near(after))) - 90;
            const bend = turn(nb, na), flat = Math.abs(bend) < 45;
            const vertex = pts.find(p => dist(p, here) < 1e-6);
            const extra = (vertex ? points.get(vertex.key) : []).filter(x => ![i, before.who, after.who].includes(x));
            return { s, meets: [{ id: before.who, dir: mod(flat ? nb - 45 : nb, 360) },
                ...extra.map(x => ({ id: x, dir: mod(nb + bend / 2, 360) })),
                { id: after.who, dir: mod(flat ? na + 45 : na, 360) }] };
        }).sort((a, b) => a.s - b.s);
        const apart = (a, b) => { const d = mod(a - b, sh.length); return Math.min(d, sh.length - d); };
        const corners = sh.corners.filter(q => !junctions.some(j => apart(q, j.s) < sh.size * 0.03));
        return cache[id] = { ...sh, corners, junctions, stops: [...corners, ...junctions.map(j => j.s)] };
    }
    const junctionAt = (shape, s) => (shape.junctions || []).find(j => {
        const d = mod(j.s - s, shape.length);
        return d < EPS || d > shape.length - EPS;
    });

    // Everything touching a region, clockwise from the north, plus the directions that are open edge.
    function neighbors(c, i) {
        if (c.around[i]) return c.around[i];
        const base = c.shapes[i], found = new Map(), open = {};
        let total = 0;
        for (let k = 0; k < base.pieces; k++) {
            const sh = k ? build(base.region, k) : base, n = 500;
            for (let j = 0; j < n; j++) {
                const s = j * sh.length / n, id = across(c.shapes, sh, s, 1), p = at(sh, s), w = sh.length / n;
                total += w;
                const dir = bearing(base.center, p);
                if (id === -1) { const d = compass(dir); open[d] = (open[d] || 0) + w; continue; }
                const f = found.get(id) || { id, hits: 0, x: 0, y: 0 };
                f.hits++; f.x += Math.sin(dir * Math.PI / 180); f.y += Math.cos(dir * Math.PI / 180);
                found.set(id, f);
            }
        }
        const list = [...found.values()].filter(f => f.hits > 1)
            .map(f => ({ id: f.id, dir: bearing([0, 0], [f.x, f.y]) })).sort((a, b) => mod(a.dir + 22.5, 360) - mod(b.dir + 22.5, 360));
        return c.around[i] = { list, open: NAMES.filter(d => open[d] > 0.05 * total) };
    }

    // The next region in a compass direction: a touching one if possible, otherwise the closest that way.
    function toward(c, i, deg) {
        const pick = ids => ids.filter(j => j !== i).map(j => {
            const off = Math.abs(turn(deg, bearing(c.spots[i], c.spots[j])));
            return { j, off, score: dist(c.spots[i], c.spots[j]) * (1 + off / 45) };
        }).filter(q => q.off <= (ids.length === c.shapes.length ? 60 : 50)).sort((a, b) => a.score - b.score)[0];
        const best = pick(neighbors(c, i).list.map(n => n.id).filter(j => j >= 0)) || pick(c.shapes.map((_, j) => j));
        return best ? best.j : -1;
    }

    return { ear, beyond, country, zoom, junctionAt, neighbors, toward, build, at, toCorner, isCorner, advance, heading, nearest, regionAt, beside, across,
             rays, compass, turn, bearing, mod };
})();
