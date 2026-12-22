// Runs viz/js/data.js outside the browser and prints summary numbers,
// so the derived attributes can be checked against the Python EDA.
// Usage (from the Assignment 3 folder):  node checks/check_data.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const VIZ = path.join(__dirname, "..", "viz");
const d3 = require(path.join(VIZ, "lib", "d3.v7.min.js"));
globalThis.d3 = d3;
vm.runInThisContext(fs.readFileSync(path.join(VIZ, "js", "data.js"), "utf8"));
const WC = globalThis.WC;

const rows = d3.csvParse(fs.readFileSync(path.join(VIZ, "data", "water_conflict_chronology.csv"), "utf8"));
const world = JSON.parse(fs.readFileSync(path.join(VIZ, "data", "countries_50m.geojson"), "utf8"));

const t0 = Date.now();
const { events, corrected } = WC.prepare(rows, world, d3);
console.log("corrections applied:", corrected);
const ms = Date.now() - t0;

const count = (arr, key) => d3.rollups(arr, v => v.length, key).sort((a, b) => b[1] - a[1]);
const show = (title, pairs) => console.log(`\n${title}\n` + pairs.map(([k, v]) => `  ${String(k).padEnd(34)} ${v}`).join("\n"));

console.log(`events: ${events.length}   prepare() took ${ms} ms`);
show("Date precision", count(events, e => e.precision));
show("Approximate dates -> parsed year", events.filter(e => e.precision === "approx").map(e => [e.dateText, e.year]));
show("Year missing", [["rows", events.filter(e => e.year == null).length]]);
show("Role combinations", count(events, e => e.combo));
show("Role tags", WC.ROLES.map(r => [r, events.filter(e => e.roles.includes(r)).length]));
show("Before 2000 / 2000+", [["before 2000", events.filter(e => e.year < 2000).length], ["2000 and later", events.filter(e => e.year >= 2000).length]]);
show("ACLED-sourced", [["rows", events.filter(e => e.acled).length]]);
show("Location method", count(events, e => e.locMethod));
show("Largest 'nearest' distances (km)", events.filter(e => e.locMethod === "nearest").sort((a, b) => b.locKm - a.locKm).slice(0, 8).map(e => [`${e.countryText} -> ${e.country}`, Math.round(e.locKm)]));
show("Region", count(events, e => e.region));
show("Top 15 located countries", count(events, e => e.country).slice(0, 15));
show("CSV says 'Palestine, Israel' -> located in", count(events.filter(e => /Palestine/.test(e.countryText)), e => e.country));
show("Infrastructure tags", [...WC.INFRA, WC.INFRA_NONE].map(k => [k.label, events.filter(e => e.infra.includes(k.key)).length]));
