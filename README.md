# AudioMaps

AudioMaps lets you explore maps by sound. It is made for blind people, and works with the keyboard, headphones and a screen reader.

Left and right in your ears is west and east. Higher pitch is farther north. You can trace the shape of a state or county, hear which places surround it, walk a city from corner to corner, and follow a route between two places.

## Get started

1. On this repository's GitHub page, open the Code menu and choose Download ZIP. Or clone the repository with git.
2. If you downloaded the ZIP, extract all of it. The pages will not work from inside the ZIP.
3. Open `index.html` in your browser.
4. Put on headphones, choose a map and a place, and press the "Open the map" button.

There is nothing to install, and it works without the internet.

## The maps

- `index.html`: the United States, the nations of the UK, and the counties of the UK.
- `indianapolis.html`: downtown Indianapolis.
- `london.html`: central London, from Buckingham Palace to Tower Bridge.
- `louisville.html`: Louisville, Kentucky, from the Ohio River to Churchill Downs.

## Main keys

Press the question mark on any map to hear its keys. Each page also lists all of them.

### States, nations and counties

- Arrow keys: move to the next place in that direction.
- P: zoom in. Press P again to play the whole border, with a stop at each junction to name the neighbors.
- N: what surrounds this place.
- When zoomed in, Right and Left arrows follow the border, and Down and Up arrows jump between corners.
- Escape: zoom back out.

### Cities

- Arrow keys: walk to the next corner. Space keeps going straight.
- Comma and Period: choose a street. Enter walks it.
- L: list the streets at this corner.
- N: nearby landmarks, each heard from its own direction.
- To follow a route, choose From and To, then press the "Follow this route" button. Right arrow goes corner by corner, Down arrow jumps to the next turn, and P plays the whole route.

### Everywhere

- W: where am I.
- R: repeat the last message.
- H: switch between HRTF, which needs headphones, and plain stereo.

If your screen reader catches the arrow keys, switch it to focus mode. In NVDA, that is Insert+Space.

## Before you rely on it

This is for learning a layout, not for deciding where it is safe to walk. The city maps don't know about sidewalks, crossing signals, construction or closed streets, and some places and addresses are missing.

It has been tested in a browser, and partly by ear, but not systematically with every screen reader.

## Changing it

It is plain HTML and JavaScript, with no build step.

- `map_app.js`, `map_geo.js` and `map_audio.js`: the state and county maps, and the sounds.
- `city_app.js` and `city_geo.js`: the city maps.
- `map_data*.js`, `city_data*.js` and `city_addresses*.js`: map data, made by the scripts in `tools` from the files in `source_data`.
- `voice_*.js`: the recorded place names.

With Node.js installed, you can rebuild a city with `node tools/make_city.js london`, and run a test with `node test_london.js`. To add a city, add its entry to `CITIES` in `tools/make_city.js` and copy one of the city pages.

`tools/list_landmarks.js` and `tools/make_voice.py` were used to make the recordings. They need the original audio files, which are not in this repository.

## License and credits

The code is under the MIT License, in the `LICENSE` file. The map data and recordings are not covered by it:

- City maps and addresses: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open Database License. If you share the maps or a changed version of their data, keep this credit and the same license for the data.
- US borders: US Census Bureau, through the us-atlas package.
- UK borders: Office for National Statistics, licensed under the Open Government Licence v3.0. Contains OS data © Crown copyright and database right 2024.
- Spoken place names: made with ElevenLabs. Its terms apply to the recordings.
