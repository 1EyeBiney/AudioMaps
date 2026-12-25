// Writes the recording script for a city's landmarks, and a list matching each name to its clip.
// Run: node tools/list_landmarks.js london
// London keeps only the best-known places: stations, and sights that have their own Wikipedia article.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const CITY = { indianapolis: 'city_data.js', london: 'city_data_london.js', louisville: 'city_data_louisville.js' };
const city = process.argv[2]; require(path.join(root, CITY[city]));
let names = AMAP.city.places.map(p => p.name);
if (city === 'london') {
    const known = new Set();
    for (const e of JSON.parse(fs.readFileSync(path.join(root, 'source_data/london-central.json'), 'utf8')).elements) {
        const t = e.tags; if (!t || (e.nodes && !e.center)) continue;
        if (t.railway === 'station') known.add(/station/i.test(t.name) ? t.name : t.name + ' station');
        else if ((t.amenity === 'place_of_worship' && /Cathedral|Abbey/.test(t.name)) || (t.wikipedia && (/^(attraction|museum|gallery)$/.test(t.tourism) || t.leisure === 'park' || /^(theatre|hospital|marketplace)$/.test(t.amenity)))) known.add(t.name);
    }
    // Famous places the Wikipedia test misses, and small commercial galleries it lets in.
    for (const n of ['Big Ben', 'The Cenotaph', "Nelson's Column", 'Piccadilly Circus', 'Covent Garden Market', 'Temple Church', 'Admiralty Arch', 'White Tower', 'Tower Bridge', 'Bank of England Museum', 'Old Royal Naval College']) known.add(n);
    for (const n of ['Dr. Johnsons House', 'Imitate Modern', 'Kallos Gallery', 'Ronchini', 'Unit London', "Messum's", 'Topolski Century', 'The Fine Art Society', 'Novello', 'Friary Court']) known.delete(n);
    names = names.filter(n => known.has(n));
}
if (city === 'louisville') names = names.filter(n => !/^(Wren|The Quad|Mezzanine Gallery|Gallery 27|California Open Leisure Space|Aegon Plaza)$/.test(n));
if (city === 'indianapolis') names = names.filter(n => !/^LITEBox/.test(n));
// What to say, where it differs from how the map spells it.
const SAY = { 'Pheonix Theater': 'Phoenix Theater', 'Everwise Ampitheater': 'Everwise Amphitheater', 'NCAA Hall of Champions': 'N C double A Hall of Champions',
    'The Arbor Garden at IUPUI': 'The Arbor Garden at I U P U I', 'Central Library - Indianapolis Marion-County Public Library': 'Central Library',
    'Roots 101 African American Museum': 'Roots one oh one African American Museum', 'Life Saving Station #10': 'Life Saving Station number 10', 'L&N Federal Credit Union Stadium': 'L and N Federal Credit Union Stadium',
    'KFC Yum! Center': 'K F C Yum Center', 'Studio Arts/HPES Building/Thrust Theater': 'Thrust Theater', 'Family Health Centers – Portland Site': 'Family Health Centers, Portland Site' };
const spoken = n => SAY[n] || n.replace(/\bSt\.? (?=[A-Z])/g, 'Saint ').replace(/\bDr\.? (?=[A-Z])/g, 'Doctor ').replace(/ & /g, ' and ').replace(/ - /g, ', ')
    .replace(/\b(IU|LD|SL|IT|ASME|BT|HMS|BFI)\b/g, m => m.split('').join(' '));
const slug = n => n.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const map = {}; let cost = 0;
for (const n of names) { let k = slug(n); while (Object.values(map).some(q => q.id === k)) k += '_b'; map[n] = { id: k, say: spoken(n) }; cost += spoken(n).length + 1; }
fs.writeFileSync(path.join(root, `voice/scripts/${city}_landmarks.json`), JSON.stringify(map, null, 1));
fs.writeFileSync(path.join(root, `voice/scripts/${city}_landmarks.txt`), `@project: audiomaps_${city}\n@section: 1\n@cast: casts/vger.json\n@defaults: takes=1 keep=pick model=eleven_v3 stability=0.8\n\n`
    + Object.values(map).map(q => `[VGER] {id=${q.id}} ${q.say}.`).join('\n\n') + '\n');
console.log(city, names.length, 'names,', cost, 'credits for one take');
