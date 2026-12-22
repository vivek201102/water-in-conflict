// timeline.js
// Unit timeline: one dot per event, stacked in a column above its year.
// - Before 2000 the record is sparse, so those events are grouped into five
//   era columns, separated from the yearly columns by a visible break.
// - Every column stacks DOTS_PER_ROW dots per row, so column height is
//   proportional to the number of events in every column (one common scale).
// - Colour by role: a dot is split into equal slices, one per role it has.
//   Colour by source: dark = taken from ACLED, light = any other source.
//   Switching mode moves each dot to its new place, so it can be followed.
// - Filters: events outside the filters turn grey and move to the top of their
//   column, so the matching events form a small stacked bar at the baseline
//   with the full total above it as context.
// - Dragging across the columns selects a range of years (snaps to columns).

(function (global) {
  "use strict";

  const ERAS = [
    { key: "era-bc", label: "BC", lo: -Infinity, hi: 0 },
    { key: "era-early", label: "1–1799", lo: 0, hi: 1800 },
    { key: "era-1800", label: "1800s", lo: 1800, hi: 1900 },
    { key: "era-1900", label: "1900–49", lo: 1900, hi: 1950 },
    { key: "era-1950", label: "1950–99", lo: 1950, hi: 2000 },
  ];
  const FIRST_YEAR = 2000;
  const DOTS_PER_ROW = 8;
  const ERA_W = 70;          // width of an era column (px)
  const BREAK_W = 40;        // gap between the era block and the yearly block
  const MARGIN = { top: 28, right: 8, bottom: 52, left: 56 };
  const HOVER_RADIUS = 10;   // px; hover finds the nearest dot within this distance

  const COMBO_ORDER = [
    "Trigger", "Trigger + Casualty", "Casualty", "Casualty + Weapon", "Weapon",
    "Trigger + Weapon", "Trigger + Casualty + Weapon",
  ];

  function columnKey(e, lastYear) {
    if (e.year >= FIRST_YEAR) return "y" + Math.min(e.year, lastYear);
    return ERAS.find(er => e.year >= er.lo && e.year < er.hi).key;
  }

  // opts.onHover(event or null) is called when the hovered dot changes;
  // opts.onSelect(event) when a dot is clicked;
  // opts.onYears({lo, hi, label} or null) when a range of years is brushed or cleared.
  function create(container, events, opts = {}) {
    const el = container.node();
    const W = el.clientWidth, H = el.clientHeight;
    const innerW = W - MARGIN.left - MARGIN.right;
    const innerH = H - MARGIN.top - MARGIN.bottom;
    const lastYear = d3.max(events, e => e.year);

    // ----- columns -----
    const nYears = lastYear - FIRST_YEAR + 1;
    const yearW = (innerW - ERAS.length * ERA_W - BREAK_W) / nYears;
    const cols = [];
    let x = 0;
    for (const er of ERAS) { cols.push({ key: er.key, label: er.label, lo: er.lo, hi: er.hi, x, w: ERA_W, era: true }); x += ERA_W; }
    const breakX = x + BREAK_W / 2;
    x += BREAK_W;
    for (let y = FIRST_YEAR; y <= lastYear; y++) {
      cols.push({ key: "y" + y, label: y === lastYear ? y + "*" : String(y), lo: y, hi: y === lastYear ? Infinity : y + 1, x, w: yearW, year: y });
      x += yearW;
    }
    const colByKey = new Map(cols.map(c => [c.key, c]));
    for (const e of events) e._col = columnKey(e, lastYear);
    const counts = d3.rollup(events, v => v.length, e => e._col);
    cols.forEach(c => { c.n = counts.get(c.key) || 0; });

    // ----- dot size: as large as fits, never larger than 6 px pitch -----
    const maxRows = Math.ceil(d3.max(cols, c => c.n) / DOTS_PER_ROW);
    const pitch = Math.min(6, (yearW - 6) / DOTS_PER_ROW, innerH / maxRows);
    const r = pitch * 0.4;     // dot diameter is 80% of the pitch, leaving a gap
    const rowsToY = rows => innerH - rows * pitch;

    // ----- position of every dot for a given colour mode -----
    // matching events first (bottom of the stack), then by source and/or role
    function orderKey(mode, matched) {
      const out = e => matched && !matched.has(e) ? 1 : 0;
      if (mode === "source") return e => [out(e), e.acled ? 1 : 0, COMBO_ORDER.indexOf(e.combo), e.id];
      return e => [out(e), COMBO_ORDER.indexOf(e.combo), e.id];
    }
    function positions(mode, matched = null) {
      const key = orderKey(mode, matched);
      const pos = new Map();
      for (const [colKey, list] of d3.group(events, e => e._col)) {
        const c = colByKey.get(colKey);
        const x0 = c.x + (c.w - DOTS_PER_ROW * pitch) / 2;
        list.sort((a, b) => { const ka = key(a), kb = key(b); for (let i = 0; i < ka.length; i++) { if (ka[i] !== kb[i]) return ka[i] - kb[i]; } return 0; });
        list.forEach((e, i) => {
          const row = Math.floor(i / DOTS_PER_ROW), col = i % DOTS_PER_ROW;
          pos.set(e.id, { x: x0 + col * pitch + pitch / 2, y: innerH - row * pitch - pitch / 2 });
        });
      }
      return pos;
    }

    // ----- SVG skeleton -----
    const svg = container.append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", "Unit timeline of recorded water conflict events, one dot per event, stacked by year");
    const g = svg.append("g").attr("transform", `translate(${MARGIN.left},${MARGIN.top})`);

    // gridlines every 100 events (same scale in every column)
    const maxN = d3.max(cols, c => c.n);
    const ticks = d3.range(100, maxN + 1, 100);
    const grid = g.append("g");
    grid.selectAll("line").data(ticks).join("line").attr("class", "gridline")
      .attr("x1", 0).attr("x2", innerW)
      .attr("y1", n => rowsToY(n / DOTS_PER_ROW)).attr("y2", n => rowsToY(n / DOTS_PER_ROW));
    grid.selectAll("text").data(ticks).join("text").attr("class", "axis-label")
      .attr("x", -8).attr("y", n => rowsToY(n / DOTS_PER_ROW)).attr("dy", "0.35em").attr("text-anchor", "end")
      .text(n => n);
    g.append("text").attr("class", "axis-label").attr("x", -8).attr("y", -14).attr("text-anchor", "end").text("events");

    // baseline, with a break between the era block and the yearly block
    g.append("line").attr("class", "baseline").attr("x1", 0).attr("x2", breakX - 8).attr("y1", innerH).attr("y2", innerH);
    g.append("line").attr("class", "baseline").attr("x1", breakX + 8).attr("x2", innerW).attr("y1", innerH).attr("y2", innerH);
    [-5, 3].forEach(dx => g.append("line").attr("class", "break-mark")
      .attr("x1", breakX + dx - 3).attr("x2", breakX + dx + 3).attr("y1", innerH + 7).attr("y2", innerH - 7));

    // column labels
    g.append("g").selectAll("text").data(cols).join("text")
      .attr("class", c => "axis-label" + (c.era ? " strong" : ""))
      .attr("x", c => c.x + c.w / 2).attr("y", innerH + 20).attr("text-anchor", "middle")
      .text(c => c.label);

    // captions under the two blocks
    const eraMid = (ERAS.length * ERA_W) / 2;
    g.append("text").attr("class", "caption").attr("x", eraMid).attr("y", innerH + 44).attr("text-anchor", "middle")
      .text("Before 2000: grouped by period");
    const yearsStart = ERAS.length * ERA_W + BREAK_W;
    g.append("text").attr("class", "caption").attr("x", yearsStart + (innerW - yearsStart) / 2).attr("y", innerH + 44).attr("text-anchor", "middle")
      .text(`From 2000: one column per year   ·   *${lastYear} covers events recorded up to mid-${lastYear}`);

    // totals above columns: every era column, and years with 100+ events
    const totalLabels = g.append("g").selectAll("text").data(cols.filter(c => c.era || c.n >= 100)).join("text")
      .attr("class", "count-label").attr("text-anchor", "middle")
      .attr("x", c => c.x + c.w / 2).attr("y", c => rowsToY(Math.ceil(c.n / DOTS_PER_ROW)) - 6)
      .text(c => d3.format(",")(c.n));

    // source-mode annotation, numbers computed from the data
    const byYear = d3.rollup(events.filter(e => e.year >= 2017 && e.year < lastYear), v => ({ n: v.length, a: v.filter(e => e.acled).length }), e => e.year);
    const shares = [...byYear.values()].map(d => d.a / d.n);
    const y21 = byYear.get(2021), y24 = byYear.get(2024);
    const riseShare = (y24.a - y21.a) / (y24.n - y21.n);
    const pct = v => Math.round(v * 100) + "%";
    const noteX = colByKey.get("y2001").x;
    const note = g.append("text").attr("class", "annotation").attr("opacity", 0).attr("y", rowsToY(310 / DOTS_PER_ROW));
    note.append("tspan").attr("x", noteX).attr("dy", 0)
      .text(`From 2017, ${pct(d3.min(shares))}–${pct(d3.max(shares))} of each year's entries come from ACLED, a conflict-event database.`);
    note.append("tspan").attr("x", noteX).attr("dy", "1.3em")
      .text(`ACLED entries make up ${pct(riseShare)} of the growth from 2021 (${y21.n} events) to 2024 (${y24.n}).`);

    // ----- dots -----
    const arc = Common.sliceArc(r);
    let mode = "role";
    let pos = positions(mode);

    const dots = g.append("g").selectAll("g.dot").data(events, e => e.id).join("g").attr("class", "dot")
      .attr("transform", e => `translate(${pos.get(e.id).x},${pos.get(e.id).y})`);
    const slices = dots.selectAll("path").data(Common.slicesOf).join("path").attr("d", arc)
      .attr("fill", Common.sliceFill(mode));

    // with filters on: how many events match, on top of each column's matching stack
    const matchLabels = g.append("g").attr("class", "match-labels");
    function drawMatchLabels(matched, t) {
      const n = matched ? d3.rollup([...matched], v => v.length, e => e._col) : new Map();
      const data = matched ? cols.filter(c => n.get(c.key)) : [];
      const y = c => rowsToY(Math.ceil(n.get(c.key) / DOTS_PER_ROW)) - 5;
      matchLabels.selectAll("text").data(data, c => c.key).join(
        enter => enter.append("text").attr("class", "match-label").attr("text-anchor", "middle")
          .attr("x", c => c.x + c.w / 2).attr("y", y).attr("opacity", 0),
        update => update,
        exit => exit.transition(t).attr("opacity", 0).remove())
        .text(c => d3.format(",")(n.get(c.key)))
        .transition(t).attr("y", y).attr("opacity", 1);
      // a total label too close to the match label gives way (e.g. 410 of 419)
      const clash = c => n.get(c.key) && Math.ceil(c.n / DOTS_PER_ROW) - Math.ceil(n.get(c.key) / DOTS_PER_ROW) < 4;
      totalLabels.transition(t).attr("opacity", c => clash(c) ? 0 : 1);
    }

    // ----- brush: drag across columns to pick a range of years -----
    const gBrush = g.append("g").attr("class", "brush");
    const brush = d3.brushX().extent([[0, 0], [innerW, innerH]]);
    let years = null;   // the range in the state
    const colsIn = rng => cols.filter(c => c.lo >= rng.lo && c.hi <= rng.hi);
    const extentOf = rng => { const cs = colsIn(rng); return cs.length ? [cs[0].x, cs[cs.length - 1].x + cs[cs.length - 1].w] : null; };
    brush.on("end", event => {
      if (!event.sourceEvent) return;           // moved by code, not by the user
      const sel = event.selection;
      if (!sel) {
        // a plain click: on a dot it opens the event and keeps the years;
        // on empty space it clears the years
        if (hovered) { gBrush.call(brush.move, years ? extentOf(years) : null); return; }
        if (years && opts.onYears) opts.onYears(null);
        return;
      }
      let picked = cols.filter(c => c.x + c.w / 2 >= sel[0] && c.x + c.w / 2 <= sel[1]);
      if (!picked.length) {
        const mid = (sel[0] + sel[1]) / 2;
        picked = [d3.least(cols, c => Math.abs(c.x + c.w / 2 - mid))];
      }
      const first = picked[0], last = picked[picked.length - 1];
      gBrush.call(brush.move, [first.x, last.x + last.w]);   // snap to whole columns
      if (opts.onYears) opts.onYears({ lo: first.lo, hi: last.hi, label: first === last ? first.label : `${first.label} to ${last.label}` });
    });
    gBrush.call(brush);

    const selRing = g.append("circle").attr("class", "select-ring").attr("r", r + 4).style("display", "none");
    const ring = g.append("circle").attr("class", "hover-ring").attr("r", r + 3).style("display", "none");
    let selected = null;

    // ----- hover: nearest dot within HOVER_RADIUS -----
    let delaunay = d3.Delaunay.from(events, e => pos.get(e.id).x, e => pos.get(e.id).y);
    let hovered = null;

    function highlight(e) {
      if (!e) { ring.style("display", "none"); return; }
      const p = pos.get(e.id);
      ring.style("display", null).attr("cx", p.x).attr("cy", p.y);
    }
    function setHovered(e, event) {
      if (e) Common.showTooltip(event, Common.eventHtml(e)); else Common.hideTooltip();
      if (e === hovered) return;
      hovered = e;
      highlight(e);
      if (opts.onHover) opts.onHover(e);
    }

    svg.on("mousemove", event => {
      const [px, py] = Common.svgPoint(event, svg.node());
      const mx = px - MARGIN.left, my = py - MARGIN.top;
      const e = events[delaunay.find(mx, my)];
      const p = pos.get(e.id);
      const hit = Math.hypot(p.x - mx, p.y - my) <= HOVER_RADIUS ? e : null;
      setHovered(hit, event);
      gBrush.select(".overlay").style("cursor", hit ? "pointer" : null);   // otherwise the brush crosshair
    }).on("mouseleave", () => setHovered(null))
      .on("click", () => { if (hovered && opts.onSelect) opts.onSelect(hovered); });

    function placeSelRing(transition) {
      if (!selected) { selRing.style("display", "none"); return; }
      const p = pos.get(selected.id);
      selRing.style("display", null);
      (transition ? selRing.transition(transition) : selRing).attr("cx", p.x).attr("cy", p.y);
    }

    // ----- state: selected event, years, colour mode, filters -----
    // matched: Set of events passing all filters, or null when there are none
    let lastMatched = null;
    function update(state, matched = null) {
      if (state.selected !== selected) { selected = state.selected; placeSelRing(null); }
      if (state.years !== years) {
        years = state.years;
        gBrush.call(brush.move, years ? extentOf(years) : null);
      }
      if (state.colourBy === mode && matched === lastMatched) return;
      mode = state.colourBy;
      lastMatched = matched;
      pos = positions(mode, matched);
      delaunay = d3.Delaunay.from(events, e => pos.get(e.id).x, e => pos.get(e.id).y);
      setHovered(null);
      const t = svg.transition().duration(1000).ease(d3.easeCubicInOut);
      dots.transition(t).attr("transform", e => `translate(${pos.get(e.id).x},${pos.get(e.id).y})`);
      slices.transition(t).attr("fill", Common.sliceFill(mode, matched));
      drawMatchLabels(matched, t);
      note.transition(t).attr("opacity", mode === "source" ? 1 : 0);
      placeSelRing(t);
    }

    return { update, highlight, info: { W, H, pitch, r, yearW, maxRows } };
  }

  global.Timeline = { create };
})(window);
