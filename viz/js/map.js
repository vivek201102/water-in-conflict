// map.js
// World map with one dot per event.
// - Equal Earth projection: an equal-area map, so a region's size on screen is
//   proportional to its real size and density is not exaggerated by the map.
// - Dots sit at their exact recorded position and keep a constant size on
//   screen (same diameter as the timeline dots); zooming spreads dense areas.
// - Dense places overlap. Each dot has a thin white ring so stacked dots show
//   their edges. (A no-overlap force layout was tried and rejected: at world
//   scale it moved dots a median 28 px / ~550 km and buried Europe under
//   displaced Middle-East events. See checks/map_layout_experiment.js.)
// - Events with exactly the same coordinates (229 places, up to 23 events) are
//   fanned out in a small sunflower spiral around the point, so they do not
//   hide each other. The offset is a few pixels at every zoom level.
// - Rarer roles are drawn last (on top): Casualty, then Trigger, then Weapon.
// - Filters: events outside the filters turn grey and go underneath; hover
//   prefers a matching dot. Clicking a country (not a dot) filters to it, and
//   the map zooms to that country (up to COUNTRY_ZOOM, so small countries keep
//   their neighbours as context); removing the filter zooms back out.

(function (global) {
  "use strict";

  const DOT_R = 2.325;        // dot radius in px: same 4.65 px diameter as the timeline
  const SPIRAL = DOT_R * 2;    // spiral spacing of one dot width (checks/map_spiral_check.js)
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  const HOVER_RADIUS = 8;
  const MAX_ZOOM = 30;
  const COUNTRY_ZOOM = 16;     // most zoom used when fitting a picked country
  const COUNTRY_FILL = 0.5;    // a picked country fills at most half the map
  const DRAW_RANK = { Casualty: 0, Trigger: 1, Weapon: 2 };

  // opts.onHover(event or null) is called when the hovered dot changes;
  // opts.onSelect(event) when a dot is clicked; opts.onCountry(countryId) when a
  // country is clicked away from any dot.
  function create(container, events, world, opts = {}) {
    const el = container.node();
    const W = el.clientWidth, H = el.clientHeight;

    const land = world.features.filter(f => f.properties.ADM0_A3 !== "ATA"); // no Antarctica
    const projection = d3.geoEqualEarth().fitExtent([[4, 4], [W - 4, H - 4]], { type: "FeatureCollection", features: land });
    const path = d3.geoPath(projection);

    const svg = container.append("svg").attr("width", W).attr("height", H).attr("class", "map-svg")
      .attr("role", "img").attr("aria-label", "World map of recorded water conflict events, one dot per event");
    svg.append("rect").attr("class", "sea").attr("width", W).attr("height", H);

    // countries live in a layer that the zoom transform scales
    const zoomLayer = svg.append("g");
    const countries = zoomLayer.selectAll("path").data(land).join("path").attr("class", "country").attr("d", path);
    const pickedOutline = zoomLayer.append("path").attr("class", "country-picked").style("display", "none");
    const countryOutline = zoomLayer.append("path").attr("class", "country-hover").style("display", "none");
    const shapeOf = id => path({ type: "FeatureCollection", features: land.filter(g => g.countryId === id) }); // e.g. Somalia + Somaliland

    // ----- base position of each event, plus a spiral offset for shared points -----
    const base = new Map(), offset = new Map();
    for (const group of d3.group(events, e => e.lat + "," + e.lon).values()) {
      group.sort((a, b) => DRAW_RANK[a.roles[0]] - DRAW_RANK[b.roles[0]] || a.id - b.id);
      group.forEach((e, i) => {
        base.set(e.id, projection([e.lon, e.lat]));
        const rad = SPIRAL * Math.sqrt(i), ang = i * GOLDEN_ANGLE;
        offset.set(e.id, [rad * Math.cos(ang), rad * Math.sin(ang)]);
      });
    }

    // ----- dots (drawn in role order so rare roles end on top) -----
    const drawOrder = events.slice().sort((a, b) =>
      d3.max(a.roles, r => DRAW_RANK[r]) - d3.max(b.roles, r => DRAW_RANK[r]) || a.id - b.id);
    const drawIndex = new Map(drawOrder.map((e, i) => [e, i]));
    let mode = "role";
    let transform = d3.zoomIdentity;
    const screen = new Map();   // current on-screen position of each event

    const dotLayer = svg.append("g").attr("class", "map-dots");
    const dots = dotLayer.selectAll("g.dot").data(drawOrder, e => e.id).join("g").attr("class", "dot");
    const slices = dots.selectAll("path").data(Common.slicesOf).join("path")
      .attr("d", Common.sliceArc(DOT_R)).attr("fill", Common.sliceFill(mode));
    const selRing = svg.append("circle").attr("class", "select-ring").attr("r", DOT_R + 4).style("display", "none");
    const ring = svg.append("circle").attr("class", "hover-ring").attr("r", DOT_R + 3).style("display", "none");
    let ringEvent = null, selected = null;

    function placeDots() {
      for (const e of events) {
        const [bx, by] = base.get(e.id), [ox, oy] = offset.get(e.id);
        screen.set(e.id, [transform.applyX(bx) + ox, transform.applyY(by) + oy]);
      }
      dots.attr("transform", e => `translate(${screen.get(e.id)})`);
      if (ringEvent) ring.attr("cx", screen.get(ringEvent.id)[0]).attr("cy", screen.get(ringEvent.id)[1]);
      if (selected) selRing.attr("cx", screen.get(selected.id)[0]).attr("cy", screen.get(selected.id)[1]);
    }
    placeDots();

    // nearest-dot search: one index over all dots, one over the dots that pass the filters
    let delaunay, matchedList = null, delaunayMatched = null;
    const indexOf = list => d3.Delaunay.from(list, e => screen.get(e.id)[0], e => screen.get(e.id)[1]);
    const rebuildIndex = () => {
      delaunay = indexOf(events);
      delaunayMatched = matchedList && matchedList.length ? indexOf(matchedList) : null;
    };
    rebuildIndex();

    // ----- zoom and pan -----
    const zoom = d3.zoom().scaleExtent([1, MAX_ZOOM]).translateExtent([[0, 0], [W, H]])
      .on("zoom", ev => {
        transform = ev.transform;
        zoomLayer.attr("transform", transform);
        placeDots();
      })
      .on("end", rebuildIndex);
    svg.call(zoom).on("dblclick.zoom", null);

    const controls = container.append("div").attr("class", "map-controls");
    controls.append("button").attr("type", "button").attr("aria-label", "Zoom in").text("+")
      .on("click", () => svg.transition().duration(400).call(zoom.scaleBy, 1.8));
    controls.append("button").attr("type", "button").attr("aria-label", "Zoom out").text("−")
      .on("click", () => svg.transition().duration(400).call(zoom.scaleBy, 1 / 1.8));
    controls.append("button").attr("type", "button").attr("class", "wide").text("Reset")
      .on("click", () => svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity));
    controls.append("span").attr("class", "map-hint").text("Scroll to zoom, drag to move");

    // ----- hover: a dot if one is close, otherwise the country under the mouse -----
    const countsByCountry = d3.rollup(events, v => ({
      n: v.length,
      roles: Object.fromEntries(["Trigger", "Casualty", "Weapon"].map(r => [r, v.filter(e => e.roles.includes(r)).length])),
    }), e => e.countryId);
    let hovered = null;

    function highlight(e) {
      ringEvent = e;
      if (!e) { ring.style("display", "none"); return; }
      const [x, y] = screen.get(e.id);
      ring.style("display", null).attr("cx", x).attr("cy", y);
    }
    function setHovered(e) {
      if (e === hovered) return;
      hovered = e;
      highlight(e);
      if (opts.onHover) opts.onHover(e);
    }
    function countryHtml(f) {
      const c = countsByCountry.get(f.countryId);
      if (!c) return `<div class="tt-title">${Common.esc(f.countryName)}</div><div class="tt-meta">No recorded events</div>`;
      const parts = Object.entries(c.roles).filter(([, n]) => n > 0)
        .map(([r, n]) => `<span><svg width="14" height="14"><circle cx="7" cy="7" r="6" fill="${Common.COLOUR[r]}"/></svg> ${r} ${n}</span>`).join("");
      return `<div class="tt-title">${Common.esc(f.countryName)}</div>
        <div class="tt-meta">${d3.format(",")(c.n)} recorded event${c.n === 1 ? "" : "s"}</div>
        <div class="tt-roles">${parts}</div>
        <div class="tt-meta tt-hint">${f.countryId === country ? "Click to remove this filter" : "Click to show only this country"}</div>`;
    }

    let hoveredCountry = null;
    const near = (e, mx, my) => { const [x, y] = screen.get(e.id); return Math.hypot(x - mx, y - my) <= HOVER_RADIUS; };
    svg.on("mousemove", event => {
      const [mx, my] = Common.svgPoint(event, svg.node());
      let e = delaunayMatched ? matchedList[delaunayMatched.find(mx, my)] : null;   // a coloured dot first
      if (!e || !near(e, mx, my)) e = events[delaunay.find(mx, my)];
      if (near(e, mx, my)) {
        hoveredCountry = null;
        countryOutline.style("display", "none");
        setHovered(e);
        svg.style("cursor", "pointer");
        Common.showTooltip(event, Common.eventHtml(e));
        return;
      }
      setHovered(null);
      svg.style("cursor", null);
      const f = event.target.__data__;
      if (f && f.type === "Feature") {
        if (hoveredCountry !== f.countryId) countryOutline.attr("d", shapeOf(f.countryId));
        hoveredCountry = f.countryId;
        countryOutline.style("display", null);
        svg.style("cursor", "pointer");
        Common.showTooltip(event, countryHtml(f));
      } else {
        hoveredCountry = null;
        countryOutline.style("display", "none");
        Common.hideTooltip();
      }
    }).on("click", () => {   // d3.zoom swallows the click that ends a drag
      if (hovered) { if (opts.onSelect) opts.onSelect(hovered); }
      else if (hoveredCountry && opts.onCountry) opts.onCountry(hoveredCountry);
    }).on("mouseleave", () => {
      setHovered(null);
      hoveredCountry = null;
      countryOutline.style("display", "none");
      Common.hideTooltip();
    });

    // ----- state: selected event, country, colour mode, filters -----
    // matched: Set of events passing all filters, or null when there are none
    let country = null, lastMatched = null;
    function update(state, matched = null) {
      if (state.selected !== selected) {
        selected = state.selected;
        selRing.style("display", selected ? null : "none");
        placeDots();
      }
      if (state.country !== country) {
        country = state.country;
        countries.classed("picked", f => f.countryId === country);
        pickedOutline.style("display", country ? null : "none").attr("d", country ? shapeOf(country) : null);
        let to = d3.zoomIdentity;
        if (country) {
          const [[x0, y0], [x1, y1]] = path.bounds({ type: "FeatureCollection", features: land.filter(g => g.countryId === country) });
          const k = Math.max(1, Math.min(COUNTRY_ZOOM, COUNTRY_FILL / Math.max((x1 - x0) / W, (y1 - y0) / H)));
          to = d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
        }
        svg.transition().duration(900).call(zoom.transform, to);
      }
      if (state.colourBy === mode && matched === lastMatched) return;
      mode = state.colourBy;
      lastMatched = matched;
      matchedList = matched ? events.filter(e => matched.has(e)) : null;
      rebuildIndex();
      // matching dots on top, otherwise the usual role order
      const out = e => matched && !matched.has(e) ? 0 : 1;
      dots.sort((a, b) => out(a) - out(b) || drawIndex.get(a) - drawIndex.get(b));
      slices.transition().duration(800).attr("fill", Common.sliceFill(mode, matched));
    }

    return { update, highlight, info: { W, H } };
  }

  global.MapView = { create };
})(window);
