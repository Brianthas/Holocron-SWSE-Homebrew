/* global game, document, getComputedStyle, OffscreenCanvas */
// Text contrast, evaluated inside the running client by tools/checks/run.ts: every colour is the one
// the browser computes from the shipped stylesheet, on elements carrying the sheet's, the browser's
// and the chat card's own classes. Each must reach 4.5:1 on every background it is drawn on.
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

// A card in the interface's theme, whatever <body> has. Its result row is a gradient of tints: each is a background.
for (const theme of ["light", "dark"]) {
  const card = build(`<div id="interface" class="themed theme-${theme}"><div class="chat-message holocron holocron-message"><div class="holocron-card"><div class="hc-live">
    <div class="res" data-row></div>${["hit", "miss", "crit"].map((tone) => `<div class="res is-${tone}" data-row="${tone}"><span class="out"><span class="word result ${tone}" data-text="${tone}" data-on="${tone}"></span><span class="sub" data-text="target" data-on="${tone}"></span><span class="gm-only" data-text="GM line" data-on="${tone}"></span><span class="why" data-text="why" data-by-accent data-on="${tone}"></span></span></div>`).join("")}
    ${["energy", "stun", "physical", "healing"].map((type) => `<div class="res dmg type-${type}"><span class="total" data-text="${type} total"></span></div>`).join("")}
    <button class="more" data-text="rolls and bonuses"></button><span class="word plain" data-text="vs Reflex"></span><span class="word result accent" data-text="DC" data-by-accent></span>
    <div class="ladder"><button class="band"><span data-text="other DC"></span></button></div>
    <span class="hint" data-text="hint"></span><div class="target"><span class="result hit" data-text="hit line"></span><span class="result miss" data-text="miss line"></span><span class="result crit" data-text="critical line"></span></div>
    <div class="dmg-row"><div class="chips-line"><span class="dchip" data-text="chip"></span><span class="dchip took" data-text="took"></span><span class="dchip immune" data-text="immune" data-by-accent></span></div></div></div></div></div></div>`).firstElementChild;
  const tints = Object.fromEntries([...card.querySelectorAll("[data-row]")].map((r) => [r.dataset.row, getComputedStyle(r).backgroundImage.match(/(?:rgba?|color|oklab|oklch)\([^()]*\)/g) ?? []]));
  const flat = [getComputedStyle(card).backgroundColor, getComputedStyle(card.querySelector("[data-row='']")).backgroundColor];
  check(`${theme} card: every result row has its tints, and the card is ${theme}`, ["hit", "miss", "crit"].every((t) => tints[t].length >= 2) && (luminance(flat[0]) > 0.5) === (theme === "light"), { tints, flat });
  for (const el of card.querySelectorAll("[data-text]")) {
    let worst = { ratio: 99 };
    for (const accent of "byAccent" in el.dataset ? accents : [accents[0]]) {
      card.style.setProperty("--hc-accent", accent);
      for (const layer of el.dataset.on ? tints[el.dataset.on] : flat) {
        const r = ratio(luminance(colour(el)), luminance(layer));
        if (r < worst.ratio) worst = { ratio: Number(r.toFixed(2)), colour: colour(el), accent, on: layer };
      }
    }
    // The outcome word is large text, which needs 3:1.
    const least = el.matches(".word.result") ? 3 : 4.5;
    check(`${theme} card: ${el.dataset.text}${el.dataset.on ? ` on a ${el.dataset.on}` : ""} reaches ${least}:1`, worst.ratio >= least, worst);
  }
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
