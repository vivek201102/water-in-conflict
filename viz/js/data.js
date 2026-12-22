// data.js
// Turns the raw Water Conflict Chronology CSV into a list of events with
// derived attributes. Nothing here draws anything.
//
// Raw columns: Title, Date, Country, Conflict Type, Latitude, Longitude,
//              Description, Sources, Zoom Level (always 7, ignored)
//
// Derived per event:
//   year        start year as a number (BC years are negative)
//   precision   "year" | "range" | "approx"   (how exact the Date text is)
//   roles       subset of ["Trigger", "Casualty", "Weapon"], in that order
//   combo       the roles joined with " + "
//   acled       true if the entry cites ACLED ("Raleigh et al. 2010")
//   countryId   the country the event's coordinates fall in (Natural Earth ADM0_A3)
//   country     that country's name
//   region      UN sub-region, grouped the way the Pacific Institute groups them
//   locMethod   "inside" (point is inside the country shape) or "nearest" (point is
//               just off the coast, so the closest country was used)
//   infra       infrastructure mentioned in Title + Description (keyword rules below)

(function (global) {
  "use strict";

  const ROLES = ["Trigger", "Casualty", "Weapon"];

  // Keyword rules for "what was involved". An event can match several.
  // Events that match none get "Not stated".
  const INFRA = [
    { key: "dams", label: "Dams & hydropower", re: /\bdams?\b|\bhydro-?(?:power|electric)/ },
    { key: "wells", label: "Wells & boreholes", re: /(?<!as )\b(?:wells?|boreholes?)\b(?! as)|\bwater drill/ },
    { key: "pipes", label: "Pipelines & pipes", re: /\bpip(?:e|es|eline|elines)\b/ },
    { key: "tanks", label: "Water tanks & towers", re: /\bwater (?:tanks?|towers?)\b|\b(?:tanks?|towers?) of water\b/ },
    { key: "pumps", label: "Pumps & water stations", re: /\bpump|\bwater stations?\b/ },
    { key: "treatment", label: "Treatment & desalination", re: /\b(?:treatment|desalination|purification)\b|\bsewage\b|\bwastewater\b/ },
    { key: "canals", label: "Canals & aqueducts", re: /\bcanals?\b|\baqueducts?\b/ },
    { key: "irrigation", label: "Irrigation", re: /\birrigat/ },
    { key: "reservoirs", label: "Reservoirs", re: /\breservoirs?\b/ },
    { key: "rivers", label: "Rivers & lakes", re: /\brivers?\b|\blakes?\b/ },
    { key: "trucks", label: "Water trucks & tankers", re: /\bwater (?:trucks?|tankers?)\b|\btanker trucks?\b/ },
    { key: "points", label: "Water points & taps", re: /\bwater ?(?:points?|holes?)\b|\btaps?\b|\bstandpipes?\b|\bwatering holes?\b/ },
    { key: "supply", label: "Water supply (general)", re: /\bwater (?:supply|supplies|network|system|systems|infrastructure|facilit|compan|utilit)/ },
  ];
  const INFRA_NONE = { key: "none", label: "Not stated in text" };

  // Data corrections, each one checked by hand. Matched on the exact Title.
  const CORRECTIONS = [
    {
      title: "A community organizer in Ecuador working to stop the Baba Dam is killed",
      fix: r => { r.Longitude = String(-Math.abs(+r.Longitude)); },
      why: "Longitude sign typo (+79.54 instead of -79.54) put this Ecuador event in the Indian Ocean.",
    },
  ];

  // Map shapes that the Pacific Institute (and the UN) count as part of another country.
  const COUNTRY_MERGE = { SOL: "SOM" }; // Somaliland -> Somalia

  // ---------- dates ----------

  // Start year of an entry. "2023" -> 2023, "1720-1684 BC" -> -1720,
  // "1960s" -> 1960, "6th Century BC" -> -600, "circa 1300 BC" -> -1300.
  function parseYear(text) {
    const s = String(text).trim();
    const bc = /\bBCE?\b/i.test(s);
    const century = s.match(/(\d{1,2})(?:st|nd|rd|th)\s+century/i);
    if (century) {
      const c = +century[1];
      return bc ? -c * 100 : (c - 1) * 100;
    }
    const decade = s.match(/\b(\d{3,4})s\b/);
    if (decade) return +decade[1];
    const m = s.match(/\d{1,4}/);
    if (!m) return null;
    return bc ? -(+m[0]) : +m[0];
  }

  function datePrecision(text) {
    const s = String(text).trim();
    if (/^\d{4}$/.test(s)) return "year";
    if (/^\d{4}\s*-\s*\d{4}$/.test(s)) return "range";
    return "approx";
  }

  // ---------- roles ----------

  // "Casualty, Trigger" -> ["Trigger", "Casualty"] (always in ROLES order)
  function parseRoles(text) {
    const parts = String(text).split(",").map(p => p.trim());
    return ROLES.filter(r => parts.includes(r));
  }

  // ---------- countries and regions ----------

  // Natural Earth uses UN sub-regions. The Pacific Institute merges the four
  // African sub-regions south of the Sahara, and the three Latin American ones.
  function regionOf(subregion) {
    if (["Eastern Africa", "Western Africa", "Middle Africa", "Southern Africa"].includes(subregion)) return "Sub-Saharan Africa";
    if (["South America", "Central America", "Caribbean"].includes(subregion)) return "Latin America & Caribbean";
    if (subregion === "Northern America") return "North America";
    return subregion;
  }

  // d3 draws a polygon as "the inside of the ring when walked clockwise".
  // Many GeoJSON files store rings the other way round, which makes d3 treat a
  // country as "the whole world except this country". Flip any such ring.
  function fixWinding(feature, d3) {
    const g = feature.geometry;
    const polygons = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    for (const rings of polygons) {
      if (d3.geoArea({ type: "Polygon", coordinates: rings }) > 2 * Math.PI) {
        rings.forEach(r => r.reverse());
      }
    }
  }

  // Is (x, y) inside this ring? Ray casting on longitude/latitude as a flat plane.
  function inRing(ring, x, y) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // Inside a polygon = inside an odd number of its rings (outer ring minus holes).
  const inPolygon = (rings, x, y) => rings.reduce((acc, ring) => acc !== inRing(ring, x, y), false);
  const polygonsOf = f => f.geometry.type === "Polygon" ? [f.geometry.coordinates]
    : f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [];

  // Returns a function (lon, lat) -> { feature, method }.
  // First: which country polygon contains the point. This is a flat test on
  // longitude/latitude with a bounding box per polygon (1,620 polygons). It
  // gives the same country as d3.geoContains (spherical) for all 2,758 events
  // and takes ~40 ms instead of ~420 ms (checks/country_lookup_check.js).
  // If no polygon contains the point (it is on a coastline the simplified map
  // cuts off), use the country with the nearest boundary vertex.
  function makeLocator(features, d3) {
    const box = pts => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return { x0, y0, x1, y1 };
    };
    const polys = features.flatMap(f => polygonsOf(f).map(rings => ({ f, rings, ...box(rings[0]) })));
    const featureBox = new Map(features.map(f => [f, box(polygonsOf(f).flatMap(rings => rings[0]))]));
    const vertices = f => polygonsOf(f).flat(2); // every [lon, lat] of every ring

    return function locate(lon, lat) {
      for (const p of polys) {
        if (lon < p.x0 || lon > p.x1 || lat < p.y0 || lat > p.y1) continue;
        if (inPolygon(p.rings, lon, lat)) return { feature: p.f, method: "inside" };
      }
      const PAD = 3;   // degrees: only look at countries close by
      let near = features.filter(f => { const b = featureBox.get(f); return lon >= b.x0 - PAD && lon <= b.x1 + PAD && lat >= b.y0 - PAD && lat <= b.y1 + PAD; });
      if (near.length === 0) near = features;
      // nearest vertex by a flat approximation (longitude shrunk by cos(latitude)),
      // which is accurate at these short distances; exact distance only for the winner
      const k = Math.cos(lat * Math.PI / 180);
      let best = null, bestV = null, bestD = Infinity;
      for (const f of near) {
        for (const v of vertices(f)) {
          let dx = Math.abs(v[0] - lon); if (dx > 180) dx = 360 - dx;
          const d = (dx * k) ** 2 + (v[1] - lat) ** 2;
          if (d < bestD) { bestD = d; best = f; bestV = v; }
        }
      }
      return { feature: best, method: "nearest", km: d3.geoDistance([lon, lat], bestV) * 6371 };
    };
  }

  // ---------- main entry ----------

  // rows: array of CSV row objects (from d3.csv); world: GeoJSON FeatureCollection
  function prepare(rows, world, d3) {
    world.features.forEach(f => fixWinding(f, d3));
    const locate = makeLocator(world.features, d3);

    // Every country shape gets an id; merged shapes share the id and name of
    // the country they belong to, so clicking either selects the same events.
    const byA3 = new Map(world.features.map(f => [f.properties.ADM0_A3, f]));
    for (const f of world.features) {
      const target = byA3.get(COUNTRY_MERGE[f.properties.ADM0_A3] || f.properties.ADM0_A3);
      f.countryId = target.properties.ADM0_A3;
      f.countryName = target.properties.NAME;
    }

    const corrected = [];
    for (const c of CORRECTIONS) {
      const r = rows.find(row => row.Title === c.title);
      if (r) { c.fix(r); corrected.push(c.why); }
    }

    const events = rows.map((r, i) => {
      const lat = +r.Latitude, lon = +r.Longitude;
      const roles = parseRoles(r["Conflict Type"]);
      const loc = locate(lon, lat);
      const props = loc.feature.properties;
      const text = (r.Title + " " + r.Description).toLowerCase();
      const infra = INFRA.filter(k => k.re.test(text)).map(k => k.key);
      return {
        id: i,
        title: r.Title,
        dateText: r.Date,
        year: parseYear(r.Date),
        precision: datePrecision(r.Date),
        countryText: r.Country,
        roles,
        combo: roles.join(" + "),
        lat, lon,
        description: r.Description,
        sources: r.Sources,
        acled: /raleigh/i.test(r.Sources),
        countryId: loc.feature.countryId,
        country: loc.feature.countryName,
        region: regionOf(props.SUBREGION),
        locMethod: loc.method,
        locKm: loc.km || 0,
        infra: infra.length ? infra : [INFRA_NONE.key],
      };
    });

    return { events, world, corrected };
  }

  global.WC = { ROLES, INFRA, INFRA_NONE, parseYear, datePrecision, parseRoles, regionOf, prepare };
})(typeof window !== "undefined" ? window : globalThis);
