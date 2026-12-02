// The city split into 15 sectors (3 columns x 5 rows of lat/lon bands). Numbered in the order we polish them.
// See docs/SECTORS.md for the plan and status of each sector.
const ROWS = { A: [23.678, 23.725], B: [23.725, 23.765], C: [23.765, 23.805], D: [23.805, 23.850], E: [23.850, 23.900] };
const COLS = { W: [90.325, 90.385], C: [90.385, 90.430], E: [90.430, 90.495] };
export const SECTOR_DEFS = [
  [1, 'B', 'C', 'Motijheel · Ramna · Khilgaon'],
  [2, 'A', 'C', 'Puran Dhaka · Sadarghat'],
  [3, 'B', 'W', 'Dhanmondi · New Market · Mohammadpur'],
  [4, 'C', 'C', 'Tejgaon · Hatirjheel · Mohakhali · Gulshan 1'],
  [5, 'C', 'W', 'Sher-e-Bangla Nagar · Mirpur 1'],
  [6, 'D', 'C', 'Banani · Gulshan 2 · Cantonment'],
  [7, 'E', 'C', 'Airport · Uttara'],
  [8, 'C', 'E', 'Badda · Rampura · Aftabnagar'],
  [9, 'D', 'E', 'Baridhara · Bashundhara'],
  [10, 'D', 'W', 'Mirpur 10 · Pallabi · Zoo'],
  [11, 'B', 'E', 'Basabo · Goran · Demra Road'],
  [12, 'A', 'E', 'Jatrabari · Demra'],
  [13, 'A', 'W', 'Kamrangirchar · Lalbagh · Hazaribagh'],
  [14, 'E', 'W', 'Uttara West · Turag'],
  [15, 'E', 'E', 'Uttara East · Tongi Khal'],
];
export function makeSectors(map) {
  return SECTOR_DEFS.map(([n, r, c, name]) => {
    const [s, nn] = ROWS[r], [w, e] = COLS[c];
    const a = map.toXZ(nn, w), b = map.toXZ(s, e); // north-west and south-east corners (north = -z)
    return { n, name, x0: a.x, z0: a.z, x1: b.x, z1: b.z, cx: (a.x + b.x) / 2, cz: (a.z + b.z) / 2 };
  });
}
export const sectorAt = (sectors, x, z) => sectors.find((s) => x >= s.x0 && x < s.x1 && z >= s.z0 && z < s.z1) || null;
