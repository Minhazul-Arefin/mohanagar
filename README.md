# মহানগর · Mohanagar

An open-world browser game set in Dhaka, Bangladesh, built with [three.js](https://threejs.org).
Early prototype: a real map of Dhaka from **Hazrat Shahjalal Airport to Sadarghat** — Cantonment, Banani, Gulshan, Baridhara, Sher-e-Bangla Nagar (Sangsad Bhaban), Hatirjheel, Khilgaon, Motijheel and Puran Dhaka — with 230,000 buildings streamed in as you move, flyovers and the elevated expressway, the metro viaduct, trains, the Buriganga with launches and boats, airliners at the airport, traffic you can drive or ride, people, GPS navigation and a day/night cycle.

**Play:** https://minhazul-arefin.github.io/mohanagar/

## Controls
`W A S D` walk / drive · `Shift` run · `Space` jump / handbrake · mouse to look · `F` drive any vehicle · `G` ride as passenger · `H` horn · `V` first/third person · `M` map, GPS & taxi · `T` day / evening / night · `Q` low quality · `N` mute

## Run locally
```bash
python3 -m http.server 9000
```
then open http://localhost:9000

## Project layout
- `src/` — game code (map loader, city builder, traffic, people, train, lighting)
- `data/world/` — map data cut from the OpenStreetMap Bangladesh extract by `tools/build_world.py` (roads + 400 m building tiles)
- `tools/blender/` — Blender scripts that generate and optimise 3D models (`.glb`)
- `assets/models/` — game-ready models

## Roadmap
Better NPC and vehicle models · enterable buildings · missions and story · Cantonment base · planes and ships you can use.

## Credits
See [CREDITS.md](CREDITS.md) for full credits.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License (ODbL).
