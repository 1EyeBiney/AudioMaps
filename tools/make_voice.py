"""Turns the V-Ger recordings in voice/renders into voice_us.js, voice_uk.js and one file per city.
Run: python tools/make_voice.py, or python tools/make_voice.py london for one city
Uses the middle take by length unless PICK names one, trims silence, and evens out loudness. The clips are stored inside the
script so the page works when opened straight from the folder."""
import base64, json, math, re, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
root = Path(__file__).resolve().parent.parent
slug = lambda n: re.sub('[^a-z]+', '_', n.lower())
US = "['Water','Canada','Mexico',...AMAP.maps[0].regions.map(r=>r.name)]"
UK = "[...new Set(AMAP.maps.slice(1).flatMap(m=>[...m.regions.map(r=>r.name),m.outsideName,...(m.abroad||[]).map(a=>a.name)]))]"
# Takes chosen with a speech check, which heard the others less clearly.
PICK = {'maine': 3, 'blaenau_gwent': 2, 'buckinghamshire': 2, 'caerphilly': 3, 'clackmannanshire': 2, 'cumbria': 2,
        'derry_city_and_strabane': 2, 'fermanagh_and_omagh': 3, 'fife': 3, 'gwynedd': 2, 'herefordshire': 1,
        'nottinghamshire': 2, 'powys': 3, 'surrey': 1, 'torfaen': 3, 'wiltshire': 3, 'worcestershire': 2}
# Landmarks recorded again (scripts/*_redo.txt), with the take that the speech check heard best.
REDO = {'crispus_attucks_museum': 1, 'ensign_graham_edward_martin_park': 1, 'indyfringe_theatre': 2, 'bank_station': 2, 'bfi_imax': 1,
        'borough_market': 1, 'borough_station': 2, 'southwark_playhouse_borough': 2, 'hunterian_museum': 2, 'shrek_s_adventure': 2,
        'tabard_gardens': 1, 'the_cenotaph': 1, 'the_courtauld_gallery': 1, 'brown_forman_theatre': 1}
TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02'

def pcm(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-af', f'{TRIM},areverse,{TRIM},areverse', '-ac', '1',
                          '-ar', '44100', '-f', 's16le', '-'], capture_output=True, check=True).stdout
    return struct.unpack(f'<{len(raw) // 2}h', raw)

def clip(project, name, k=None):
    k = k or slug(name)
    files = sorted((root / f'voice/renders/{project}/section_1/{k}_vger').glob('*_take_*.mp3'))
    if k in PICK: files = [f for f in files if f.stem.endswith(f'_take_{PICK[k]}')]
    if k in REDO: files = [root / f'voice/renders/{project}/section_2/{k}_vger/{k}_vger_take_{REDO[k]}.mp3']
    takes = sorted(map(pcm, files), key=len)
    x = takes[len(takes) // 2]
    rms = math.sqrt(sum(v * v for v in x) / len(x)); peak = max(map(abs, x))
    g = min(4600 / rms, 30000 / peak)
    raw = struct.pack(f'<{len(x)}h', *(int(v * g) for v in x))
    mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 's16le', '-ar', '44100', '-ac', '1', '-i', '-', '-b:a', '64k', '-f', 'mp3', '-'],
                         input=raw, capture_output=True, check=True).stdout
    return name, base64.b64encode(mp3).decode(), len(x) / 44100

def save(code, clips):
    (root / f'voice_{code}.js').write_text(f"/* voice_{code}.js - AudioMaps: place names in V-Ger's voice. Made by tools/make_voice.py. */\n"
        'globalThis.AMAP = globalThis.AMAP || {};\nAMAP.voice = Object.assign(AMAP.voice || {}, '
        + json.dumps({n: b for n, b, _ in clips}) + ');\n', encoding='utf8', newline='\n')
    print(code, len(clips), 'clips,', round(sum(d for *_, d in clips), 1), 'seconds, shortest', min((round(d, 2), n) for n, _, d in clips),
          'longest', max((round(d, 2), n) for n, _, d in clips))

only = sys.argv[1:]
for city in only or ('indianapolis', 'london', 'louisville'):
    marks = json.loads((root / f'voice/scripts/{city}_landmarks.json').read_text(encoding='utf8'))
    save(city, list(ThreadPoolExecutor(6).map(lambda n: clip(f'audiomaps_{city}', n, marks[n]['id']), marks)))

for code, project, listing in () if only else (('us', 'audiomaps_us', US), ('uk', 'audiomaps_uk', UK)):
    names = json.loads(subprocess.run(['node', '-e', "require('./map_data.js');require('./map_data_uk.js');"
        f'console.log(JSON.stringify({listing}))'], cwd=root, capture_output=True, encoding='utf8', check=True).stdout)
    clips = list(ThreadPoolExecutor(6).map(lambda n: clip(project, n), names))
    save(code, [(n[0].upper() + n[1:], b, d) for n, b, d in clips])
