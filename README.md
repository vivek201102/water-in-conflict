# Water in conflict: trigger, casualty or weapon?

An interactive visualisation of the Pacific Institute's Water Conflict Chronology: 2,758 recorded events, from 2500 BC to mid-2025, in which water was a trigger of violence, a casualty of it, or a weapon. Made for CS7DS4 Data Visualization, Assignment 3 (Addressing Complexity), Trinity College Dublin, 2026–27.

**Live page:** https://vivek201102.github.io/water-in-conflict/

Best viewed in a desktop browser. The page is a fixed 1920 × 1080 layout that scales to fit the window, so full screen (F11) gives the largest view.

## What it shows

- **When:** a unit timeline, one dot per event, stacked by year (events before 2000 are grouped into five periods).
- **Where:** an equal-area world map with every event at its recorded coordinates.
- **What was involved:** which kinds of water infrastructure the event text mentions, as a share of each role's events.
- **Events:** the list of events in the current selection, with the full description and source on click.

Dots can be coloured by role or by source (ACLED vs other sources). Clicking a country, dragging across years, clicking a legend item or an infrastructure row filters every view; events outside the filters stay visible in grey.

## Run it locally

The page loads its data with `fetch`, so it needs a local web server rather than opening `index.html` directly:

```
python tools/serve.py
```

then open http://127.0.0.1:8765. Any static server pointed at `viz/` works too (for example `python -m http.server` from inside `viz/`).

## Folders

| Path | Contents |
|---|---|
| `viz/` | The visualisation: `index.html`, `css/`, `js/`, the data it loads (`data/`) and d3 v7.9.0 (`lib/`). This folder is what the live page serves. |
| `viz/js/data.js` | All data preparation: year parsing (BC dates, ranges, centuries), role parsing, ACLED flag, country lookup from coordinates, region, infrastructure keyword tags, and the data corrections. |
| `data/raw/` | The original downloads, unchanged. `viz/data/` holds identical copies. |
| `eda/` | Exploratory analysis in Python, used to understand the data before designing. Not used by the page. |
| `checks/` | Node scripts that verify the data preparation and record two design experiments (a no-overlap map layout that was rejected, and the country lookup speed-up). |
| `tools/serve.py` | Local preview server that disables browser caching. |

## Data preparation notes

- Corrections are applied in code (`viz/js/data.js`), never to the raw files. One event (Baba Dam, Ecuador) has its longitude sign fixed: the record has +79.54, which puts it in the Indian Ocean.
- Each event's country comes from its coordinates (point in polygon on Natural Earth 1:50m shapes). 53 points just off a coastline use the nearest country. Somaliland is counted as part of Somalia, as the Pacific Institute does.
- Events marked as "Raleigh et al." in the sources are flagged as coming from ACLED (1,412 events).
- Infrastructure categories come from keyword rules on title and description; an event can match several, and 815 match none.

## Data sources

- Pacific Institute (2025) Water Conflict Chronology. Pacific Institute, Oakland, CA. https://www.worldwater.org/water-conflict/ Accessed: 4 December 2026. Used here for educational, non-commercial purposes, as the Pacific Institute's data licensing terms allow (https://www.worldwater.org/data-licensing-and-commercial-use/).
- Natural Earth, Admin 0 – Countries, 1:50m (public domain). https://www.naturalearthdata.com/
- d3.js v7.9.0 (ISC licence). https://d3js.org/
