// details.js
// "Events": the list of events that pass the current filters, newest first. Each row shows the role dot, title, date and country.
// - Hovering a row rings the same event in the timeline and the map.
// - Clicking a row (or a dot in the timeline or map) opens it: full title,
//   description, source and how its location was matched to a country, with
//   a button to filter to that country (small countries are hard to click on
//   the map, e.g. Palestine is covered by its own dots).
// The list is built as one HTML string with one set of listeners on the list
// itself: 2,758 rows built element by element took ~400 ms, this takes a few.

(function (global) {
  "use strict";

  const fmt = d3.format(",");
  const esc = s => Common.esc(s);
  const DOT = 14;

  // opts.onHover(event or null), opts.onSelect(event or null), opts.onCountry(countryId)
  function create(container, events, opts = {}) {
    const head = container.append("div").attr("class", "list-head");
    const list = container.append("ol").attr("class", "event-list");
    const listEl = list.node();
    const byId = new Map(events.map(e => [String(e.id), e]));
    const newestFirst = (a, b) => b.year - a.year || b.id - a.id;
    const arc = Common.sliceArc(DOT / 2 - 1);

    let mode = "role", selected = null, hovered = null, lastList = null, lastRendered = null, country = null;

    function dotSvg(e) {
      const fill = Common.sliceFill(mode);
      const paths = Common.slicesOf(e).map(d => `<path d="${arc(d)}" fill="${fill(d)}"/>`).join("");
      return `<svg class="row-dot" width="${DOT}" height="${DOT}" viewBox="${-DOT / 2} ${-DOT / 2} ${DOT} ${DOT}" aria-hidden="true">${paths}</svg>`;
    }
    function rowHtml(e) {
      return `<li class="event-row" data-id="${e.id}"><button type="button" class="row-main" aria-expanded="false">` +
        `<span class="row-dot-wrap">${dotSvg(e)}</span><span class="row-text">` +
        `<span class="row-title">${esc(e.title)}</span><span class="row-meta">${esc(e.dateText)} · ${esc(e.country)}</span>` +
        `</span></button><div class="row-detail" hidden></div></li>`;
    }
    function detailHtml(e) {
      const listedAs = e.countryText !== e.country ? ` (listed in the source as ${esc(e.countryText)})` : "";
      const located = e.locMethod === "inside"
        ? `Coordinates fall inside ${esc(e.country)}${listedAs}.`
        : `Coordinates are just off the coast; nearest country is ${esc(e.country)}${listedAs}.`;
      const infra = e.infra[0] === WC.INFRA_NONE.key ? "None named in the text"
        : e.infra.map(k => WC.INFRA.find(i => i.key === k).label).join(", ");
      return `<p class="row-desc">${esc(e.description)}</p>
        <dl class="row-facts">
          <dt>Role</dt><dd>${e.roles.join(", ")}</dd>
          <dt>Involved</dt><dd>${esc(infra)}</dd>
          <dt>Location</dt><dd>${located}
            <button type="button" class="link-btn" data-country="${esc(e.countryId)}">${country === e.countryId ? "Show all countries" : `Show only ${esc(e.country)}`}</button></dd>
          <dt>Source</dt><dd>${esc(e.sources)}${e.acled ? " (ACLED)" : ""}</dd>
        </dl>`;
    }
    const rowOf = e => e && listEl.querySelector(`li[data-id="${e.id}"]`);

    function render(items) {
      const shown = items.slice().sort(newestFirst);
      const n = `${fmt(shown.length)}${shown.length < events.length ? ` of ${fmt(events.length)}` : ""} event${shown.length === 1 && shown.length === events.length ? "" : "s"}`;
      head.html(`<b>${n}</b> · newest first · click one for details`);
      const keep = items === lastRendered ? listEl.scrollTop : 0;   // a new filter starts at the top
      listEl.innerHTML = shown.length ? shown.map(rowHtml).join("")
        : `<li class="empty">No events match these filters. Remove one of the filters above.</li>`;
      listEl.scrollTop = keep;
      lastRendered = items;
      if (selected) open(selected, false);
      if (hovered) highlight(hovered);
    }

    function open(e, scroll = true) {
      const prev = listEl.querySelector("li.open");
      if (prev) {
        prev.classList.remove("open");
        prev.querySelector(".row-main").setAttribute("aria-expanded", "false");
        const det = prev.querySelector(".row-detail"); det.innerHTML = ""; det.hidden = true;
      }
      const li = rowOf(e);
      if (!li) return;
      li.classList.add("open");
      li.querySelector(".row-main").setAttribute("aria-expanded", "true");
      const det = li.querySelector(".row-detail"); det.innerHTML = detailHtml(e); det.hidden = false;
      if (!scroll) return;
      // scroll the list itself (not the page) so the opened row is in view
      const top = li.offsetTop, bottom = top + li.offsetHeight, view = listEl.clientHeight;
      if (top < listEl.scrollTop || bottom > listEl.scrollTop + view) {
        listEl.scrollTop = li.offsetHeight > view ? top : Math.max(0, Math.min(top - 8, bottom - view + 8));
      }
    }

    // An event hovered in another view gets a light background here.
    function highlight(e) {
      const prev = listEl.querySelector("li.hover");
      if (prev) prev.classList.remove("hover");
      const li = rowOf(e);
      if (li) li.classList.add("hover");
    }

    // ----- listeners on the list (one set for all rows) -----
    const eventAt = target => {
      const btn = target.closest(".row-main");
      return btn ? byId.get(btn.parentNode.dataset.id) : null;
    };
    list.on("click", ev => {
      const btn = ev.target.closest("[data-country]");
      if (btn) { if (opts.onCountry) opts.onCountry(btn.dataset.country); return; }
      const e = eventAt(ev.target);
      if (e && opts.onSelect) opts.onSelect(e === selected ? null : e);
    }).on("mouseover", ev => {
      const e = eventAt(ev.target);
      if (e !== hovered) { hovered = e; if (opts.onHover) opts.onHover(e); }
    }).on("mouseleave", () => {
      if (hovered) { hovered = null; if (opts.onHover) opts.onHover(null); }
    });

    function update(state, items = events) {
      if (state.country !== country) {
        country = state.country;
        const open = listEl.querySelector("li.open");
        if (open) open.querySelector(".row-detail").innerHTML = detailHtml(byId.get(open.dataset.id));
      }
      const modeChanged = state.colourBy !== mode;
      mode = state.colourBy;
      if (state.selected !== selected) { selected = state.selected; if (items === lastList && !modeChanged) open(selected); }
      if (items !== lastList || modeChanged) { lastList = items; render(items); }
    }

    lastList = events;
    render(events);
    return { update, highlight };
  }

  global.DetailsView = { create };
})(window);
