// infra.js
// "What was involved": which kinds of water infrastructure the event text
// mentions, compared across the three roles.
// - One row per infrastructure category (keyword match on title + description,
//   see data.js), plus "Not stated in text" for events that match none.
// - Each row has three thin bars, Trigger / Casualty / Weapon, on one shared
//   axis. A bar is the share of that role's events that mention the row
//   (e.g. 12% of Casualty events mention wells). Shares, because the roles are
//   very different in size (Casualty 1,553 events, Weapon 345): with raw
//   counts the Weapon bars would only show that Weapon is rare.
// - Grouped bars on one axis were chosen over three side-by-side columns:
//   the columns left at most 43 px per bar, the shared axis gives ~270 px.
// - Rows keep a fixed order (by total count in the full data), so they do not
//   jump around when the selection changes.
// - Colour by source: each bar is split into its ACLED part (dark) and the
//   rest (light); a small role dot at the start of each bar keeps the role.
// - Filters: clicking a row filters every view to events that mention it.
//   This chart counts with all filters EXCEPT its own two (what was involved,
//   role): filtering by "Wells" would otherwise turn the Wells row into 100%.
//   The picked row and roles stay strong, the others are dimmed.

(function (global) {
  "use strict";

  const ROLES = ["Trigger", "Casualty", "Weapon"];
  const LABEL_W = 186;     // row labels
  const BAR_X = LABEL_W + 16;
  const TOP = 28;          // axis tick labels
  const FOOT_H = 50;       // two lines of notes
  const NONE_GAP = 12;     // extra space above "Not stated in text"
  const RIGHT = 24;         // half a tick label, so the last one stays inside
  const MAX_ROW_H = 30;
  const SEG_GAP = 2;       // surface gap between the ACLED and non-ACLED parts

  // Bar from x0 to x1 with a rounded right end only (the data end).
  // Same path commands for every size, so transitions interpolate cleanly.
  function barPath(x0, x1, y, h) {
    const w = Math.max(0, x1 - x0), rr = Math.min(2, w / 2, h / 2);
    return `M${x0},${y}H${x0 + w - rr}A${rr},${rr} 0 0 1 ${x0 + w},${y + rr}` +
      `V${y + h - rr}A${rr},${rr} 0 0 1 ${x0 + w - rr},${y + h}H${x0}Z`;
  }

  const pct = v => v === 0 ? "0%" : v < 0.005 ? "<1%" : Math.round(v * 100) + "%";
  const fmt = d3.format(",");

  // opts.onHover(rowKey or null) is called when the hovered row changes;
  // opts.onPick(rowKey) when a row is clicked.
  function create(container, events, opts = {}) {
    const el = container.node();
    const W = el.clientWidth, H = el.clientHeight;

    const totalOf = k => events.filter(e => e.infra.includes(k.key)).length;
    const rowsDef = WC.INFRA.slice().sort((a, b) => totalOf(b) - totalOf(a)).concat([WC.INFRA_NONE]);
    const nRows = rowsDef.length;
    const rowH = Math.min(MAX_ROW_H, (H - TOP - FOOT_H - NONE_GAP) / nRows);
    const barH = Math.floor((rowH - 4) / 3) - 1;          // three bars and two 1 px gaps
    const groupH = 3 * barH + 2;
    const barY = j => (rowH - groupH) / 2 + j * (barH + 1);
    const rowY = i => TOP + i * rowH + (i === nRows - 1 ? NONE_GAP : 0);
    const plotBottom = rowY(nRows - 1) + rowH;
    const x = d3.scaleLinear().range([BAR_X, W - RIGHT]);

    // ----- numbers for a list of events -----
    function stats(list) {
      const roleN = Object.fromEntries(ROLES.map(r => [r, 0]));
      const cell = new Map(rowsDef.map(k => [k.key, Object.fromEntries(ROLES.map(r => [r, { n: 0, a: 0 }]))]));
      const rowN = new Map(rowsDef.map(k => [k.key, { n: 0, a: 0 }]));
      for (const e of list) {
        for (const r of e.roles) roleN[r]++;
        for (const k of e.infra) {
          rowN.get(k).n++; if (e.acled) rowN.get(k).a++;
          for (const r of e.roles) { const c = cell.get(k)[r]; c.n++; if (e.acled) c.a++; }
        }
      }
      return { roleN, cell, rowN };
    }

    // ----- SVG -----
    const svg = container.append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", "Grouped bar chart: share of each role's events that mention each kind of water infrastructure");
    const axis = svg.append("g");

    // top left: how many events each role has in the current selection, so a
    // bar of 80% out of 4 events is not read like 80% out of 1,500
    const nLabel = svg.append("g").attr("class", "role-n");
    nLabel.append("title").text("Events with each role in the current selection (the 100% of each bar)");
    const nItems = nLabel.selectAll("g").data(ROLES).join("g");
    nItems.append("circle").attr("r", 5).attr("cy", TOP - 12).attr("fill", r => Common.COLOUR[r]);
    const nText = nItems.append("text").attr("class", "axis-label strong").attr("y", TOP - 12).attr("dy", "0.35em").attr("x", 8);

    // rows
    const rows = svg.append("g").selectAll("g.infra-row").data(rowsDef).join("g")
      .attr("class", "infra-row").attr("transform", (k, i) => `translate(0,${rowY(i)})`);
    rows.append("rect").attr("class", "row-band").attr("x", 0).attr("width", W).attr("height", rowH)
      .attr("fill", "transparent");   // also set here: an SVG rect with no fill is black
    rows.append("text").attr("class", k => "infra-label" + (k.key === "none" ? " none" : ""))
      .attr("x", 0).attr("y", rowH / 2).attr("dy", "0.35em").text(k => k.label);
    svg.append("line").attr("class", "separator").attr("x1", 0).attr("x2", W)
      .attr("y1", rowY(nRows - 1) - NONE_GAP / 2).attr("y2", rowY(nRows - 1) - NONE_GAP / 2);

    // one bar per row x role, each made of two segments (ACLED part, rest)
    const cells = rows.selectAll("g.cell").data(k => ROLES.map((r, j) => ({ key: k.key, role: r, j }))).join("g")
      .attr("class", "cell");
    const seg = cells.selectAll("path").data(d => [{ ...d, part: 0 }, { ...d, part: 1 }]).join("path");
    const roleDot = cells.append("circle").attr("class", "role-dot")
      .attr("cx", BAR_X - 6).attr("cy", d => barY(d.j) + barH / 2).attr("r", 3)
      .attr("fill", d => Common.COLOUR[d.role]).attr("opacity", 0);

    // notes under the chart
    const foot = svg.append("text").attr("class", "caption").attr("y", H - FOOT_H + 18);
    foot.append("tspan").attr("x", 0).text("Bars: % of each role's events (totals top left) that mention it.");
    foot.append("tspan").attr("x", 0).attr("dy", "1.35em").text("Keyword match; one event can count in several rows.");

    // ----- draw / redraw -----
    let mode = "role", s = null;

    function share(d) { const n = s.roleN[d.role]; return n ? s.cell.get(d.key)[d.role].n / n : 0; }
    function segGeom(d) {
      const c = s.cell.get(d.key)[d.role], n = s.roleN[d.role] || 1;
      const all = x(c.n / n);
      if (mode === "role") return d.part === 0 ? [BAR_X, all] : [all, all];
      const split = x(c.a / n);
      const gap = c.a > 0 && c.a < c.n ? SEG_GAP / 2 : 0;
      return d.part === 0 ? [BAR_X, Math.max(BAR_X, split - gap)] : [Math.min(all, split + gap), all];
    }
    function segFill(d) {
      if (mode === "role") return Common.COLOUR[d.role];
      return d.part === 0 ? Common.COLOUR.acled : Common.COLOUR.other;
    }

    function render(list, animate) {
      s = stats(list);
      const maxShare = d3.max(rowsDef, k => d3.max(ROLES, r => share({ key: k.key, role: r }))) || 0.1;
      x.domain([0, maxShare]).nice(5);
      const t = animate ? svg.transition().duration(800).ease(d3.easeCubicInOut) : null;
      const tr = sel => t ? sel.transition(t) : sel;

      // vertical gridlines with % labels on top
      const ticks = x.ticks(5);
      axis.selectAll("line").data(ticks, v => v).join(
        enter => enter.append("line").attr("class", "gridline").attr("y1", TOP - 4).attr("y2", plotBottom).attr("x1", x).attr("x2", x))
        .call(sel => tr(sel).attr("x1", x).attr("x2", x));
      axis.selectAll("text").data(ticks, v => v).join(
        enter => enter.append("text").attr("class", "axis-label").attr("y", TOP - 12).attr("text-anchor", "middle").attr("x", x))
        .text(v => Math.round(v * 100) + "%")
        .call(sel => tr(sel).attr("x", x));

      // role totals, laid out left to right
      nText.text(r => fmt(s.roleN[r]));
      let nx = 5;
      nItems.attr("transform", function () { const x0 = nx; nx += 5 + 8 + this.querySelector("text").getComputedTextLength() + 12; return `translate(${x0},0)`; });

      tr(seg).attr("d", d => { const [a, b] = segGeom(d); return barPath(a, b, barY(d.j), barH); }).attr("fill", segFill);
      tr(roleDot).attr("opacity", mode === "source" ? 1 : 0);
    }

    // ----- hover: one tooltip per row -----
    function rowHtml(k) {
      const r = s.rowN.get(k.key);
      const lines = ROLES.map(role => {
        const c = s.cell.get(k.key)[role], n = s.roleN[role];
        const src = mode === "source" ? ` · ${fmt(c.a)} from ACLED` : "";
        return `<div><svg width="14" height="14"><circle cx="7" cy="7" r="6" fill="${Common.COLOUR[role]}"/></svg> ` +
          `${role}: ${fmt(c.n)} of ${fmt(n)} events (${n ? pct(c.n / n) : "–"})${src}</div>`;
      }).join("");
      const what = k.key === "none" ? "Events whose text names none of the categories above" : `Events whose text mentions ${k.label.toLowerCase()}`;
      return `<div class="tt-title">${Common.esc(k.label)}</div>
        <div class="tt-meta">${what}: ${fmt(r.n)}${mode === "source" ? ` (${fmt(r.a)} from ACLED)` : ""}</div>
        <div class="tt-lines">${lines}</div>
        <div class="tt-meta tt-hint">${k.key === picked ? "Click to remove this filter" : "Click to show only these events"}</div>`;
    }
    let hoveredRow = null;
    rows.on("click", (event, k) => { if (opts.onPick) opts.onPick(k.key); });
    rows.on("mousemove", function (event, k) {
      if (hoveredRow !== k) {
        hoveredRow = k;
        rows.classed("hover", d => d === k);
        if (opts.onHover) opts.onHover(k.key);
      }
      Common.showTooltip(event, rowHtml(k));
    }).on("mouseleave", () => {
      hoveredRow = null;
      rows.classed("hover", false);
      if (opts.onHover) opts.onHover(null);
      Common.hideTooltip();
    });

    let lastList = events, picked = null;
    render(events, false);

    // state.colourBy, state.infra (picked row), state.roles (picked roles);
    // `list` is the events passing every filter except infra and role.
    function update(state, list = events) {
      picked = state.infra;
      const roles = state.roles;
      rows.classed("picked", k => k.key === picked).classed("dim", k => picked && k.key !== picked);
      cells.classed("dim", d => roles.length > 0 && !roles.includes(d.role));
      if (state.colourBy === mode && list === lastList) return;
      mode = state.colourBy;
      lastList = list;
      render(list, true);
    }

    return { update, info: { W, H, rowH, barH } };
  }

  global.InfraView = { create };
})(window);
