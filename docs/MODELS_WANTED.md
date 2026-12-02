# 3D models wanted — Mohanagar

Put downloads in `assets/incoming/<name>/` and **note the download link** (needed for credits).
I optimise everything with `tools/blender/optimize.py` / `character.py`, so slightly heavy models are fine.

## Rules for every model
| | Requirement |
|---|---|
| **Licence** | **CC0** or **CC-BY** only. ❌ No "NC" (non-commercial), ❌ no "ND" (no-derivatives), ❌ nothing ripped from other games |
| **Format** | `.glb` / `.gltf` best, `.fbx` OK, `.blend` OK |
| **Textures** | PBR: base colour + normal + roughness (+ metallic). 1024–2048 px. Included in the download |
| **Scale** | Real size in metres (I can fix it, but tell me if it's wrong) |
| **Branding** | No real brand logos (Toyota, Coca-Cola, Grameenphone…) |
| **Where** | Sketchfab (filter: Downloadable + CC licence), Poly Haven, ambientCG, Quaternius, Mixamo, MakeHuman |

Triangle budgets below are **what I'll reduce them to** — downloads can be higher.

---

## 1. People (biggest visual upgrade) ⭐⭐⭐
Rigged with a **Mixamo-compatible skeleton** (upload to mixamo.com → auto-rig if needed). Budget 8–15k triangles, 1–2 textures of 2048 px.

| # | Character | Notes |
|---|---|---|
| 1 | Man — shirt & trousers | everyday city man |
| 2 | Man — lungi & shirt/genji | very common |
| 3 | Man — panjabi & tupi (cap) | near mosques |
| 4 | Rickshaw puller — lungi, vest, gamchha | sits on rickshaws |
| 5 | Office worker — formal shirt, tie | Motijheel / Gulshan |
| 6 | Labourer / porter | Sadarghat, markets |
| 7 | Woman — salwar kameez with orna | very common |
| 8 | Woman — sari | |
| 9 | Woman — burqa / hijab | |
| 10 | Schoolgirl & schoolboy in uniform | |
| 11 | Elderly man & woman | |
| 12 | Traffic police / police officer | generic uniform, no real insignia |
| 13 | Soldier (fatigues) & security guard | Cantonment, missions |

**Animations** (from Mixamo, download *FBX, Without Skin, 30 fps, In Place*):
Idle · Walking · Running · Sitting on chair · Sitting on ground · Talking · Phone call · Driving · Bicycle pedalling · Jump · Falling · Punch · Hands up · Death.

## 2. Vehicles ⭐⭐⭐
Budget 8–25k triangles. **Wheels as separate objects** (so they can spin), **glass as its own material**, ideally driver door separate.

| # | Vehicle | Notes |
|---|---|---|
| 1 | Dhaka local bus (painted, dented) | the most iconic one |
| 2 | Red double-decker bus | |
| 3 | Leguna / human hauler | |
| 4 | Generic sedan (non-branded) | 2–3 styles |
| 5 | Microbus / MPV (Hiace/Noah-like, non-branded) | very common |
| 6 | Pickup truck & police pickup | |
| 7 | Covered truck with Bangladeshi truck art | |
| 8 | Motorbike (150 cc commuter) | |
| 9 | Bicycle & cycle van (cargo tricycle) | |
| 10 | Battery easy-bike (e-rickshaw) | |
| 11 | Ambulance, water tanker | |
| 12 | Army jeep & army truck | Cantonment |
| ✅ | CNG, cycle rickshaw | already have |

**Rail / river / air**

| # | Model | Budget |
|---|---|---|
| 13 | Bangladesh Railway locomotive + passenger coach | 20k each |
| 14 | Metro (MRT) train car | 20k |
| 15 | Launch (multi-deck river ferry) | 40k |
| 16 | Wooden nouka, cargo trawler, speedboat | 5–15k |
| 17 | Navy patrol boat | 25k |
| 18 | Airliner (generic livery), helicopter | 30k / 15k |

## 3. Building kit (makes all 600,000+ buildings look real) ⭐⭐⭐
Modules on a grid: **3.2 m wide × 3.1 m per floor**. Budget 300–3000 triangles each, sharing one 2048 texture atlas if possible.

- Wall bays: painted plaster, ceramic tiles, red brick, stained concrete
- Window units with steel grills (3–4 styles), sliding aluminium windows
- Balconies with railings (3 styles), with/without laundry
- Shopfronts: rolling shutter down / half / up, glass shop, tea-stall front
- Stair-core box, rooftop room, tin-shed roof room
- Rooftop: black plastic water tank, satellite dish, solar panel, rooftop garden pots
- Outdoor AC unit, gas meter, tangle of cables, signboard frames

## 4. Landmarks (one hero model each, up to 100k triangles)
Jatiya Sangsad Bhaban · Baitul Mukarram · Central Shaheed Minar · Ahsan Manzil · Lalbagh Fort · Kamalapur Railway Station · Sadarghat Launch Terminal · Hazrat Shahjalal Airport terminal · Hatirjheel bridges · Shapla Chattar · Sher-e-Bangla Cricket Stadium · Babubazar Bridge.

## 5. Street props (200–2000 triangles)
Electric pole with transformer · street lamp · traffic light · police box · bus stop shelter · foot over-bridge · road barrier / divider · manhole · dustbin & garbage container · tea stall with benches · fuchka cart · fruit van · billboard · banner frames · sandbags · cones · animals (cow, goat, dog, crow, pigeon).

## 6. Nature
Trees: rain tree (koroi), mango, banyan, krishnachura, coconut palm, betel-nut palm · bushes · water hyacinth patches for the rivers · grass clumps.

## 7. Textures (tileable PBR, 2048 px) — Poly Haven / ambientCG are perfect
Asphalt (new, patched, wet) · concrete · painted plaster (clean, peeling) · ceramic facade tiles · red brick · corrugated tin (rusty) · dirt ground · muddy riverbank · river water normal map · grass.

---

### Best first batch (biggest improvement)
1. 4–6 **NPCs** from section 1 + the Mixamo animations
2. **Local bus**, **leguna**, **sedan**, **microbus**, **motorbike**
3. **Building kit** pieces: grills/windows, balconies, shutters, water tank
4. Poly Haven **textures**: plaster, tiles, brick, asphalt
