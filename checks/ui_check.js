// Browser test of the interactions, at two window sizes, using headless Chrome.
// Needs puppeteer-core (npm install puppeteer-core) and the page served at
// http://127.0.0.1:8765 (python tools/serve.py). Optional screenshot folder:
//   node checks/ui_check.js [screenshot folder]
const puppeteer = require("puppeteer-core");
const OUT = process.argv[2];
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const URL = process.env.PAGE_URL || "http://127.0.0.1:8765/index.html";   // or the live page
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--hide-scrollbars"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  let failed = 0;
  const check = (label, ok, detail = "") => { if (!ok) failed++; console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${detail ? " (" + detail + ")" : ""}`); };

  const count = () => page.evaluate(() => document.querySelector(".list-head b").textContent);
  const chips = () => page.evaluate(() => [...document.querySelectorAll("#filters .chip")].map(c => c.dataset.key).join(","));
  const load = async (w, h) => {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.goto(URL, { waitUntil: "networkidle0" });
    await page.waitForSelector("#details li.event-row");
  };

  for (const [w, h] of [[1536, 730], [1920, 1080]]) {
    console.log(`window ${w} x ${h}`);
    await load(w, h);
    const t = await page.evaluate(() => ({ ...document.body.dataset }));
    console.log(`  load ${t.loadMs} ms, prepare ${t.prepareMs} ms, views ${t.viewsMs} ms`);
    check("all events listed", (await count()) === "2,758 events");
    check("headline computed from the data", await page.evaluate(() => /from 140 in 2021 to 419 in 2024; 90%/.test(document.querySelector("#headline").textContent)));
    await page.click("#howto-btn"); await wait(100);
    const howtoOpen = await page.evaluate(() => !document.querySelector("#howto").hidden && document.querySelectorAll("#howto-roles dt").length === 3);
    await page.keyboard.press("Escape"); await wait(50);
    check("How to read opens with 3 definitions and closes with Escape", howtoOpen && await page.evaluate(() => document.querySelector("#howto").hidden));

    // hover a list row: the same event is ringed in the timeline and the map
    const ringOk = await page.evaluate(() => {
      const li = document.querySelectorAll("#details li.event-row")[3];
      li.querySelector(".row-main").dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      const id = +li.dataset.id;
      const at = (ring, dots) => {
        const r = document.querySelector(ring); if (r.style.display === "none") return false;
        const d = [...document.querySelectorAll(dots)].find(g => g.__data__.id === id);
        const a = r.getBoundingClientRect(), b = d.getBoundingClientRect();
        return Math.hypot(a.left + a.width / 2 - b.left - b.width / 2, a.top + a.height / 2 - b.top - b.height / 2) < 1.5;
      };
      return at("#timeline .hover-ring", "#timeline g.dot") && at("#map .hover-ring", "#map g.dot");
    });
    check("list hover rings the event in timeline and map", ringOk);

    // click a country on the map (Brazil, away from dots) -> country filter
    const br = await page.evaluate(() => {
      const p = [...document.querySelectorAll("#map path.country")].find(p => p.__data__.properties.NAME === "Brazil");
      const r = p.getBoundingClientRect();
      const dots = [...document.querySelectorAll("#map g.dot")].map(g => { const b = g.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
      for (let fy = 0.2; fy < 0.8; fy += 0.05) for (let fx = 0.2; fx < 0.8; fx += 0.05) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        if (document.elementFromPoint(x, y) === p && dots.every(([a, b]) => Math.hypot(a - x, b - y) > 12 * Stage.scale)) return { x, y };
      }
    });
    await page.mouse.move(br.x, br.y); await wait(50); await page.mouse.click(br.x, br.y); await wait(1000);
    check("map click filters to Brazil", (await count()) === "18 of 2,758 events" && (await chips()) === "country");

    // brush 2015..2020 on the timeline
    const ends = await page.evaluate(() => {
      const svg = document.querySelector("#timeline svg").getBoundingClientRect();
      return ["2015", "2020"].map(y => [...document.querySelectorAll("#timeline text.axis-label")].find(t => t.textContent === y))
        .map(t => { const b = t.getBoundingClientRect(); return { x: b.left + b.width / 2, y: svg.top + svg.height * 0.15 }; });
    });
    await page.mouse.move(ends[0].x - 5, ends[0].y); await page.mouse.down();
    await page.mouse.move(ends[1].x + 5, ends[1].y, { steps: 10 }); await page.mouse.up(); await wait(1100);
    check("timeline brush adds years 2015-2020", (await count()) === "6 of 2,758 events" && (await chips()) === "country,years");

    // clicking a dot inside the brush opens it and keeps the years
    const dot = await page.evaluate(() => {
      const g = [...document.querySelectorAll("#timeline g.dot")].find(g => g.__data__.year === 2016 && g.__data__.countryId === "BRA");
      const b = g.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, id: g.__data__.id };
    });
    await page.mouse.move(dot.x, dot.y); await wait(50); await page.mouse.click(dot.x, dot.y); await wait(200);
    const opened = await page.evaluate(() => { const o = document.querySelector("#details li.open"); return o ? +o.dataset.id : null; });
    check("dot click opens that event and keeps the year filter", opened === dot.id && (await chips()) === "country,years");
    await page.keyboard.press("Escape"); await wait(100);
    check("Escape closes it", await page.evaluate(() => !document.querySelector("#details li.open")));

    // legend role, then an infrastructure row
    await page.click('#legend button[data-key="Casualty"]'); await wait(900);
    check("legend click adds role Casualty", (await count()) === "4 of 2,758 events");
    await page.mouse.move(5, 5);
    const row = await page.evaluate(() => { const b = document.querySelectorAll("#infra .infra-row")[0].getBoundingClientRect(); return { x: b.left + 40, y: b.top + b.height / 2 }; });
    await page.mouse.click(row.x, row.y); await wait(900);
    check("infra row click adds Involved", (await count()) === "1 of 2,758 events" && (await chips()) === "country,years,roles,infra");
    check("filter chips fit on one line", await page.evaluate(() => { const b = document.querySelector("#filters"); return b.scrollWidth <= b.clientWidth + 1; }));

    // remove one chip, then clear all
    await page.click('#filters .chip[data-key="infra"]'); await wait(900);
    check("removing a chip", (await count()) === "4 of 2,758 events");
    await page.click("#filters .chip-clear"); await wait(1100);
    check("Clear all resets everything", (await count()) === "2,758 events" &&
      await page.evaluate(() => getComputedStyle(document.querySelector("#timeline .brush .selection")).display === "none"));

    // "Show only <country>" from an opened Palestine event
    await page.evaluate(() => [...document.querySelectorAll("#details li.event-row")].find(l => /Gaza/.test(l.textContent)).querySelector(".row-main").click());
    await wait(200);
    await page.click("#details li.open .link-btn"); await wait(1300);
    check("Show only Palestine", (await count()) === "278 of 2,758 events" &&
      await page.evaluate(() => document.querySelector("#map .country-picked").style.display !== "none" && d3.zoomTransform(document.querySelector("#map svg")).k > 2));
    if (OUT && w === 1920) { await page.mouse.move(1, 1); await wait(100); await page.screenshot({ path: `${OUT}/palestine_1920.png` }); }

    // source mode and the ACLED legend filter
    await page.click("#filters .chip-clear"); await wait(900);
    await page.click('#colour-by button[data-mode="source"]'); await wait(1200);
    await page.click('#legend button[data-key="acled"]'); await wait(900);
    check("source mode, ACLED only", (await count()) === "1,412 of 2,758 events");
  }
  console.log(errors.length ? `FAIL page errors: ${errors.join(" | ")}` : "  ok   no page errors");
  console.log(failed + (errors.length ? 1 : 0) ? `${failed} check(s) failed` : "all checks passed");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
