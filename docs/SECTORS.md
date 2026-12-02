# Map sectors — Mohanagar

The river-ringed city is split into **15 sectors** (3 columns × 5 rows). The current sector shows on the HUD,
and the big map (**M**) draws the grid with numbers. We polish them **one at a time, in this order**.
Definitions live in `src/sectors.js`.

| # | Sector | Rows / cols | Key places | Status |
|---|---|---|---|---|
| **1** | Motijheel · Ramna · Khilgaon | B / C | Khilgaon Flyover (spawn), Taltola Market, Shapla Chattar, Baitul Mukarram, Kamalapur, Stadium, Ramna, Shahbag, Dhaka University | ✅ built — waiting for an in-game check |
| 2 | Puran Dhaka · Sadarghat | A / C | Sadarghat terminal, Ahsan Manzil, Babubazar Bridge, Gulistan, launches on the Buriganga | |
| 3 | Dhanmondi · New Market · Mohammadpur | B / W | Dhanmondi Lake, New Market, Science Lab, Mohammadpur | |
| 4 | Tejgaon · Hatirjheel · Mohakhali · Gulshan 1 | C / C | Hatirjheel lake & bridges, Mohakhali Flyover, Tejgaon, Gulshan 1 | |
| 5 | Sher-e-Bangla Nagar · Mirpur 1 | C / W | **Jatiya Sangsad Bhaban**, Chandrima Uddan, Agargaon, Mirpur 1 | |
| 6 | Banani · Gulshan 2 · Cantonment | D / C | Banani, Gulshan 2, Dhaka Cantonment (fictional base) | |
| 7 | Airport · Uttara | E / C | Hazrat Shahjalal Airport, Uttara sectors | |
| 8 | Badda · Rampura · Aftabnagar | C / E | Rampura bridge, Aftabnagar | |
| 9 | Baridhara · Bashundhara | D / E | Diplomatic zone, Bashundhara R/A | |
| 10 | Mirpur 10 · Pallabi · Zoo | D / W | Sher-e-Bangla Cricket Stadium, National Zoo, Botanical Garden | |
| 11 | Basabo · Goran · Demra Road | B / E | | |
| 12 | Jatrabari · Demra | A / E | Mayor Hanif Flyover, Jatrabari | |
| 13 | Kamrangirchar · Lalbagh · Hazaribagh | A / W | Lalbagh Fort, Kamrangirchar, Buriganga bank | |
| 14 | Uttara West · Turag | E / W | Turag river bank | |
| 15 | Uttara East · Tongi Khal | E / E | Tongi Khal, Purbachal road | |

## What "polishing a sector" means
1. **Landmarks** — hand-made / downloaded hero models for the famous places in it.
2. **Buildings** — correct heights and looks for the main streets (photos help a lot).
3. **Street life** — the right vendors, traffic mix, people and props for that area.
4. **Missions** — at least one story mission set there.
5. **Check** — walk/drive it, fix glitches, then mark ✅ here.

## Sector 1 — first pass (done)
- **Landmarks** (`src/sector1.js`, hand-made on the real footprints): Baitul Mukarram (white cube on its podium, arcade, east gate),
  Bangabandhu National Stadium (open bowl, running track, pitch, 4 floodlight towers — the old solid block is gone),
  Kamalapur Station (40 umbrella shell roofs, glazed booking hall, platforms), Central Shaheed Minar (bowing central frame,
  four side frames, red sun), Shapla Chattar (water-lily fountain in the roundabout).
- **Buildings**: Motijheel / Dilkusha business district gets 10–24 floor towers where OSM has no height.
- **Missions** (`src/missions.js`): *The Tea Parcel* (Taltola ↔ Kamalapur), *Shapla Run* (drive: Shapla Chattar → Baitul Mukarram →
  Shaheed Minar), *Flowers for Ekushey* (on foot: Shahbag → DU → Shaheed Minar). Yellow beacon + **E** to start.
- **Dhaka University**: Curzon Hall (red brick, horseshoe arcades, domed porch and corner chhatris), Aparajeyo Bangla and the
  Raju Memorial (stylised figure groups).
- **Parks**: Ramna Park, Suhrawardy Udyan and Osmani Udyan planted densely (~3,800 instanced trees), footpaths with benches,
  and the great Ramna Batamul banyan by the lake with its stage.
- **Markets**: Shahbag flower stalls (buckets of roses and marigolds, garlands) and a Taltola vegetable bazaar.
- **Roads**: tree-lined medians on dual carriageways (no trees under flyovers).
- **Court & state buildings**: Supreme Court, Old High Court and Bangabhaban styled on their real OSM footprints (white,
  arcades, domes, corner pavilions).
- **Busy streets**: inside Sector 1 more vendors, parked rickshaws, rickshaw stands at junctions, +40 vehicles and
  +40 pedestrians, red BRTC double-decker buses. Parked vehicles and vendors are instanced (faster loading).
- **Shops** (`src/shops.js`, press **E** at the glowing doorway, pay with mission money):
  Jamdani Fashion House (outfits, near Baitul Mukarram market), Motijheel Motors (rickshaw → bus, parked outside for you,
  at Kakrail), Shikari Arms (Topkhana Road; items wait for the combat update).
- **Combat** (`src/combat.js`): health + armour bars, fists / cricket bat / pistol / shotgun (1–4 or wheel), right mouse
  aims over the shoulder, left mouse fires or swings. Bullets stop at walls; muzzle flash, tracers, impacts, sounds.
  Pedestrians run from gunfire and get knocked down (then get up and flee). Mastaan gangs chase you (sticks or pistols).
  Knocked out → wake up at Dhaka Medical College (৳300). New mission *The Chanda Collectors* (Malibagh → Khilgaon railgate).
- **Still to do**: fix anything found in the in-game check.
