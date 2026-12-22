// Tries no-overlap map layouts with different dot sizes / pull strengths and
// reports remaining overlaps and how far dots move from their true position.
// Usage: node checks/map_layout_experiment.js [main]   (main = only the setting the report discusses)
const fs = require("fs"), path = require("path"), vm = require("vm");
const VIZ = path.join(__dirname, "..", "viz");
const d3 = require(path.join(VIZ, "lib", "d3.v7.min.js")); globalThis.d3 = d3;
vm.runInThisContext(fs.readFileSync(path.join(VIZ, "js", "data.js"), "utf8"));
const rows = d3.csvParse(fs.readFileSync(path.join(VIZ, "data", "water_conflict_chronology.csv"), "utf8"));
const world = JSON.parse(fs.readFileSync(path.join(VIZ, "data", "countries_50m.geojson"), "utf8"));
const { events } = WC.prepare(rows, world, d3);
const W = 879, H = 404;   // map chart area on the stage (442 minus panel header)
const land = world.features.filter(f => f.properties.ADM0_A3 !== "ATA");
const proj = d3.geoEqualEarth().fitExtent([[4, 4], [W - 4, H - 4]], { type: "FeatureCollection", features: land });
const GA = Math.PI * (3 - Math.sqrt(5));
const spiral = new Map();
for (const g of d3.group(events, e => e.lat + "," + e.lon).values()) g.forEach((e, i) => spiral.set(e.id, [2.9 * Math.sqrt(i) * Math.cos(i * GA), 2.9 * Math.sqrt(i) * Math.sin(i * GA)]));

function run(r, strength, ticks, k = 1) {
  const nodes = events.map(e => { const [x, y] = proj([e.lon, e.lat]); const [sx, sy] = spiral.get(e.id); return { tx: x * k, ty: y * k, x: x * k + sx, y: y * k + sy }; });
  const sim = d3.forceSimulation(nodes).force("x", d3.forceX(d => d.tx).strength(strength)).force("y", d3.forceY(d => d.ty).strength(strength))
    .force("collide", d3.forceCollide(r + 0.35).iterations(4)).alphaDecay(1 - Math.pow(0.001, 1 / ticks)).stop();
  const t0 = Date.now(); for (let i = 0; i < ticks; i++) sim.tick(); const ms = Date.now() - t0;
  const D = d3.Delaunay.from(nodes, n => n.x, n => n.y); let ov = 0;
  nodes.forEach((n, i) => { for (const j of D.neighbors(i)) if (Math.hypot(nodes[j].x - n.x, nodes[j].y - n.y) < 2 * r - 0.5) { ov++; break; } });
  const d = nodes.map(n => Math.hypot(n.x - n.tx, n.y - n.ty)).sort(d3.ascending);
  // the same displacement as distance on the ground (great-circle km), at world zoom only
  const km = k !== 1 ? "" : (() => {
    const v = nodes.map((n, i) => d3.geoDistance(proj.invert([n.x, n.y]), [events[i].lon, events[i].lat]) * 6371).sort(d3.ascending);
    return `; on the ground median ${Math.round(d3.quantile(v, .5))} km, p90 ${Math.round(d3.quantile(v, .9))} km, max ${Math.round(v[v.length - 1])} km`;
  })();
  return `r=${r} pull=${strength} ticks=${ticks} k=${k}: overlapping=${ov}, moved median ${d3.quantile(d, .5).toFixed(1)} px, p90 ${d3.quantile(d, .9).toFixed(1)}, max ${d[d.length - 1].toFixed(1)}${km}  (${ms} ms)`;
}
if (process.argv[2] === "main") { console.log(run(2.325, 0.15, 400)); process.exit(0); }   // the setting discussed in the report
for (const [r, s, t] of [[2.6, 0.15, 160], [2.6, 0.15, 400], [2.325, 0.15, 400], [2.325, 0.3, 400], [2.325, 0.08, 400], [2.0, 0.15, 400]]) console.log(run(r, s, t));
console.log(run(2.325, 0.15, 400, 2.3));
console.log(run(2.325, 0.15, 400, 5));
