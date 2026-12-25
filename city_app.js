/* city_app.js - AudioMaps: walk downtown, follow a route, or trace the big picture of a city. */
AMAP.cityApp = (() => {
    const C = AMAP.cityGeo, A = AMAP.audio, D = AMAP.city, I = D.info, $ = id => document.getElementById(id);
    const net = C.network(D.verts, D.edges);
    const lines = D.lines.map(l => ({ ...l, ...C.track(l.pts, l.closed) }));
    const START = net.nearest(I.start);
    const NEAR = I.near || 0.4, finds = [];
    const STEPS = [0.25, 0.5, 1, 2];
    const st = { mode: 'walk', v: START, came: null, pick: -1, legs: [], i: 0, goal: '', goalAt: null,
                 origin: null, dest: null, centre: D.verts[START].p, line: 0, s: 0, dir: 1, step: 2, head: '', last: '', lastMove: 0, timer: null, from: 'walk' };

    // ---------- Words ----------
    function say(text, wait = 0) {
        st.last = text;
        $('readout').textContent = text;
        $('live').textContent = '';
        clearTimeout(st.timer);
        st.timer = setTimeout(() => { $('live').textContent = text; }, 30 + wait * 1000);
    }
    const cap = t => t[0].toUpperCase() + t.slice(1);
    const far = mi => mi < 0.19 ? `${Math.max(10, Math.round(mi * 528) * 10)} feet` : `${mi.toFixed(1)} mile${mi.toFixed(1) === '1.0' ? '' : 's'}`;
    const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
    const fromHub = p => C.dist([0, 0], p) < 0.06 ? I.beside
        : `${far(C.dist([0, 0], p))} ${C.compass(C.bearing([0, 0], p))} of ${I.hub}`;
    function corner(v) {
        const n = D.verts[v].names;
        return n.length > 1 ? list(n) : `${D.verts[v].edge ? 'the edge of this map' : net.exits[v].length > 1 ? 'a junction' : 'a dead end'} on ${n[0]}`;
    }
    const crossing = (v, street) => {
        const n = D.verts[v].names.filter(x => x !== street);
        if (n.length) return list(n);
        return D.verts[v].edge ? 'Edge of this map' : net.exits[v].length > 1 ? `Fork in ${street}` : 'Dead end';
    };

    // ---------- Sounds ----------
    const rad = deg => deg * Math.PI / 180;
    // Plays streets in order as one movement. Each piece sounds like its own kind of street.
    const back = x => ({ ...x, pts: x.pts.slice().reverse(), mid: 1 - x.mid });
    function streetSound(xs, earOf, most = 16, gap = 0.07) {
        const tracks = xs.map(x => C.track(x.pts)), all = tracks.reduce((t, k) => t + k.length, 0);
        const n = Math.max(3, Math.min(most, Math.round(all / 0.03)));
        for (let i = 0, j = 0, before = 0; i <= n; i++) {
            const s = all * i / n;
            while (j < xs.length - 1 && s > before + tracks[j].length) before += tracks[j++].length;
            const [px, py] = earOf(tracks[j].at(s - before));
            A.street(xs[j].k, px, py, i * gap);
            if (xs[j].over && Math.abs(s - before - xs[j].mid * tracks[j].length) < Math.max(0.09, all / n)) A.water(px, i * gap);
        }
        return n * gap + 0.2;
    }
    // Free walking happens in a window about half a mile wide that stays still while you move around in it.
    // Reaching its edge puts you back in the middle.
    const WINDOW = 0.3;
    const walkEar = p => [(p[0] - st.centre[0]) / WINDOW, (p[1] - st.centre[1]) / WINDOW];
    const settle = () => { st.centre = D.verts[st.v].p; };
    function walkSound(x) {
        const wait = streetSound([x], walkEar);
        const [px, py] = walkEar(D.verts[x.to].p);
        if (Math.max(Math.abs(px), Math.abs(py)) <= 0.7) return { wait, note: '' };
        settle();
        A.tone(440, 'sine', 0.12, 0.2, px, wait); A.tone(440, 'sine', 0.2, 0.2, 0, wait + 0.14);     // slides to the middle
        return { wait: wait + 0.4, note: ' Back to the middle.' };
    }
    // One tick per street, set off from where you are toward where it leads.
    const hereEar = () => (st.mode === 'route' ? routeEar : walkEar)(D.verts[st.v].p);
    function exitTick(x, when, gain) {
        const [px, py] = hereEar(), a = rad(x.dir);
        A.tone(220 * Math.pow(4, (py + 0.35 * Math.cos(a) + 1) / 2), x.k === 1 ? 'sine' : 'square', 0.05, x.k === 1 ? gain * 2 : gain, px + 0.35 * Math.sin(a), when);
    }
    const exitSounds = when => net.exits[st.v].forEach((x, i) => exitTick(x, when + i * 0.12, 0.1));
    function lineSound(kind, x, y, when = 0) {
        if (kind === 'road') return A.border(x, y, when);
        if (kind === 'river') {                              // two soft, slightly detuned tones ripple
            A.tone(A.pitch(y), 'sine', 0.22, 0.25, x, when);
            return A.tone(A.pitch(y) * 1.03, 'sine', 0.22, 0.25, x, when);
        }
        A.tone(A.pitch(y), 'square', 0.08, 0.12, x, when);
    }
    // Plays any set of points as one sketch, scaled to fill the ears.
    function sketch(pts, half, mid, kind, seconds = 5) {
        const tr = C.track(pts), n = Math.max(8, Math.round(seconds / 0.1));
        for (let i = 0; i <= n; i++) {
            const p = tr.at(i === n && tr.closed ? 0 : tr.length * i / n);
            lineSound(kind, (p[0] - mid[0]) / half, (p[1] - mid[1]) / half, i * 0.1);
        }
        A.tone(100, 'triangle', 0.2, 0.4, 0, n * 0.1 + 0.25);
    }
    function frame(pts) {
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const [a, b, c, d] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        return [Math.max(b - a, d - c, 0.05) / 2, [(a + b) / 2, (c + d) / 2]];
    }

    // ---------- Walking ----------
    function walk(x, note = '') {
        const same = st.came && st.came.name === x.name;
        st.v = x.to; st.came = x; st.pick = -1;
        const { wait, note: middle } = walkSound(x);
        exitSounds(wait);
        say(`${note}${same ? '' : `On ${x.name}. `}${cap(crossing(st.v, x.name))}. ${x.over ? `Over the ${x.over}. ` : ''}${cap(far(x.len))}.${middle}`);
    }
    function walkToward(deg) {
        // Staying on the same street wins when it goes roughly the right way.
        const x = (st.came && net.toward(st.v, deg, 30, st.came.name)) || net.toward(st.v, deg);
        if (!x) { A.finish(); return say(`No street ${C.compass(deg)}.`); }
        walk(x);
    }
    function straight() {
        if (!st.came) return say('Press an arrow key first. Space then keeps you going the same way.');
        const x = net.toward(st.v, st.came.arrive, 50, st.came.name) || net.toward(st.v, st.came.arrive, 40);
        if (!x) { A.finish(); return say(`You can't go straight here. ${exitWords()}`); }
        walk(x);
    }
    const exitWords = () => net.exits[st.v].map(x =>
        `${cap(C.compass(x.dir))}: ${x.name}, ${far(x.len)} to ${crossing(x.to, x.name)}`).join('. ') + '.';
    function cycle(d) {
        const all = net.exits[st.v];
        st.pick = st.pick < 0 ? (d > 0 ? 0 : all.length - 1) : C.mod(st.pick + d, all.length);
        const x = all[st.pick];
        exitTick(x, 0, 0.2);
        say(`${x.name}, ${C.compass(x.dir)}. Enter to walk it.`);
    }
    function streetSketch() {
        const name = st.came ? st.came.name : D.verts[st.v].names[0];
        // Follow the street both ways from here, then play it west to east or south to north.
        const reach = first => {
            const pts = [], seen = new Set([st.v]);
            for (let x = first; x && !seen.has(x.to); x = net.toward(x.to, x.arrive, 60, name)) { seen.add(x.to); pts.push(...x.pts.slice(1)); }
            return pts;
        };
        const ends = net.exits[st.v].filter(x => x.name === name);
        let pts = [...(ends[1] ? reach(ends[1]) : []).reverse(), D.verts[st.v].p, ...(ends[0] ? reach(ends[0]) : [])];
        const a = pts[0], b = pts[pts.length - 1];
        if (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? b[0] < a[0] : b[1] < a[1]) pts.reverse();
        sketch(pts, ...frame(D.verts.map(v => v.p)), 'road', 3);
    }

    // ---------- Landmarks ----------
    const closest = p => D.places.map(q => ({ ...q, d: C.dist(p, q.p) })).sort((a, b) => a.d - b.d);
    // Landmarks are heard around you, with you in the middle: a note, higher for north, then the name if it has been
    // recorded. The screen reader gives the distances, after the names when there are any.
    function landmarks() {
        const p = D.verts[st.v].p, near = closest(p).filter(q => q.d < NEAR).slice(0, 5);
        if (!near.length) return say(`No landmarks within ${NEAR} miles.`);
        const spoken = near.some(q => A.clips[q.name]);
        let t = 0;
        near.forEach(q => {
            const x = (q.p[0] - p[0]) / (q.d || 1), y = (q.p[1] - p[1]) / (q.d || 1);
            A.tone(A.pitch(y), 'sine', 0.2, 0.3, x, t);
            t += 0.22;
            if (spoken) t += A.name(q.name, x, t) + 0.1;
        });
        say(near.map(q => `${q.name}, ${far(q.d)} ${C.compass(C.bearing(p, q.p))}`).join('. ') + '.', spoken ? t : 0);
    }

    // ---------- Routes ----------
    const total = legs => legs.reduce((s, x) => s + x.len, 0);
    const turns = i => i > 0 && i < st.legs.length && C.isTurn(st.legs[i - 1], st.legs[i]);
    function nextTurn(i) { let j = i + 1; while (j < st.legs.length && !turns(j)) j++; return j; }
    function turnWords(i) {
        const a = st.legs[i - 1], b = st.legs[i], t = C.turn(a.arrive, b.dir), side = t > 0 ? 'right' : 'left';
        const how = Math.abs(t) < 25 ? 'Continue' : Math.abs(t) < 50 ? `Bear ${side}` : Math.abs(t) > 130 ? `Turn sharply ${side}` : `Turn ${side}`;
        return `${how} onto ${b.name}, heading ${C.compass(b.dir)}, for ${far(total(st.legs.slice(i, nextTurn(i))))}`;
    }
    const arrival = () => {
        const p = D.verts[st.legs.length ? st.legs[st.legs.length - 1].to : st.v].p;
        if (!st.goalAt) return `Arrived at ${st.goal}`;
        return `End of the route. ${st.goal} is ${far(C.dist(p, st.goalAt))} ${C.compass(C.bearing(p, st.goalAt))} of here`;
    };
    function resolve(value) {
        if (value === 'here') return { v: st.v, name: corner(st.v), p: null };
        const i = +value.slice(1);
        if (value[0] === 'x') return { v: finds[i].v, name: finds[i].label, p: finds[i].p };
        return value[0] === 'v' ? { v: i, name: corner(i), p: null }
            : { v: net.start(D.places[i].p), name: D.places[i].name, p: D.places[i].p };
    }
    function startRoute() {
        const a = resolve($('from').value), b = resolve($('to').value);
        const legs = net.route(a.v, b.v);
        if (legs && !legs.length) return begin('walk', () => { st.v = a.v; st.came = null; settle(); say(`Both places are at the same corner, ${corner(a.v)}.`); });
        Object.assign(st, { legs, i: 0, goal: b.name, goalAt: b.p, v: a.v, came: null,
            origin: { name: a.name, p: a.p || D.verts[a.v].p }, dest: { name: b.name, p: b.p || D.verts[b.v].p } });
        st.frame = routeFrame();
        begin('route', () => {
            const n = legs.filter((_, i) => turns(i)).length;
            say(`Route from ${a.name} to ${b.name}. ${far(total(legs))}, ${n === 1 ? '1 turn' : `${n} turns`}. ` +
                `Begin at ${corner(a.v)}. Go ${C.compass(legs[0].dir)} on ${legs[0].name} for ${far(total(legs.slice(0, nextTurn(0))))}. ` +
                'Right arrow follows the route. Down arrow jumps to the next turn. P plays the whole route.');
        });
    }
    // The whole route keeps one fixed scale, so each leg starts where the last one ended. It fills the middle
    // three quarters, the same as P, which leaves room to hear a turn lead away from its corner.
    const routePts = legs => legs.flatMap((x, i) => i ? x.pts.slice(1) : x.pts);
    const routeFrame = () => { const [half, mid] = frame(routePts(st.legs)); return [half / 0.75, mid]; };
    const routeEar = p => { const [half, mid] = st.frame; return [(p[0] - mid[0]) / half, (p[1] - mid[1]) / half]; };
    // Three quick pips that set off from the corner along the new street.
    function turnSound(p, deg, when) {
        const [x, y] = routeEar(p);
        [0, 0.2, 0.4].forEach((r, i) => A.tone(220 * Math.pow(4, (y + r * Math.cos(rad(deg)) + 1) / 2), 'square', 0.05, 0.16,
            x + r * Math.sin(rad(deg)), when + i * 0.09));
    }
    function routeTo(i, d, jump) {
        if (i < 0 || i > st.legs.length) { A.finish(); return say(d > 0 ? arrival() + '.' : 'Start of the route.'); }
        const walked = Math.abs(total(st.legs.slice(0, i)) - total(st.legs.slice(0, st.i)));
        const x = d > 0 ? st.legs[i - 1] : st.legs[i];
        const passed = st.legs.slice(Math.min(i, st.i), Math.max(i, st.i)), over = passed.find(q => q.over);
        const wait = streetSound(d > 0 ? passed : passed.map(back).reverse(), routeEar);
        st.i = i;
        st.v = i < st.legs.length ? net.nearest(st.legs[i].pts[0]) : st.legs[i - 1].to;
        if (i === st.legs.length) { const [end] = routeEar(D.verts[st.v].p); A.tone(660, 'sine', 0.15, 0.3, end, wait); A.tone(880, 'sine', 0.25, 0.3, end, wait + 0.15); return say(`${cap(far(walked))}. ${arrival()}.`); }
        if (i === 0) return say(`Start of the route, ${corner(st.v)}.`);
        const dist = (jump ? `${cap(far(walked))}. ` : '') + (over ? `Over the ${over.over}. ` : '');
        if (turns(i)) {
            const b = st.legs[i];
            turnSound(D.verts[st.v].p, b.dir, wait);
            return say(`${dist}${turnWords(i)}.`);
        }
        say(`${dist}${cap(crossing(st.v, st.legs[i].name))}. ${cap(far(x.len))}.`);
    }
    function routeKeys(dx, dy) {
        if (dx) return routeTo(st.i + dx, dx, false);
        if (dy < 0) return st.i >= st.legs.length ? routeTo(st.i + 1, 1) : routeTo(nextTurn(st.i), 1, true);
        let j = st.i - 1;
        while (j > 0 && !turns(j)) j--;
        routeTo(j, -1, true);
    }

    // ---------- Big picture ----------
    const [half, mid] = frame(lines[0].pts);
    const ear = p => [(p[0] - mid[0]) / half, (p[1] - mid[1]) / half];
    lines.forEach(l => {
        l.meets = lines.filter(m => m !== l).flatMap(m => {
            const runs = l.kind === 'road' && m.kind === 'road' ? C.shared(l, m) : [];
            const cross = C.crossings(l, m).filter((s, i, all) => (i === 0 || s - all[i - 1] >= 1) &&
                !runs.some(r => s > r[0] - 0.8 && s < r[1] + 0.8));
            return [...cross.map(s => ({ s, name: m.name })),
                // At the ends of a shared stretch you join or leave the other road, depending on direction.
                ...runs.flatMap(r => [{ s: r[0], name: m.name, joins: 1 }, { s: r[1], name: m.name, joins: -1 }])];
        }).sort((a, b) => a.s - b.s).reduce((all, m) => {       // one stop for things that meet at the same place
            const last = all[all.length - 1];
            if (last && m.s - last.s < 0.15) last.items.push(m); else all.push({ s: m.s, items: [m] });
            return all;
        }, []);
    });
    const lineHead = () => { const l = lines[st.line];
        const a = l.at(st.s), b = l.at(st.s + st.dir * Math.max(0.5, STEPS[st.step])); return C.dist(a, b) < 1e-6 ? st.head : C.compass(C.bearing(a, b)); };
    const meetWords = (m, dir) => [['Meets', 0], ['Joins', dir], ['Leaves', -dir]]
        .map(([word, j]) => [word, [...new Set(m.items.filter(x => (x.joins || 0) === j).map(x => x.name))]])
        .filter(([, names]) => names.length).map(([word, names]) => `${word} ${list(names)}`).join('. ');
    function pickLine(i) {
        st.line = i; st.s = 0; st.dir = 1; st.head = lineHead();
        const l = lines[i], p = l.at(0);
        say(`${l.name}. ${Math.round(l.length)} miles${l.closed ? ' around' : ' on this map'}. You are ${fromHub(p)}. ` +
            `Right arrow heads ${st.head}. P plays the whole line.`);
    }
    function moveLine(dir, jump) {
        const l = lines[st.line], out = [];
        const ahead = l.meets.map(m => ({ ...m, d: (m.s - st.s) * dir })).map(m => ({ ...m, d: l.closed ? C.mod(m.d, l.length) : m.d }))
            .filter(m => m.d > 1e-6).sort((a, b) => a.d - b.d)[0];
        const end = l.closed ? Infinity : dir > 0 ? l.length - st.s : st.s;
        if (end < 1e-6) { A.finish(); return say(`End of ${l.name} on this map.`); }
        if (jump && !ahead && l.closed) return say('Nothing crosses this line.');
        const d = Math.min(jump ? Infinity : STEPS[st.step], ahead ? ahead.d : Infinity, end);
        st.dir = dir; st.s = l.fix(st.s + dir * d);
        const p = l.at(st.s);
        lineSound(l.kind, ...ear(p));
        if (jump) out.push(`${d.toFixed(1)} miles`);
        if (ahead && Math.abs(d - ahead.d) < 1e-9) { A.tone(1800, 'square', 0.03, 0.12, ear(p)[0], 0.12); A.tone(1800, 'square', 0.03, 0.12, ear(p)[0], 0.19); out.push(`${meetWords(ahead, dir)}, ${fromHub(p)}`); }
        const head = lineHead();
        if (head !== st.head) out.push(`Heading ${head}`);
        st.head = head;
        if (d === end) out.push(`End of ${l.name} on this map`);
        if (out.length) say(out.join('. ') + '.');
    }

    // ---------- Keys ----------
    const HELP = {
        walk: 'Walking. Arrow keys go to the next corner north, south, east or west. Space keeps going straight. Comma and Period choose a street, ' +
            'and Enter walks it, which is how to take diagonals. L lists the streets here. N, nearby landmarks. W, where am I. P plays the street you are on. Home goes to ' + I.hub + '.',
        route: 'Following a route. Right and Left arrows move one corner forward or back. Down and Up jump to the next or previous turn. ' +
            'P plays the whole route. W, where am I. L lists the streets here. N, nearby landmarks. M leaves the route and lets you walk from here.',
        big: 'Big picture. S and Shift S change between ' + I.lineWords + '. Right and Left arrows follow the line. ' +
            'Down and Up jump to the next or previous place where it meets another line. P plays the line. W, where am I. Minus and Equals change step size.',
    };
    const COMMON = ' H switches HRTF. R repeats. Escape leaves the map.';
    function where() {
        if (st.mode === 'big') { const p = lines[st.line].at(st.s); return say(`${lines[st.line].name}, ${fromHub(p)}. Heading ${st.head}.`); }
        const p = D.verts[st.v].p, route = st.mode === 'route', i = st.i, last = route ? st.legs[i - 1] : st.came, next = route && st.legs[i];
        const off = q => C.dist(p, q.p) < 0.02 ? 'right here' : `${far(C.dist(p, q.p))} ${C.compass(C.bearing(p, q.p))}`;
        const facing = next ? next.dir : last ? last.arrive : null;
        const others = D.verts[st.v].names.filter(n => !last || n !== last.name);
        const out = [`${last ? `On ${last.name}, at` : 'At'} ${last && others.length ? list(others) : corner(st.v)}${facing === null ? '' : `, facing ${C.compass(facing)}`}`, cap(fromHub(p))];
        if (route) out.push(next ? `${cap(far(total(st.legs.slice(i))))} of the route left. Next, ${C.compass(next.dir)} on ${next.name}` : arrival());
        if (st.origin) out.push(`Start, ${st.origin.name}, is ${off(st.origin)}`);
        if (st.dest) out.push(`Destination, ${st.dest.name}, is ${off(st.dest)}`);
        say(out.join('. ') + '.');
    }
    function play() {
        if (st.mode === 'walk') return streetSketch();
        if (st.mode === 'big') { const l = lines[st.line]; return sketch(l.pts, half, mid, l.kind, 6); }
        const secs = Math.min(6, 2 + total(st.legs) * 2), end = streetSound(st.legs, routeEar, Math.round(secs / 0.1), 0.1);
        A.tone(100, 'triangle', 0.2, 0.4, 0, end + 0.1);
    }
    function home() {
        if (st.mode === 'big') return pickLine(st.line);
        if (st.mode === 'route') { st.i = 0; st.v = net.nearest(st.legs[0].pts[0]); return where(); }
        st.v = START; st.came = null; st.pick = -1; settle(); where();
    }
    const ARROWS = { ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 180], ArrowLeft: [-1, 0, 270], ArrowRight: [1, 0, 90] };

    function onKey(e) {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        const arrow = ARROWS[e.key], big = st.mode === 'big', streets = !big, walking = st.mode === 'walk';
        if (arrow) {
            e.preventDefault();
            const now = performance.now();
            if (e.repeat && (!big || now - st.lastMove < 130)) return;     // corners need one press each
            st.lastMove = now;
            A.stop();
            if (walking) return walkToward(arrow[2]);
            if (big) return arrow[0] ? moveLine(arrow[0], false) : moveLine(-arrow[1], true);
            return routeKeys(arrow[0], arrow[1]);
        }
        const act = {
            '?': () => say(HELP[st.mode] + COMMON),
            w: where, p: play, home,
            r: () => say(st.last),
            h: () => { A.hrtf = !A.hrtf; say(A.hrtf ? 'HRTF on. Use headphones.' : 'HRTF off. Plain stereo.'); },
            escape: () => $(st.from).focus(),
            ...(streets && { l: () => { exitSounds(0); say(exitWords()); }, n: landmarks }),
            ...(walking && { ' ': straight, ',': () => cycle(-1), '.': () => cycle(1),
                enter: () => st.pick < 0 ? say('Choose a street first with Comma or Period.') : walk(net.exits[st.v][st.pick]) }),
            ...(st.mode === 'route' && { m: () => { st.mode = 'walk'; st.came = null; settle(); st.pick = -1; say(`Walking freely from ${corner(st.v)}.`); } }),
            ...(big && { s: () => pickLine(C.mod(st.line + (e.shiftKey ? -1 : 1), lines.length)),
                '-': () => setStep(-1), '=': () => setStep(1), '+': () => setStep(1) }),
        }[e.key.toLowerCase()];
        if (!act) return;
        e.preventDefault();
        if (e.repeat) return;
        A.stop();
        act();
    }
    function setStep(d) {
        st.step = Math.max(0, Math.min(STEPS.length - 1, st.step + d));
        say(`Step size ${STEPS[st.step]} mile${STEPS[st.step] === 1 ? '' : 's'}.`);
    }

    function begin(mode, speak) {
        A.init(); A.stop();
        st.mode = mode;
        st.pick = -1;
        $('map').focus();
        speak();
    }
    function fill(select, here) {
        if (here) select.add(new Option('Where I am on the map', 'here'));
        const group = (label, items) => {
            const g = document.createElement('optgroup'); g.label = label;
            items.forEach(([t, v]) => g.append(new Option(t, v)));
            select.append(g);
        };
        group('Landmarks', D.places.map((p, i) => [p.name, 'p' + i]));
        if (I.corners !== false) group('Corners', D.verts.map((v, i) => [v, i]).filter(([v]) => v.names.length > 1)
            // List each corner under every street name, so typing any of them finds it.
            .flatMap(([v, i]) => v.names.map(n => [`${n} at ${list(v.names.filter(m => m !== n))}`, 'v' + i]))
            .sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true })));
    }
    fill($('from'), true); fill($('to'), false);
    // ---------- Search ----------
    const search = C.finder(net, D.places, D.addresses);
    let results = [];
    function find() {
        const text = $('find').value.trim(), box = $('found');
        if (!text) { $('find').focus(); return say('Type an address, street, corner or landmark first.'); }
        const { note, found } = search(text);
        results = found;
        box.replaceChildren(...found.map((e, i) => new Option(e.label, i)));
        $('matches').hidden = !found.length;
        if (!found.length) { $('find').focus(); return say(`${note} Nothing found for ${text}. Try just the street name.`.trim()); }
        box.selectedIndex = 0;
        box.focus();
        say(`${note} ${found.length === 1 ? '1 match' : `${found.length === 30 ? 'First 30' : found.length} matches`}. ${found[0].label}.`.trim());
    }
    // Adds the chosen match to the From or To list and selects it.
    function use(id, word) {
        const e = results[$('found').selectedIndex];
        if (!e) return;
        let i = finds.indexOf(e);
        if (i < 0) i = finds.push(e) - 1;
        for (const s of ['from', 'to']) if (![...$(s).options].some(o => o.value === 'x' + i)) $(s).prepend(new Option(e.label, 'x' + i));
        $(id).value = 'x' + i;
        say(`${word} is now ${e.label}.`);
    }
    $('search').addEventListener('submit', e => { e.preventDefault(); find(); });
    $('usefrom').addEventListener('click', () => use('from', 'From'));
    $('useto').addEventListener('click', () => use('to', 'To'));
    $('usewalk').addEventListener('click', () => {
        const e = results[$('found').selectedIndex];
        if (!e) return;
        st.from = 'find';
        begin('walk', () => { st.v = e.v; st.came = null; settle();
            Object.assign(st, { origin: { name: e.label, p: e.p || D.verts[e.v].p }, dest: null });
            const p = D.verts[e.v].p, off = e.p ? C.dist(p, e.p) : 0;
            say(`You are at ${corner(e.v)}${off > 0.004 ? `. ${e.label} is ${far(off)} ${C.compass(C.bearing(p, e.p))} of here` : ''}. ${exitWords()}`); });
    });
    $('map').addEventListener('keydown', onKey);
    $('walk').addEventListener('click', () => { st.from = 'walk'; begin('walk', () => { st.came = null; settle();
        st.origin = st.origin || { name: st.v === START ? I.hub : corner(st.v), p: D.verts[st.v].p };
        say(`${I.title}. You are at ${corner(st.v)}, ${fromHub(D.verts[st.v].p)}. ${exitWords()} Press question mark for keys.`); }); });
    $('big').addEventListener('click', () => { st.from = 'big'; begin('big', () => pickLine(st.line)); });
    $('go').addEventListener('click', () => { st.from = 'go'; startRoute(); });
    return { st, net, lines };
})();
