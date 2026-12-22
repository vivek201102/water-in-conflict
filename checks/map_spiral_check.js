// How many map dots stay overlapped even at maximum zoom (12x), i.e. can never
// be hovered on their own? Compares grouping exact coordinates vs nearby ones.
// Usage: node checks/map_spiral_check.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const VIZ = path.join(__dirname, "..", "viz");
const d3 = require(path.join(VIZ, "lib", "d3.v7.min.js")); globalThis.d3 = d3;
vm.runInThisContext(fs.readFileSync(path.join(VIZ, "js", "data.js"), "utf8"));
const rows = d3.csvParse(fs.readFileSync(path.join(VIZ, "data", "water_conflict_chronology.csv"), "utf8"));
const world = JSON.parse(fs.readFileSync(path.join(VIZ, "data", "countries_50m.geojson"), "utf8"));
const { events } = WC.prepare(rows, world, d3);
let SP = 0; const W = 879, H = 404, R = 2.325, GA = Math.PI * (3 - Math.sqrt(5));
const land = world.features.filter(f => f.properties.ADM0_A3 !== "ATA");
const proj = d3.geoEqualEarth().fitExtent([[4, 4], [W - 4, H - 4]], { type: "FeatureCollection", features: land });

function stuck(groupKey, k) {
  const pos = [];
  for (const g of d3.group(events, groupKey).values()) {
    // spiral around the group's mean position
    const pts = g.map(e => proj([e.lon, e.lat]));
    const cx = d3.mean(pts, p => p[0]), cy = d3.mean(pts, p => p[1]);
    g.forEach((e, i) => {
      const exact = g.length === 1 ? pts[i] : [cx, cy];
      pos.push([exact[0] * k + SP * Math.sqrt(i) * Math.cos(i * GA), exact[1] * k + SP * Math.sqrt(i) * Math.sin(i * GA)]);
    });
  }
  const D = d3.Delaunay.from(pos); let n = 0;
  pos.forEach((p, i) => { for (const j of D.neighbors(i)) if (Math.hypot(pos[j][0] - p[0], pos[j][1] - p[1]) < 2 * R - 1) { n++; break; } });
  return n;
}
const exact = e => e.lat + "," + e.lon;
const near = step => e => Math.round(e.lat / step) + "," + Math.round(e.lon / step);
console.log("events in groups (exact coords):", d3.sum([...d3.group(events, exact).values()].filter(g => g.length > 1), g => g.length));
console.log("events in groups (0.1 deg grid):", d3.sum([...d3.group(events, near(0.1)).values()].filter(g => g.length > 1), g => g.length), " largest:", d3.max([...d3.group(events, near(0.1)).values()], g => g.length));
for (const f of [1.45, 2.0, 2.2]) {
  SP = R * f;
  for (const k of [1, 12]) {
    console.log(`spiral spacing ${f}r, zoom ${k}x: dots overlapping a neighbour by >1 px: exact grouping ${stuck(exact, k)}, 0.1 deg grouping ${stuck(near(0.1), k)}`);
  }
}
