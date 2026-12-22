// Compares ways of finding the country each event's coordinates fall in:
// d3.geoContains (spherical) against a flat ray-casting test on lon/lat, with
// and without a bounding box per polygon. Prints timings and how many events
// get a different country (0 for both flat versions).
// Usage: node checks/country_lookup_check.js "<project folder>"
const fs = require("fs"), path = require("path");
const VIZ = path.join(process.argv[2], "viz");
const d3 = require(path.join(VIZ, "lib", "d3.v7.min.js"));
const world = JSON.parse(fs.readFileSync(path.join(VIZ, "data", "countries_50m.geojson"), "utf8"));
const rows = d3.csvParse(fs.readFileSync(path.join(VIZ, "data", "water_conflict_chronology.csv"), "utf8"));
const T = (label, fn) => { const t = performance.now(); const r = fn(); console.log(label.padEnd(34), (performance.now() - t).toFixed(0), "ms"); return r; };
T("winding check (geoArea)", () => world.features.forEach(f => { const g = f.geometry; const ps = g.type === "Polygon" ? [g.coordinates] : g.coordinates; ps.forEach(r => d3.geoArea({ type: "Polygon", coordinates: r })); }));
const items = T("geoBounds", () => world.features.map(f => ({ f, b: d3.geoBounds(f) })));
let cand = 0;
T("geoContains with bbox prefilter", () => rows.forEach(r => { const lon = +r.Longitude, lat = +r.Latitude; for (const it of items) { const [[x0, y0], [x1, y1]] = it.b; if (lat < y0 || lat > y1) continue; if (x0 <= x1 ? (lon < x0 || lon > x1) : (lon < x0 && lon > x1)) continue; cand++; if (d3.geoContains(it.f, [lon, lat])) break; } }));
console.log("candidate shape tests:", cand);

// flat (planar) ray casting on lon/lat, even-odd over all rings of a polygon
function ringsOf(f) { const g = f.geometry; return g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []; }
function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function planarContains(f, x, y) { return ringsOf(f).some(poly => poly.reduce((acc, r) => acc !== inRing(r, x, y), false)); }
const sph = [], pla = [];
T("planar contains with bbox prefilter", () => rows.forEach(r => { const lon = +r.Longitude, lat = +r.Latitude; let hit = null; for (const it of items) { const [[x0, y0], [x1, y1]] = it.b; if (lat < y0 || lat > y1) continue; if (x0 <= x1 ? (lon < x0 || lon > x1) : (lon < x0 && lon > x1)) continue; if (planarContains(it.f, lon, lat)) { hit = it.f.properties.ADM0_A3; break; } } pla.push(hit); }));
rows.forEach(r => { const p = [+r.Longitude, +r.Latitude]; const it = items.find(it => d3.geoContains(it.f, p)); sph.push(it ? it.f.properties.ADM0_A3 : null); });
const diff = rows.map((r, i) => [i, sph[i], pla[i], r.Title]).filter(d => d[1] !== d[2]);
console.log("events assigned differently:", diff.length); diff.forEach(d => console.log("  ", d[1], "->", d[2], d[3].slice(0, 70)));

const polys = T("per-polygon boxes (setup)", () => world.features.flatMap(f => ringsOf(f).map(poly => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly[0]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { f, poly, x0, y0, x1, y1 };
})));
const p2 = [];
T("planar, per-polygon boxes", () => rows.forEach(r => { const x = +r.Longitude, y = +r.Latitude; let hit = null;
  for (const p of polys) { if (x < p.x0 || x > p.x1 || y < p.y0 || y > p.y1) continue; if (p.poly.reduce((acc, ring) => acc !== inRing(ring, x, y), false)) { hit = p.f.properties.ADM0_A3; break; } } p2.push(hit); }));
console.log("differences vs spherical:", rows.filter((r, i) => p2[i] !== sph[i]).length, " polygons:", polys.length);
