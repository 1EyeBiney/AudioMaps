// Rebuilds map_data_uk.js from source_data/uk-counties.json. Run: node tools/make_uk.js
// Source: Office for National Statistics, Counties and Unitary Authorities (December 2024), ultra generalised.
// Smaller councils are merged into the familiar ceremonial counties of England. Elsewhere, council areas are kept.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const feats = JSON.parse(fs.readFileSync(path.join(root, 'source_data', 'uk-counties.json'), 'utf8')).features;
const COUNTY = {
    'Tyne and Wear': 'Newcastle upon Tyne|North Tyneside|South Tyneside|Sunderland|Gateshead',
    'County Durham': 'County Durham|Darlington|Hartlepool|Stockton-on-Tees',
    'North Yorkshire': 'North Yorkshire|York|Middlesbrough|Redcar and Cleveland',
    'East Riding of Yorkshire': 'East Riding of Yorkshire|Kingston upon Hull, City of',
    'South Yorkshire': 'Barnsley|Doncaster|Rotherham|Sheffield',
    'West Yorkshire': 'Bradford|Calderdale|Kirklees|Leeds|Wakefield',
    'Greater Manchester': 'Bolton|Bury|Manchester|Oldham|Rochdale|Salford|Stockport|Tameside|Trafford|Wigan',
    'Merseyside': 'Knowsley|Liverpool|St. Helens|Sefton|Wirral',
    'Cheshire': 'Cheshire East|Cheshire West and Chester|Halton|Warrington',
    'Lancashire': 'Lancashire|Blackburn with Darwen|Blackpool',
    'Cumbria': 'Cumberland|Westmorland and Furness',
    'Lincolnshire': 'Lincolnshire|North Lincolnshire|North East Lincolnshire',
    'Derbyshire': 'Derbyshire|Derby', 'Nottinghamshire': 'Nottinghamshire|Nottingham',
    'Leicestershire': 'Leicestershire|Leicester', 'Staffordshire': 'Staffordshire|Stoke-on-Trent',
    'Shropshire': 'Shropshire|Telford and Wrekin', 'Herefordshire': 'Herefordshire, County of',
    'West Midlands': 'Birmingham|Coventry|Dudley|Sandwell|Solihull|Walsall|Wolverhampton',
    'Northamptonshire': 'North Northamptonshire|West Northamptonshire',
    'Cambridgeshire': 'Cambridgeshire|Peterborough', 'Bedfordshire': 'Bedford|Central Bedfordshire|Luton',
    'Buckinghamshire': 'Buckinghamshire|Milton Keynes', 'Essex': 'Essex|Southend-on-Sea|Thurrock', 'Kent': 'Kent|Medway',
    'Berkshire': 'Bracknell Forest|West Berkshire|Reading|Slough|Windsor and Maidenhead|Wokingham',
    'East Sussex': 'East Sussex|Brighton and Hove', 'Hampshire': 'Hampshire|Portsmouth|Southampton',
    'Dorset': 'Dorset|Bournemouth, Christchurch and Poole', 'Devon': 'Devon|Plymouth|Torbay',
    'Cornwall': 'Cornwall|Isles of Scilly', 'Somerset': 'Somerset|Bath and North East Somerset|North Somerset',
    'Bristol': 'Bristol, City of', 'Gloucestershire': 'Gloucestershire|South Gloucestershire', 'Wiltshire': 'Wiltshire|Swindon',
    'Western Isles': 'Na h-Eileanan Siar', 'Edinburgh': 'City of Edinburgh', 'Glasgow': 'Glasgow City',
    'Aberdeen': 'Aberdeen City', 'Dundee': 'Dundee City', 'Orkney': 'Orkney Islands', 'Shetland': 'Shetland Islands',
    'Anglesey': 'Isle of Anglesey',
};
const county = new Map(Object.entries(COUNTY).flatMap(([c, l]) => l.split('|').map(n => [n, c])));
const known = new Set(feats.map(f => f.properties.CTYUA24NM));
for (const n of county.keys()) if (!known.has(n)) throw new Error('No such council: ' + n);
const NATION = { E: 'England', S: 'Scotland', W: 'Wales', N: 'Northern Ireland' };
const code = f => f.properties.CTYUA24CD;
// Greater London includes the City of London.
const countyOf = f => code(f).startsWith('E09') ? 'Greater London' : county.get(f.properties.CTYUA24NM) || f.properties.CTYUA24NM;

// Merging: a border drawn by two members of the same group is internal, so it cancels out.
function merge(members) {
    const next = new Map(), id = p => p.join();
    const segs = new Map(), add = (k, n) => segs.set(k, (segs.get(k) || 0) + n);
    for (const f of members) for (const poly of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
        for (const r of poly) for (let i = 1; i < r.length; i++) {
            const a = id(r[i - 1]), b = id(r[i]);
            if (a === b) continue;
            if (segs.get(b + '|' + a) > 0) add(b + '|' + a, -1); else add(a + '|' + b, 1);
        }
    for (const [s, n] of segs) for (let k = 0; k < n; k++) { const [a, b] = s.split('|'); next.set(a, (next.get(a) || []).concat(b)); }
    const rings = [];
    for (const start of next.keys()) while (next.get(start).length) {
        const ring = []; let p = start;
        while (next.get(p) && next.get(p).length) { ring.push(p); p = next.get(p).pop(); if (p === start) break; }
        if (p !== start) throw new Error('Open border');
        rings.push(ring.map(q => q.split(',').map(n => +(+n).toFixed(4))));
    }
    return rings.filter(r => r.length > 3);
}
const group = by => { const g = new Map(); feats.forEach(f => g.set(by(f), (g.get(by(f)) || []).concat(f))); return g; };
const regions = by => [...group(by)].map(([name, m]) => ({ name, rings: merge(m) })).sort((a, b) => a.name.localeCompare(b.name, 'en'));
const nations = regions(f => NATION[code(f)[0]]), counties = regions(countyOf);
// The whole-country sketch follows mainland Great Britain.
const outline = merge(feats).sort((a, b) => b.length - a.length)[0];
fs.writeFileSync(path.join(root, 'map_data_uk.js'), `/* map_data_uk.js - AudioMaps. Made by tools/make_uk.js; do not edit by hand.
   Source: Office for National Statistics licensed under the Open Government Licence v3.0.
   Contains OS data (c) Crown copyright and database right 2024. Points are [longitude, latitude]. */
globalThis.AMAP = globalThis.AMAP || {};
AMAP.maps = AMAP.maps || [];
(() => {
    const outline = ${JSON.stringify(outline)}, outsideName = 'the sea';
    // A rough area just beyond Northern Ireland's land border.
    const abroad = [{ name: 'the Republic of Ireland', rings: [[[-7.25, 55.06], [-7.25, 54.75], [-6.6, 54.5], [-6.27, 54.12], [-6.27, 53.5], [-9, 53.5], [-9, 55.06]]] }];
    AMAP.maps.push({ name: 'UK nations', title: 'the United Kingdom', unit: 'nation', plural: 'nations', outsideName, abroad, outline,
        regions: ${JSON.stringify(nations)} });
    AMAP.maps.push({ name: 'UK counties', title: 'the United Kingdom', pace: 25, unit: 'county', plural: 'counties', outsideName, abroad, outline,
        aside: ['Shetland'], regions: ${JSON.stringify(counties)} });
})();
`);
console.log(nations.map(n => n.name + ' ' + n.rings.length).join(', '));
console.log(counties.length, 'counties:', counties.map(c => c.name).join(', '));
