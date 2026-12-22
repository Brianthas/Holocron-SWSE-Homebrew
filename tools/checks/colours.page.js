/* global game, document, foundry, createImageBitmap, fetch, getComputedStyle, OffscreenCanvas */
// Text contrast, evaluated inside the running client by tools/checks/run.ts: every colour is the one
// the browser computes from the shipped stylesheet, on elements carrying the sheet's, the browser's
// and the chat card's own classes. Each must reach 4.5:1 on every background it is drawn on. Chat's
// background is measured off core's parchment image, at its darkest one percent.
//
// Creates no documents. The probe elements are removed at the end.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: detail ?? null });

const ctx = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
// Paints the layers over each other and returns the relative luminance of the result.
const luminance = (...layers) => {
  ctx.clearRect(0, 0, 1, 1);
  for (const layer of layers) { ctx.fillStyle = layer; ctx.fillRect(0, 0, 1, 1); }
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  if (a !== 255) throw new Error(`not opaque: ${layers.join(" over ")}`);
  const lin = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
check("control: black on white is 21:1", ratio(luminance("#000000"), luminance("#ffffff")).toFixed(2) === "21.00");

// Not an Image element: its decode() never settles while the tab is hidden.
const image = await createImageBitmap(await (await fetch(foundry.utils.getRoute("ui/parchment.jpg"))).blob());
const sheetOf = new OffscreenCanvas(image.width, image.height).getContext("2d");
sheetOf.drawImage(image, 0, 0);
const data = sheetOf.getImageData(0, 0, image.width, image.height).data;
const pixels = [];
for (let i = 0; i < data.length; i += 28) pixels.push([data[i] + data[i + 1] + data[i + 2], `rgb(${data[i]} ${data[i + 1]} ${data[i + 2]})`]);
pixels.sort((a, b) => a[0] - b[0]);
const parchment = pixels[Math.floor(pixels.length / 100)][1];

const host = document.createElement("div");
host.style.cssText = "position: fixed; left: -9999px; top: 0;";
document.body.append(host);
// Core fades a button's background, and a read during the fade returns the previous colour.
const build = (html) => {
  host.innerHTML = html;
  for (const el of host.querySelectorAll("*")) el.style.transition = "none";
  return host.firstElementChild;
};
const colour = (el) => getComputedStyle(el).color;

// The presets, then the corners of the colour space, where a cap on lightness is weakest.
const accents = ["#7b4fd6", "#1fa39a", "#c23b4e", "#e0a526", "#3a7bd5", "#f2d15c", "#ff0000", "#00ff00", "#0000ff", "#ffff00", "#00ffff", "#ff00ff", "#ff2040", "#6020ff", "#ffffff", "#808080", "#000000"];

for (const theme of ["light", "dark"]) {
  const root = build(`<div class="holocron hc-sheet hc-browser themed theme-${theme}">
    <i data-bg style="background: var(--hc-bg)"></i><i data-bg style="background: var(--hc-surface)"></i><i data-bg style="background: var(--hc-raised)"></i>
    <button type="button" class="roll-btn" data-accent-text="roll button"></button>
    <div class="utf-row"><span class="stat-value" data-accent-text="Use the Force number"></span></div>
    <div class="trained-count"><b data-accent-text="trained count"></b></div>
    <button type="button" class="pin-toggle" aria-pressed="true" data-accent-text="pressed pin"></button>
    <button type="button" class="pin-chip"><i data-accent-text="pinned chip icon"></i></button>
    <span class="badge" data-status="success" style="color: var(--hc-success)"></span><span class="badge" data-status="failure" style="color: var(--hc-failure)"></span>
    <span class="badge" data-status="critical" style="color: var(--hc-critical)"></span><span class="badge" data-status="warn" style="color: var(--hc-warn)"></span>
    <span class="hint" data-status="muted"></span></div>`);
  const backgrounds = [...root.querySelectorAll("[data-bg]")].map((el) => getComputedStyle(el).backgroundColor);
  check(`${theme}: three different backgrounds read`, new Set(backgrounds).size === 3, backgrounds);
  let worst = { ratio: 99 };
  for (const accent of accents) {
    root.style.setProperty("--hc-accent", accent);
    const chip = getComputedStyle(root.querySelector(".pin-chip")).backgroundColor;
    for (const el of root.querySelectorAll("[data-accent-text]")) {
      for (const bg of backgrounds) for (const layers of [[bg], [bg, chip]]) {
        const r = ratio(luminance(colour(el)), luminance(...layers));
        if (r < worst.ratio) worst = { ratio: Number(r.toFixed(2)), accent, where: el.dataset.accentText, on: layers.join(" + ") };
      }
    }
  }
  check(`${theme}: accent text reaches 4.5:1 for ${accents.length} accents`, worst.ratio >= 4.5, worst);
  for (const el of root.querySelectorAll("[data-status]")) {
    const r = Math.min(...backgrounds.map((bg) => ratio(luminance(colour(el)), luminance(bg))));
    check(`${theme}: ${el.dataset.status} text reaches 4.5:1`, r >= 4.5, { colour: colour(el), worst: Number(r.toFixed(2)) });
  }
}

const card = build(`<div class="holocron holocron-card">
  <span class="tag" data-text="tag"></span><span class="tag type-energy" data-text="energy tag"></span><span class="tag type-stun" data-text="stun tag"></span><span class="tag type-physical" data-text="physical tag"></span>
  <span class="hint" data-text="hint"></span>
  <div class="target"><span class="why" data-text="why" data-by-accent></span><span class="gm-only" data-text="GM line"></span>
    <span class="result hit" data-text="hit"></span><span class="result miss" data-text="miss"></span><span class="result crit" data-text="crit"></span><span class="result negated" data-text="negated" data-by-accent></span>
    <span class="dchip" data-text="chip"></span><span class="dchip took" data-text="took chip"></span><span class="dchip immune" data-text="immune chip" data-by-accent></span></div></div>`);
const row = getComputedStyle(card.querySelector(".target")).backgroundColor;
check("card rows tint the parchment", luminance(parchment, row) < luminance(parchment), { parchment, row });
for (const el of card.querySelectorAll("[data-text]")) {
  let worst = { ratio: 99 };
  for (const accent of "byAccent" in el.dataset ? accents : [accents[0]]) {
    card.style.setProperty("--hc-accent", accent);
    for (const layers of [[parchment], [parchment, row]]) {
      const r = ratio(luminance(colour(el)), luminance(...layers));
      if (r < worst.ratio) worst = { ratio: Number(r.toFixed(2)), colour: colour(el), accent };
    }
  }
  check(`card: ${el.dataset.text} reaches 4.5:1 on parchment`, worst.ratio >= 4.5, worst);
}
const sheet = build(`<div class="holocron hc-sheet themed theme-light"><button type="button" class="btn primary" data-off disabled>Use</button><button type="button" class="btn primary" data-on>Use</button>
  <div class="feat-info"><dl class="facts"><dt>Size</dt><dd>Medium</dd></dl></div></div>`);
const look = (el) => { const s = getComputedStyle(el); return { opacity: s.opacity, cursor: s.cursor, shadow: s.textShadow }; };
const [off, on, term] = ["[data-off]", "[data-on]", "dt"].map((s) => look(sheet.querySelector(s)));
check("a button that is off is dimmed with no hand cursor, one that is on is not; a line's label has no shadow",
  off.opacity === "0.5" && off.cursor === "default" && on.opacity === "1" && on.cursor === "pointer" && term.shadow === "none", { off, on, term });
host.remove();
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG.HOLOCRON?.buildId, results });
})()
