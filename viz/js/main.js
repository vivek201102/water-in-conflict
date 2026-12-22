// main.js
// Loads the data, prepares it (data.js), builds the views and keeps one shared
// "state". When the state changes, every view is told and redraws itself.
//
// Filters (all combine with AND):
//   country  click a country on the map, or "Show only ..." in an opened event
//   years    drag across columns in the timeline
//   roles    click legend items in Role mode (an event matches if it has any picked role)
//   source   click a legend item in Source mode
//   infra    click a row in "What was involved"
// Events outside the filters stay visible in grey (focus + context). The infra
// chart counts with every filter except its own two (infra, roles).

(async function () {
  "use strict";

  const t0 = performance.now();
  const [rows, world] = await Promise.all([
    d3.csv("data/water_conflict_chronology.csv"),
    d3.json("data/countries_50m.geojson"),
  ]);
  const tLoaded = performance.now();
  const data = WC.prepare(rows, world, d3);
  const tPrepared = performance.now();
  const events = data.events;
  const fmt = d3.format(",");

  const minYear = d3.min(events, e => e.year), maxYear = d3.max(events, e => e.year);
  d3.select("#subtitle").text(
    `${fmt(events.length)} events in which water was linked to violence, ${Math.abs(minYear)} BC – ${maxYear}. ` +
    `Data: Pacific Institute Water Conflict Chronology (2025).`
  );

  // ----- shared state -----
  // colourBy: "role" | "source"; selected: the event opened in the Events list
  const NO_FILTERS = { country: null, years: null, roles: [], source: null, infra: null };
  const state = { colourBy: "role", selected: null, ...NO_FILTERS };
  const bus = d3.dispatch("change");
  function setState(patch) {
    Object.assign(state, patch);
    bus.call("change", null, state);
  }

  // ----- filtering -----
  const TESTS = {
    country: (e, s) => !s.country || e.countryId === s.country,
    years: (e, s) => !s.years || (e.year >= s.years.lo && e.year < s.years.hi),
    roles: (e, s) => !s.roles.length || e.roles.some(r => s.roles.includes(r)),
    source: (e, s) => !s.source || (s.source === "acled") === e.acled,
    infra: (e, s) => !s.infra || e.infra.includes(s.infra),
  };
  const active = s => Object.keys(TESTS).filter(k => k === "roles" ? s.roles.length : s[k]);
  const pass = (s, keys) => e => keys.every(k => TESTS[k](e, s));

  // Filtered lists are rebuilt only when a filter changed, so views can tell
  // "same list" from "new list" by identity and skip work.
  let cacheKey = null, filtered = null;
  function filterResult(s) {
    const key = JSON.stringify([s.country, s.years && s.years.label, s.roles, s.source, s.infra]);
    if (key === cacheKey) return filtered;
    cacheKey = key;
    const on = active(s);
    const list = on.length ? events.filter(pass(s, on)) : events;
    const infraOn = on.filter(k => k !== "infra" && k !== "roles");
    filtered = {
      list,
      matched: on.length ? new Set(list) : null,
      forInfra: infraOn.length ? events.filter(pass(s, infraOn)) : events,
    };
    return filtered;
  }

  // ----- views -----
  // Hovering an event in one view rings it in the others; clicking opens it.
  let timeline, map, details;
  const hoverEvent = from => e => {
    if (from !== timeline) timeline.highlight(e);
    if (map && from !== map) map.highlight(e);
    if (details && from !== details) details.highlight(e);
  };
  const select = e => setState({ selected: e === state.selected ? null : e });
  const pickCountry = id => setState({ country: state.country === id ? null : id });

  timeline = Timeline.create(d3.select("#timeline"), events, {
    onHover: e => hoverEvent(timeline)(e), onSelect: select, onYears: years => setState({ years }),
  });
  map = MapView.create(d3.select("#map"), events, data.world, {
    onHover: e => hoverEvent(map)(e), onSelect: select, onCountry: pickCountry,
  });
  const infra = InfraView.create(d3.select("#infra"), events, {
    onPick: key => setState({ infra: state.infra === key ? null : key }),
  });
  details = DetailsView.create(d3.select("#details"), events, {
    onHover: e => hoverEvent(details)(e), onSelect: e => setState({ selected: e }), onCountry: pickCountry,
  });

  // ----- legend (also a filter), colour-mode switch, filter chips -----
  function toggleLegend(mode, key) {
    if (mode === "source") setState({ source: state.source === key ? null : key });
    else setState({ roles: state.roles.includes(key) ? state.roles.filter(r => r !== key) : [...state.roles, key] });
  }
  const drawLegend = s => Common.legend(d3.select("#legend"), s.colourBy,
    s.colourBy === "source" ? (s.source ? [s.source] : []) : s.roles, toggleLegend);

  const countryName = new Map(events.map(e => [e.countryId, e.country]));
  const infraLabel = new Map([...WC.INFRA, WC.INFRA_NONE].map(k => [k.key, k.label]));
  const HINT = "To filter: click a country, drag across years, or click a legend item or a row in What was involved";
  function drawChips(s) {
    const chips = [];
    if (s.country) chips.push(["country", "Where", countryName.get(s.country)]);
    if (s.years) chips.push(["years", "When", s.years.label]);
    if (s.roles.length) chips.push(["roles", "Role", s.roles.join(" or ")]);
    if (s.infra) chips.push(["infra", "Involved", infraLabel.get(s.infra)]);
    if (s.source) chips.push(["source", "Source", s.source === "acled" ? "ACLED" : "Other sources"]);
    const bar = d3.select("#filters");
    if (!chips.length) { bar.html(`<span class="filter-hint">${HINT}</span>`); return; }
    bar.html(chips.map(([key, what, value]) =>
      `<button type="button" class="chip" data-key="${key}" title="Remove this filter">` +
      `<span class="chip-what">${what}:</span> <span class="chip-value">${Common.esc(value)}</span><span class="chip-x" aria-hidden="true">×</span></button>`).join("") +
      `<button type="button" class="chip-clear">Clear all</button>`);
    bar.selectAll(".chip").on("click", function () { setState({ [this.dataset.key]: NO_FILTERS[this.dataset.key] }); });
    bar.select(".chip-clear").on("click", () => setState({ ...NO_FILTERS }));
  }

  bus.on("change.views", s => {
    const f = filterResult(s);
    timeline.update(s, f.matched);
    map.update(s, f.matched);
    infra.update(s, f.forInfra);
    details.update(s, f.list);
    drawLegend(s);
    drawChips(s);
    d3.selectAll("#colour-by button").attr("aria-pressed", function () { return String(this.dataset.mode === s.colourBy); });
  });
  d3.selectAll("#colour-by button").on("click", function () { setState({ colourBy: this.dataset.mode }); });
  // ----- headline: the recent rise, and how much of it is one source (computed) -----
  const TREND_FROM = 2021, TREND_TO = maxYear - 1;   // the last full year
  const inYear = y => events.filter(e => e.year === y);
  const a = inYear(TREND_FROM), b = inYear(TREND_TO);
  const acledRise = (b.filter(e => e.acled).length - a.filter(e => e.acled).length) / (b.length - a.length);
  d3.select("#headline").text(`Recorded events rose from ${fmt(a.length)} in ${TREND_FROM} to ${fmt(b.length)} in ${TREND_TO}; ` +
    `${Math.round(acledRise * 100)}% of that rise is entries from one database, ACLED.`);
  bus.on("change.headline", s => d3.select("#headline").classed("faded", s.colourBy === "source"));

  // ----- "How to read" panel -----
  d3.select("#howto-roles").html(WC.ROLES.map(r =>
    `<dt><svg width="14" height="14"><circle cx="7" cy="7" r="6" fill="${Common.COLOUR[r]}"/></svg> ${r}</dt><dd>"${Common.ROLE_DEF[r]}"</dd>`).join(""));
  const howto = d3.select("#howto"), howtoBtn = d3.select("#howto-btn");
  function showHowto(open) {
    howto.attr("hidden", open ? null : true);
    howtoBtn.attr("aria-expanded", String(open));
  }
  howtoBtn.on("click", ev => { ev.stopPropagation(); showHowto(howto.attr("hidden") !== null); });
  d3.select("#stage").on("click.howto", ev => { if (!howto.node().contains(ev.target)) showHowto(false); });

  d3.select(window).on("keydown", ev => {
    if (ev.key !== "Escape") return;
    if (howto.attr("hidden") === null) showHowto(false);
    else if (state.selected) setState({ selected: null });
  });
  drawLegend(state);
  drawChips(state);

  // build time, for the checks (shown nowhere on the page)
  const ms = v => String(Math.round(v));
  Object.assign(document.body.dataset, { loadMs: ms(tLoaded - t0), prepareMs: ms(tPrepared - tLoaded), viewsMs: ms(performance.now() - tPrepared) });
})();
