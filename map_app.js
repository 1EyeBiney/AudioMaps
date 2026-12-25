/* map_app.js - AudioMaps: keyboard control and speech. The country view sits above the zoomed-in border view. */
AMAP.app = (() => {
    const G = AMAP.geo, A = AMAP.audio, $ = id => document.getElementById(id);
    const built = [];
    let C, shapes;                                    // the current country and its regions
    const STEPS = [1, 2, 5, 10, 25, 50];
    const st = { shape: null, mode: 'country', home: 0, s: 0, dir: 1, ll: null, here: 0, step: 4,
                 said: {}, last: '', lastMove: 0, timer: null, pauses: true, waiting: [] };

    const nameOf = i => i === -1 ? C.map.outsideName : i < -1 ? C.map.abroad[-2 - i].name : shapes[i].name;
    const cap = t => t[0].toUpperCase() + t.slice(1);
    const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
    const miles = n => { const m = Math.round(n); return m < 1 ? 'less than 1 mile' : `${m} mile${m === 1 ? '' : 's'}`; };
    const xy = () => st.mode === 'trace' ? G.at(st.shape, st.s) : st.shape.toXY(st.ll);
    const ear = p => G.ear(st.shape, p);

    function say(text, repeat = text) {
        st.last = repeat;                                    // what R repeats
        $('readout').textContent = repeat;
        $('live').textContent = '';
        clearTimeout(st.timer);
        st.timer = setTimeout(() => { $('live').textContent = text; }, 30);
    }

    // Stops everything planned: sounds, and speech waiting its turn.
    function hush() { A.stop(); st.waiting.forEach(clearTimeout); st.waiting = []; }
    const later = (sec, fn) => st.waiting.push(setTimeout(fn, sec * 1000));

    // Plays a junction's sound, then each neighbor's name from just beyond the junction on its own side,
    // after a note that is higher or lower than the junction for north or south. Without recordings the screen reader names them instead. Returns the time it all takes.
    function playJunction(j, p, when = 0) {
        const names = j.meets.map(m => cap(nameOf(m.id)));
        const recorded = names.every(n => A.clips[n]);
        A.junction(...ear(p), when);
        let t = when + 0.55;
        j.meets.forEach((m, i) => {
            const [x, y] = G.beyond(st.shape, p, m.dir);
            A.tone(220 * Math.pow(4, (y + 1) / 2), 'sine', 0.12, 0.3, x, t);
            t += 0.16;
            if (recorded) t += A.name(names[i], x, t) + 0.18;
        });
        if (!recorded) {
            later(when + 0.5, () => say(list(names) + '.'));
            t += 0.7 + names.join(', ').length * 0.06;       // a guess at how long a screen reader needs
        }
        return { end: t, recorded, names };
    }

    function place(p) {
        const v = p[1] / (st.shape.height / 2), h = p[0] / (st.shape.width / 2);
        const ns = v > 1 / 3 ? 'north' : v < -1 / 3 ? 'south' : '', ew = h > 1 / 3 ? 'east' : h < -1 / 3 ? 'west' : '';
        return (ns + ew) || 'middle';
    }

    // ---------- The whole country from above ----------
    // Each direction uses its full range, so places are easy to tell apart by ear.
    const countryEar = p => [p[0] / (C.width / 2), p[1] / (C.height / 2)];
    const spotEar = i => countryEar(C.spots[i]);
    function region(i) {
        const [x, y] = C.spots[i], v = y / (C.height / 2), h = x / (C.width / 2);
        const ns = v > 1 / 3 ? 'north' : v < -1 / 3 ? 'south' : '', ew = h > 1 / 3 ? 'east' : h < -1 / 3 ? 'west' : '';
        if (Math.abs(v) > 1.05 || Math.abs(h) > 1.05) return `far to the ${ns}${ew}, outside the main map`;
        return ns || ew ? `in the ${ns}${ew}` : 'in the middle';
    }
    function showCountry(i, from = null) {
        st.mode = 'country';
        st.home = i;
        $('state').value = i;
        A.spot(...spotEar(i), ...(from === null ? [0, 0] : spotEar(from)));
        say(`${shapes[i].name}, ${region(i)}.`);
    }
    function moveCountry(dx, dy) {
        const deg = dx ? (dx > 0 ? 90 : 270) : (dy > 0 ? 0 : 180), i = G.toward(C, st.home, deg);
        if (i < 0) { A.finish(); return say(`Nothing farther ${G.compass(deg)}.`); }
        showCountry(i, st.home);
    }
    function surroundings() {
        const near = G.neighbors(C, st.home), name = shapes[st.home].name;
        near.list.forEach((n, i) => {
            const a = n.dir * Math.PI / 180;
            A.tone(A.pitch(Math.cos(a)), 'triangle', 0.2, 0.35, Math.sin(a), i * 0.22);
        });
        const edge = !near.list.length || near.open.length === 8 ? 'all around' : `to the ${list(near.open)}`;
        const open = near.open.length ? ` ${cap(C.map.outsideName)} ${edge}.` : '';
        if (!near.list.length) return say(`${name} touches no other ${C.map.plural}.${open}`);
        say(`Around ${name}, clockwise from the north: ` +
            `${near.list.map(n => `${nameOf(n.id)}, ${G.compass(n.dir)}`).join('; ')}.${open}`);
    }
    function countryOutline() {
        const pts = C.map.outline.map(C.toXY), n = 80, cum = [0];
        pts.push(pts[0]);
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        for (let k = 0, i = 1; k <= n; k++) {
            const s = cum[cum.length - 1] * k / n;
            while (i < cum.length - 1 && cum[i] < s) i++;
            const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
            A.border(...countryEar([0, 1].map(d => pts[i - 1][d] + (pts[i][d] - pts[i - 1][d]) * t)), k * 0.1);
        }
    }
    function loadCountry(k) {
        A.stop(); hush();
        C = built[k] = built[k] || G.country(AMAP.maps[k]);
        shapes = C.shapes;
        $('state').replaceChildren(...shapes.map((sh, i) => new Option(sh.name, i)));
        $('unit').textContent = cap(C.map.unit);
        selectState(0);
        st.mode = 'country';
    }

    function traceInfo() {
        return { head: G.compass(G.heading(st.shape, st.s, st.dir, STEPS[st.step])),
                 across: nameOf(G.across(shapes, st.shape, st.s, st.dir)) };
    }

    function moveTrace(dir, toCorner) {
        const turned = dir !== st.dir;
        const from = G.heading(st.shape, st.s, dir, STEPS[st.step]);
        st.dir = dir;
        const step = toCorner ? Infinity : STEPS[st.step];
        const d = Math.min(step, G.toCorner(st.shape, st.s, dir));
        st.s = G.advance(st.shape, st.s, dir, step);
        const p = ear(xy()), info = traceInfo(), out = [];
        const junction = G.junctionAt(st.shape, st.s);
        if (junction) {
            const back = G.heading(st.shape, st.s, -dir, STEPS[st.step]) + 180;
            const t = G.turn(back, G.heading(st.shape, st.s, dir, STEPS[st.step]));
            if (Math.abs(t) >= 30) out.push(`Turn ${t > 0 ? 'right' : 'left'}, heading ${info.head}`);
            else if (turned || info.head !== st.said.head) out.push(`Heading ${info.head}`);
            if (toCorner) out.unshift(`${miles(d)} ${G.compass(from)}`);
            st.said = info;
            const names = junction.meets.map(m => nameOf(m.id)), order = dir > 0 ? names : names.slice().reverse();
            const full = [`Junction: ${list(order)}`, ...out].join('. ') + '.';
            // Let the recorded names finish before the screen reader adds the rest.
            if (st.pauses && names.every(n => A.clips[cap(n)])) {
                const { end } = playJunction(dir > 0 ? junction : { ...junction, meets: junction.meets.slice().reverse() }, xy());
                $('readout').textContent = full;
                if (out.length) later(end, () => say(out.join('. ') + '.', full));
                st.last = full;
                return;
            }
            A.junction(...p);
            return say(full);
        }
        if (G.isCorner(st.shape, st.s)) {
            A.corner(...p);
            const back = G.heading(st.shape, st.s, -dir, STEPS[st.step]) + 180;
            const t = G.turn(back, G.heading(st.shape, st.s, dir, STEPS[st.step]));
            out.push(`${place(xy())} corner`, `Turn ${t > 0 ? 'right' : 'left'}, heading ${info.head}`);
        } else {
            A.border(...p);
            if (turned || info.head !== st.said.head) out.push(`Heading ${info.head}`);
        }
        if (info.across !== st.said.across) out.push(`Across the line: ${info.across}`);
        if (toCorner) out.unshift(`${miles(d)} ${G.compass(from)}`);
        st.said = info;
        if (out.length) say(out.map(t => t[0].toUpperCase() + t.slice(1)).join('. ') + '.');
    }

    function moveRoam(dx, dy) {
        const here = st.shape.toXY(st.ll), n = STEPS[st.step];
        const ll = st.shape.toLL([here[0] + dx * n, here[1] + dy * n]);
        const now = G.regionAt(shapes, ll);
        // A 150 mile margin lets you wander outside the map, but not get lost out there.
        if (now < 0) {
            const p = st.shape.toXY(ll);
            if (Math.abs(p[0]) > st.shape.width / 2 + 150 || Math.abs(p[1]) > st.shape.height / 2 + 150) {
                A.finish();
                return say('Edge of the map.');
            }
        }
        st.ll = ll;
        if (now === st.here) return (now < 0 ? A.outside : A.inside).apply(A, ear(xy()));
        A.cross(dx);
        const left = st.here;
        st.here = now;
        if (now < 0) return say(`Left ${nameOf(left)}. Now in ${nameOf(-1)}.`);
        st.shape = G.zoom(C, now);                       // sound now describes the new state
        st.home = now;
        $('state').value = now;
        say(`Entered ${nameOf(now)}, ${place(xy())} part.`);
    }

    function setMode(mode) {
        if (mode === 'roam') {
            st.ll = st.shape.toLL(G.beside(st.shape, st.s, -1));
            // At a sharp corner the nudge inward can miss, so use the middle instead.
            if (G.regionAt(shapes, st.ll) !== st.home) st.ll = st.shape.toLL(st.shape.mid);
            st.mode = 'roam';
            st.here = G.regionAt(shapes, st.ll);
            say(`Roam mode. Arrow keys move ${miles(STEPS[st.step])}. You are in the ${place(xy())} part of ${st.shape.name}.`);
        } else {
            // Trace whichever piece of land is closest, such as Michigan's Upper Peninsula.
            const p = st.shape.toXY(st.ll);
            let best = Infinity;
            for (let k = 0; k < shapes[st.home].pieces; k++) {
                const sh = G.zoom(C, st.home, k);
                const s = G.nearest(sh, p), q = G.at(sh, s), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
                if (d < best) { best = d; st.shape = sh; st.s = s; }
            }
            st.mode = 'trace';
            st.said = traceInfo();
            say(`Trace mode, ${st.shape.name}, ${place(xy())} border. Heading ${st.said.head}. Across the line: ${st.said.across}.`);
        }
    }

    // Picks the largest step that still gives a dozen or so steps across the shape.
    function fitStep() {
        st.step = 0;
        STEPS.forEach((n, i) => { if (n <= st.shape.size / 10) st.step = i; });
    }

    function selectState(i, piece = 0) {
        st.shape = G.zoom(C, i, piece);
        st.home = i;
        fitStep();
        st.mode = 'trace';
        st.s = 0; st.dir = 1; st.here = i;
        st.ll = st.shape.toLL(st.shape.mid);
        st.said = traceInfo();
    }

    function intro() {
        const sh = st.shape;
        say(`${sh.name}. About ${Math.round(sh.width)} miles wide and ${Math.round(sh.height)} miles tall, ` +
            `with ${sh.corners.length + sh.junctions.length} main corners and junctions. ` +
            (sh.pieces > 1 ? `It has ${sh.pieces} separate pieces of land. You are on piece ${sh.piece + 1}, and K moves to the next. ` : '') +
            `You are on the ${place(xy())} border. ` +
            `Right arrow traces clockwise, heading ${st.said.head}. Step size ${miles(STEPS[st.step])}. P plays the outline, N names what surrounds it, and Escape zooms back out.`);
    }

    function where() {
        if (st.mode === 'country') { A.spot(...spotEar(st.home)); return say(`${shapes[st.home].name}, ${region(st.home)} of ${C.map.title}.`); }
        const p = xy();
        if (st.mode === 'trace') {
            const i = traceInfo();
            say(`${st.shape.name}, ${place(p)} border, ${Math.round(100 * st.s / st.shape.length)} percent of the way around clockwise. ` +
                `Heading ${i.head}. Next corner or junction in ${miles(G.toCorner(st.shape, st.s, st.dir))}. Across the line: ${i.across}.`);
        } else if (st.here < 0) {
            say(`In ${nameOf(-1)}, ${miles(Math.hypot(p[0], p[1]))} ${G.compass(G.bearing([0, 0], p))} of the middle of ${st.shape.name}.`);
        } else say(`${st.shape.name}, ${place(p)} part.`);
    }

    function look() {
        if (st.mode === 'roam' && st.here < 0) return where();
        const p = st.mode === 'trace' ? G.beside(st.shape, st.s, -1, 0.5) : xy();
        const v = [[0, 1], [1, 0], [0, -1], [-1, 0]];
        say(G.rays(st.shape, p).map((d, i) => {
            const dir = ['North', 'East', 'South', 'West'][i];
            const past = Math.min(2, st.shape.size / 100);     // ignore slivers thinner than this
            for (const m of d) {
                const q = [p[0] + v[i][0] * (m + past), p[1] + v[i][1] * (m + past)];
                const there = G.regionAt(shapes, st.shape.toLL(q));
                if (there !== st.home) return `${dir}: ${miles(m)}, then ${nameOf(there)}`;
            }
            return `${dir}: no border found`;
        }).join('. ') + '.');
    }

    // Whole outline clockwise from the northwest, with a faint tick at bends. It moves at a steady pace, about
    // 100 miles a second in the US, so bigger places take longer: 6 seconds at least and 30 at most, plus a
    // pause wherever the neighbor changes.
    function outline() {
        const sh = st.shape, gap = 0.1, n = Math.round(Math.max(6, Math.min(30, sh.length / (C.map.pace || 100))) / gap);
        const special = [...sh.corners.map(s => ({ s, bend: true })), ...sh.junctions.map(j => ({ s: j.s, j }))];
        const pts = Array.from({ length: n + 1 }, (_, i) => ({ s: i * sh.length / n }))
            .filter(q => !special.some(c => Math.abs(c.s - q.s) < sh.length / n / 2)).concat(special).sort((a, b) => a.s - b.s);
        let paused = 0;
        for (const q of pts) {
            const p = G.at(sh, q.s === sh.length ? 0 : q.s), when = q.s / (sh.length / n) * gap + paused;
            if (q.j && st.pauses) paused += playJunction(q.j, p, when + 0.15).end + 0.2 - when;
            else if (q.j) A.junction(...ear(p), when);
            else (q.bend ? A.bend : A.border).call(A, ...ear(p), when);
        }
        later(n * gap + paused + 0.3, () => A.finish());
    }

    const COUNTRY_HELP = () => `Country map. Arrow keys move to the next ${C.map.unit} north, south, east or west. S and Shift S go through them by name. ` +
        `P zooms in so you can walk the border. N, what surrounds this ${C.map.unit}. O plays the outline of the whole country. W, where am I. ` +
        `H switches HRTF. R repeats. Escape goes to the ${C.map.unit} list.`;
    const HELP = 'Zoomed in. Trace mode: Right and Left arrows follow the border, Down and Up jump to the next or previous corner or junction. ' +
        'Roam mode: arrows move north, south, east and west. M switches mode. P plays the outline, stopping where neighbors change. J turns those stops on or off. W, where am I. ' +
        'L, look around. N, what surrounds it. K, next island or separate piece of land. Minus and Equals change step size. S and Shift S move to the next or previous one by name. Home, back to the start. ' +
        'H switches HRTF. R repeats. Escape zooms back out to the whole country.';

    const ARROWS = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

    function onKey(e) {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        const arrow = ARROWS[e.key];
        if (arrow) {
            e.preventDefault();
            const now = performance.now();
            if (e.repeat && now - st.lastMove < 110) return;     // holding a key moves steadily
            st.lastMove = now;
            hush();
            if (st.mode === 'country') return e.repeat ? undefined : moveCountry(...arrow);
            if (st.mode === 'roam') return moveRoam(...arrow);
            return arrow[0] ? moveTrace(arrow[0], false) : moveTrace(-arrow[1], true);
        }
        const next = d => G.mod(st.home + d, shapes.length);
        const common = {
            w: where, n: surroundings,
            r: () => say(st.last),
            h: () => { A.hrtf = !A.hrtf; say(A.hrtf ? 'HRTF on. Use headphones.' : 'HRTF off. Plain stereo.'); },
        };
        const act = (st.mode === 'country' ? {
            ...common,
            p: () => { selectState(st.home); intro(); },
            o: countryOutline,
            s: () => showCountry(next(e.shiftKey ? -1 : 1)),
            '?': () => say(COUNTRY_HELP()),
            escape: () => $('state').focus(),
        } : {
            ...common,
            m: () => setMode(st.mode === 'trace' ? 'roam' : 'trace'),
            p: outline, l: look,
            s: () => {
                const i = next(e.shiftKey ? -1 : 1);
                $('state').value = i; selectState(i); intro();
            },
            k: () => {
                if (st.shape.pieces < 2) return say(`${st.shape.name} is one piece of land.`);
                selectState(st.home, G.mod(st.shape.piece + (e.shiftKey ? -1 : 1), st.shape.pieces));
                intro();
            },
            j: () => { st.pauses = !st.pauses; say(st.pauses ? 'Junction pauses on.' : 'Junction pauses off. P plays straight through.'); },
            '-': () => setStep(-1), '=': () => setStep(1), '+': () => setStep(1),
            home: () => {
                if (st.mode === 'trace') { st.s = 0; st.dir = 1; st.said = traceInfo(); }
                else { st.ll = st.shape.toLL(st.shape.mid); st.here = G.regionAt(shapes, st.ll); }
                where();
            },
            '?': () => say(HELP),
            escape: () => showCountry(st.home),
        })[e.key.toLowerCase()];
        if (!act) return;
        e.preventDefault();
        if (e.repeat) return;
        hush();
        act();
    }

    function setStep(d) {
        st.step = Math.max(0, Math.min(STEPS.length - 1, st.step + d));
        say(`Step size ${miles(STEPS[st.step])}.`);
    }

    function init() {
        AMAP.maps.forEach((m, k) => $('country').add(new Option(m.name, k)));
        loadCountry(0);
        $('country').addEventListener('change', () => loadCountry(+$('country').value));
        // Moving through the list plays where each place sits. The screen reader already says its name.
        $('state').addEventListener('change', () => {
            A.init(); hush();
            st.mode = 'country';
            st.home = +$('state').value;
            A.spot(...spotEar(st.home));
        });
        $('open').addEventListener('click', () => {
            A.init(); hush();
            $('map').focus();
            const i = +$('state').value;
            showCountry(i);
            say(`${cap(C.map.title)}, from above. ${shapes[i].name}, ${region(i)}. Arrow keys move between ${C.map.plural}. P zooms in. Question mark for keys.`);
        });
        $('map').addEventListener('keydown', onKey);
    }
    init();
    return { st, get country() { return C; } };
})();
