# মহানগর · Mohanagar

An open-world browser game set in Dhaka, Bangladesh, built with [three.js](https://threejs.org).
Early prototype: walk around a real map of **Khilgaon** — the Khilgaon Flyover, Taltola Market, the rail gate — with traffic (CNGs, rickshaws, buses), people, trains and a day/night cycle.

**Play:** https://minhazul-arefin.github.io/mohanagar/

## Controls
`W A S D` walk · `Shift` run · `Space` jump · mouse to look · `T` day / evening / night · `Q` low quality · `M` mute

## Run locally
```bash
python3 -m http.server 9000
```
then open http://localhost:9000

## Project layout
- `src/` — game code (map loader, city builder, traffic, people, train, lighting)
- `data/khilgaon.json` — map data converted from OpenStreetMap (`tools/fetch_osm.py`)
- `tools/blender/` — Blender scripts that generate and optimise 3D models (`.glb`)
- `assets/models/` — game-ready models

## Roadmap
Gulshan, Banani, Baridhara, Cantonment, Motijheel, Hazrat Shahjalal Airport and a river port at Sadarghat · enterable buildings · driving · missions and story.

## Credits
See [CREDITS.md](CREDITS.md) for full credits.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License (ODbL).
