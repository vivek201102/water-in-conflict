// stage.js
// The visualisation is designed on a fixed 1920 x 1080 "stage", like a slide.
// This file scales the stage as a whole to fit the browser window (keeping its
// shape, centred, with empty margins if the window has a different shape), so
// every screen shows the same layout and the same text-to-page proportions.

(function (global) {
  "use strict";

  const STAGE_W = 1920, STAGE_H = 1080;
  let scale = 1;

  function fit() {
    const stage = document.getElementById("stage");
    scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
    const dx = (window.innerWidth - STAGE_W * scale) / 2;
    const dy = (window.innerHeight - STAGE_H * scale) / 2;
    stage.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
  }

  // Mouse position in stage pixels, whatever the current scale.
  // Use this for positioning HTML elements (e.g. the tooltip) inside the stage.
  function point(event) {
    const r = document.getElementById("stage").getBoundingClientRect();
    return [(event.clientX - r.left) / scale, (event.clientY - r.top) / scale];
  }

  window.addEventListener("resize", fit);
  fit();

  global.Stage = { W: STAGE_W, H: STAGE_H, fit, point, get scale() { return scale; } };
})(window);
