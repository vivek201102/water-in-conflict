// common.js
// Pieces every view shares: colours, the role-slice drawing for dots, the
// tooltip, the legend. One definition, so all views encode things the same way.

(function (global) {
  "use strict";

  const COLOUR = {
    Trigger: "#E69F00", Casualty: "#0072B2", Weapon: "#CC79A7",
    acled: "#3d4a57", other: "#aab3bd",
    muted: "#d5dbe1",   // events outside the current filters (kept as context)
  };

  // The Pacific Institute's own definitions (worldwater.org/definitions-methods-sources)
  const ROLE_DEF = {
    Trigger: "When tensions or disputes over water resources cause or contribute to a conflict, such as when there is a dispute over the control of water or water systems, or when the lack of access to basic water services triggers violence.",
    Casualty: "When water resources, systems, or people are intentionally or incidentally harmed.",
    Weapon: "When water resources or water systems are deliberately used as tools or weapons in conflict.",
  };
  const SOURCE_DEF = {
    acled: "Entries whose source is ACLED (Armed Conflict Location & Event Data), a database of political violence and protest events.",
    other: "Entries from all other cited sources, such as news articles, books and reports.",
  };

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // A dot is drawn as equal pie slices, one per role (a single role = full circle).
  function slicesOf(e) {
    return e.roles.map((role, i) => ({ e, role, i, n: e.roles.length }));
  }
  function sliceArc(r) {
    return d3.arc().innerRadius(0).outerRadius(r)
      .startAngle(d => Math.PI + d.i * 2 * Math.PI / d.n)
      .endAngle(d => Math.PI + (d.i + 1) * 2 * Math.PI / d.n);
  }
  // matched: Set of events that pass the filters, or null when there are no filters
  function sliceFill(mode, matched = null) {
    return d => matched && !matched.has(d.e) ? COLOUR.muted
      : mode === "source" ? (d.e.acled ? COLOUR.acled : COLOUR.other) : COLOUR[d.role];
  }

  // ----- tooltip (one shared HTML element inside the stage) -----
  function roleChips(roles) {
    return roles.map(rl => `<span><svg width="14" height="14"><circle cx="7" cy="7" r="6" fill="${COLOUR[rl]}"/></svg> ${rl}</span>`).join("");
  }
  function eventHtml(e) {
    const listedAs = e.countryText !== e.country ? ` <span class="tt-meta">(listed as ${esc(e.countryText)})</span>` : "";
    const src = e.acled ? "ACLED" : esc(e.sources.length > 90 ? e.sources.slice(0, 90) + "…" : e.sources);
    return `<div class="tt-title">${esc(e.title)}</div>
      <div class="tt-meta">${esc(e.dateText)} · ${esc(e.country)}${listedAs}</div>
      <div class="tt-roles">${roleChips(e.roles)}</div>
      <div class="tt-meta">Source: ${src}</div>`;
  }
  function showTooltip(event, html) {
    const tip = d3.select("#tooltip").html(html).attr("hidden", null);
    const [sx, sy] = Stage.point(event);
    const box = tip.node().getBoundingClientRect();
    const w = box.width / Stage.scale, h = box.height / Stage.scale;
    let left = sx + 16, top = sy + 16;
    if (left + w > Stage.W - 8) left = sx - w - 16;
    if (top + h > Stage.H - 8) top = sy - h - 16;
    tip.style("left", left + "px").style("top", top + "px");
  }
  function hideTooltip() { d3.select("#tooltip").attr("hidden", true); }

  // Mouse position inside an SVG, in that SVG's own (unscaled) pixels.
  function svgPoint(event, svgNode) {
    const [sx, sy] = Stage.point(event);
    const stageBox = document.getElementById("stage").getBoundingClientRect();
    const svgBox = svgNode.getBoundingClientRect();
    return [sx - (svgBox.left - stageBox.left) / Stage.scale, sy - (svgBox.top - stageBox.top) / Stage.scale];
  }

  // ----- legend for the current colour mode; its items are also filter buttons -----
  // picked: the keys currently used as a filter (roles, or "acled"/"other")
  // onToggle(mode, key) is called when an item is clicked.
  function legend(container, mode, picked = [], onToggle = null) {
    const dot = (fill, fill2) => fill2
      ? `<svg width="16" height="16"><path d="M8 1 A7 7 0 0 0 8 15 Z" fill="${fill}"/><path d="M8 1 A7 7 0 0 1 8 15 Z" fill="${fill2}"/></svg>`
      : `<svg width="16" height="16"><circle cx="8" cy="8" r="7" fill="${fill}"/></svg>`;
    const items = mode === "source"
      ? [["acled", dot(COLOUR.acled), "From ACLED"], ["other", dot(COLOUR.other), "Other sources"]]
      : [["Trigger", dot(COLOUR.Trigger), "Trigger"], ["Casualty", dot(COLOUR.Casualty), "Casualty"], ["Weapon", dot(COLOUR.Weapon), "Weapon"],
         [null, dot(COLOUR.Trigger, COLOUR.Casualty), "Split dot = several roles"]];
    container.html(items.map(([key, sw, label]) => key
      ? `<button type="button" class="legend-item${picked.length && !picked.includes(key) ? " off" : ""}" data-key="${key}"
           aria-pressed="${picked.includes(key)}">${sw}${label}</button>`
      : `<span class="legend-item note">${sw}${label}</span>`).join(""));
    const tip = key => {
      const isRole = mode !== "source";
      const def = isRole ? `"${ROLE_DEF[key]}"` : SOURCE_DEF[key];
      const name = isRole ? `Water as ${key.toLowerCase()}` : (key === "acled" ? "From ACLED" : "Other sources");
      return `<div class="tt-title">${name}</div><div>${def}</div>` +
        (isRole ? `<div class="tt-meta">Pacific Institute definition. Some events have more than one role.</div>` : "") +
        `<div class="tt-meta tt-hint">${picked.includes(key) ? "Click to remove this filter" : "Click to show only these events"}</div>`;
    };
    container.selectAll("button")
      .on("click", function () { if (onToggle) onToggle(mode, this.dataset.key); })
      .on("mousemove", function (event) { showTooltip(event, tip(this.dataset.key)); })
      .on("mouseleave", hideTooltip);
  }

  global.Common = { COLOUR, ROLE_DEF, esc, slicesOf, sliceArc, sliceFill, eventHtml, showTooltip, hideTooltip, svgPoint, legend };
})(window);
