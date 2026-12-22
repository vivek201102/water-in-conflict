"""Exploratory overview of the Pacific Institute Water Conflict Chronology.

Run from the Assignment 3 folder:  python eda/eda_overview.py
Writes PNG figures to eda/figures/ and prints summary tables.
"""
import re
from pathlib import Path

import geopandas as gpd
import matplotlib.pyplot as plt
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "eda" / "figures"
OUT.mkdir(parents=True, exist_ok=True)

ROLES = ["Trigger", "Weapon", "Casualty"]
ROLE_COLOURS = {"Trigger": "#E69F00", "Casualty": "#0072B2", "Weapon": "#CC79A7"}  # Okabe-Ito, as in A2

plt.rcParams.update({"font.size": 9, "axes.spines.top": False, "axes.spines.right": False,
                     "figure.dpi": 130, "savefig.bbox": "tight"})


def parse_year(s: str):
    """Start year of an entry; BC years negative. Returns None if no year can be read."""
    s = str(s).strip()
    bc = bool(re.search(r"\bBCE?\b", s))
    decade = re.search(r"\b(\d{3,4})s\b", s)
    if decade:
        return int(decade.group(1))
    m = re.search(r"\d{1,4}", s)
    if not m:
        return None
    y = int(m.group(0))
    return -y if bc else y


def precision(s: str):
    s = str(s).strip()
    if re.fullmatch(r"\d{4}", s):
        return "single year"
    if re.fullmatch(r"\d{4}\s*-\s*\d{4}", s):
        return "year range"
    return "approximate / ancient"


df = pd.read_csv(RAW / "water_conflict_chronology.csv")
df["year"] = df["Date"].map(parse_year)
df["date_precision"] = df["Date"].map(precision)
df["roles"] = df["Conflict Type"].str.split(r"\s*,\s*").map(lambda l: tuple(r for r in ROLES if r in l))
df["n_roles"] = df["roles"].map(len)
df["combo"] = df["roles"].map(" + ".join)
df["multi_country"] = df["Country"].str.contains(",")
df["acled"] = df["Sources"].str.contains("Raleigh", case=False)  # ACLED is cited as Raleigh et al. 2010

# Region: nearest Natural Earth country polygon to each event's coordinates,
# collapsed to the Pacific Institute's Level II regions.
world = gpd.read_file(RAW / "ne_110m_admin_0_countries.geojson")[["ADMIN", "SUBREGION", "geometry"]]
pts = gpd.GeoDataFrame(df[[]], geometry=gpd.points_from_xy(df.Longitude, df.Latitude), crs="EPSG:4326")
joined = gpd.sjoin_nearest(pts.to_crs("EPSG:6933"), world.to_crs("EPSG:6933"), how="left")
joined = joined[~joined.index.duplicated()]
AFRICA_SSA = {"Eastern Africa", "Western Africa", "Middle Africa", "Southern Africa"}
LATAM = {"South America", "Central America", "Caribbean"}
def to_region(sub):
    if sub in AFRICA_SSA:
        return "Sub-Saharan Africa"
    if sub in LATAM:
        return "Latin America & Caribbean"
    if sub == "Northern America":
        return "North America"
    return sub
df["region"] = joined["SUBREGION"].map(to_region)

print("Rows:", len(df))
print("\nDate precision:\n", df["date_precision"].value_counts())
print("\nRole combinations:\n", df["combo"].value_counts())
print("\nMulti-country rows:", df["multi_country"].sum())
print("\nEvents by derived region (all years):\n", df["region"].value_counts())

modern = df[df["year"] >= 2000]

# ---------- F1: the whole timeline, and the recording boom ----------
fig, (a, b) = plt.subplots(1, 2, figsize=(11, 3.2), gridspec_kw={"width_ratios": [1, 1.6]})
eras = pd.cut(df["year"], [-3000, 0, 1800, 1900, 1950, 2000, 2010, 2026], right=False,
              labels=["BC", "0-1799", "1800s", "1900-49", "1950-99", "2000-09", "2010-25"])
eras.value_counts().sort_index().plot.bar(ax=a, color="#777")
a.set_title("F1a. Entries per era (whole chronology)")
a.set_xlabel("")
a.tick_params(axis="x", rotation=35)
per_year = modern.groupby("year").agg(total=("Title", "size"), acled=("acled", "sum"))
b.bar(per_year.index, per_year.total, color="#bbb", label="all entries")
b.bar(per_year.index, per_year.acled, color="#555", label="entries sourced from ACLED")
b.set_title("F1b. Entries per year since 2000 (2025 covers only part of the year)")
b.legend(frameon=False)
fig.savefig(OUT / "F1_timeline.png")

# ---------- F2: roles and their overlaps ----------
fig, (a, b) = plt.subplots(1, 2, figsize=(11, 3))
tags = df.explode("roles")["roles"].value_counts().reindex(ROLES)
a.barh(tags.index, tags.values, color=[ROLE_COLOURS[r] for r in tags.index])
a.set_title("F2a. Role tags (an event can carry more than one)")
for i, v in enumerate(tags.values):
    a.text(v, i, f" {v}", va="center")
combos = df["combo"].value_counts()
b.barh(combos.index[::-1], combos.values[::-1], color="#555")
b.set_title("F2b. Exact role combinations per event")
for i, v in enumerate(combos.values[::-1]):
    b.text(v, i, f" {v}", va="center")
fig.savefig(OUT / "F2_roles.png")

# ---------- F3: role mix over time ----------
fig, ax = plt.subplots(figsize=(8, 3))
role_year = modern.explode("roles").groupby(["year", "roles"]).size().unstack(fill_value=0)
for r in ROLES:
    ax.plot(role_year.index, role_year[r], color=ROLE_COLOURS[r], label=r, lw=2)
ax.set_title("F3. Events tagged with each role, per year since 2000")
ax.legend(frameon=False)
fig.savefig(OUT / "F3_roles_over_time.png")

# ---------- F4: where, by role ----------
fig, axes = plt.subplots(1, 3, figsize=(14, 3.2))
for ax, r in zip(axes, ROLES):
    world.plot(ax=ax, color="#eee", edgecolor="#ccc", lw=0.3)
    sub = df[df["roles"].map(lambda t: r in t)]
    ax.scatter(sub.Longitude, sub.Latitude, s=4, alpha=0.35, color=ROLE_COLOURS[r])
    ax.set_title(f"F4. {r} ({len(sub)} events)")
    ax.set_xlim(-130, 160); ax.set_ylim(-45, 70); ax.set_axis_off()
fig.savefig(OUT / "F4_map_by_role.png")

# ---------- F5: region x year ----------
fig, ax = plt.subplots(figsize=(10, 4))
ry = modern.groupby(["region", "year"]).size().unstack(fill_value=0)
ry = ry.loc[ry.sum(axis=1).sort_values(ascending=False).index]
im = ax.imshow(ry.values, aspect="auto", cmap="Greys")
ax.set_yticks(range(len(ry.index)), ry.index)
ax.set_xticks(range(0, len(ry.columns), 5), [int(c) for c in ry.columns[::5]])
ax.set_title("F5. Events per derived region and year since 2000")
fig.colorbar(im, ax=ax, label="events")
fig.savefig(OUT / "F5_region_year.png")

# ---------- F6: top countries ----------
fig, ax = plt.subplots(figsize=(6, 4.5))
top = df["Country"].value_counts().head(20)[::-1]
ax.barh(top.index, top.values, color="#555")
ax.set_title("F6. Top 20 'Country' strings (some list several countries)")
fig.savefig(OUT / "F6_top_countries.png")

# ---------- F7: what the descriptions talk about ----------
KEYWORDS = {
    "dam": r"\bdams?\b", "well / borehole": r"(?<!as )\b(?:wells?|boreholes?)\b(?! as)", "pipeline / pipe": r"\bpip(?:e|es|eline|elines)\b",
    "canal": r"\bcanals?\b", "reservoir": r"\breservoirs?\b", "irrigation": r"\birrigat", "treatment / desalination plant": r"\b(?:treatment|desalination)\b",
    "water tank / tower": r"\bwater (?:tanks?|towers?)\b", "pumping station / pump": r"\bpump", "river": r"\brivers?\b",
    "protest": r"\bprotest", "farmer": r"\bfarmers?\b", "herder / pastoralist": r"\b(?:herders?|pastoralist)", "drought": r"\bdrought",
    "airstrike / drone / shelling": r"\b(?:air ?strikes?|drones?|shell(?:ing|ed|s)?)\b",
}
text = (df["Title"] + " " + df["Description"]).str.lower()
kw = pd.Series({k: text.str.contains(p, regex=True).sum() for k, p in KEYWORDS.items()}).sort_values()
fig, ax = plt.subplots(figsize=(6, 4))
ax.barh(kw.index, kw.values, color="#555")
ax.set_title("F7. Entries whose title/description mention ...")
fig.savefig(OUT / "F7_keywords.png")

print("\nKeyword hits:\n", kw.sort_values(ascending=False))
print("\nDescription length (chars):\n", df["Description"].str.len().describe().round(0))
print("\nACLED-sourced share by year (2017+):\n", (modern[modern.year >= 2017].groupby("year")["acled"].mean().round(2)))
df.drop(columns=["roles"]).to_csv(ROOT / "eda" / "eda_enriched.csv", index=False)
print("\nFigures written to", OUT)
