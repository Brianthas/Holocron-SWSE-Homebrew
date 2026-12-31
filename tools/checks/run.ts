// Runs a live check (tools/checks/<name>.page.js) inside the running Foundry client and prints every
// result, passed and failed. Exits 1 if any fails or the page refuses (wrong world). Run verify:live
// first, so the checks run against this build. Usage: node tools/checks/run.ts <name>
import { readdirSync, readFileSync } from "node:fs";
import { TOKEN_SQUARES } from "../../src/config/sizes.ts";
import { BLOCKS, beastHp, beastReflex } from "../convert/packs/beasts.ts";
import { evaluate } from "../lib/cdp.ts";

interface Report {
  refused?: string;
  world?: string;
  build?: string;
  results?: { name: string; pass: boolean; detail: unknown }[];
}

const name = process.argv[2];
if (!name) {
  console.error("usage: node tools/checks/run.ts <name>   (runs tools/checks/<name>.page.js)");
  process.exit(1);
}
// A page that reads converted content names the files in a "// pack-docs: feats/toughness, ..."
// line; their JSON replaces the "= __PACK_DOCS__" assignment, keyed by that path. The replacer is a
// function so a "$" in the data is not read as a replacement pattern.
const source = readFileSync(new URL(`./${name}.page.js`, import.meta.url), "utf8");
const wanted = /^\/\/ pack-docs: (.+)$/m.exec(source)?.[1]?.split(",").map((s) => s.trim()) ?? [];
const docs = Object.fromEntries(wanted.map((path) => [path, JSON.parse(readFileSync(new URL(`../../packs/_source/${path}.json`, import.meta.url), "utf8"))]));
// "= __PACK_COUNTS__" becomes each source pack's document and effect counts, read off packs/_source; an
// actor's effects are counted with its items'.
const sourceRoot = new URL("../../packs/_source/", import.meta.url);
const counts = () => Object.fromEntries(readdirSync(sourceRoot).map((pack) => {
  const files = readdirSync(new URL(`${pack}/`, sourceRoot)).filter((f) => f.endsWith(".json"));
  const effectsOf = (doc: { effects: unknown[]; items?: { effects: unknown[] }[] }): number => doc.effects.length + (doc.items ?? []).reduce((n, item) => n + item.effects.length, 0);
  const effects = files.reduce((n, f) => n + effectsOf(JSON.parse(readFileSync(new URL(`${pack}/${f}`, sourceRoot), "utf8"))), 0);
  return [pack, { items: files.length, effects }];
}));
// "= __BEASTS__" becomes what each beast's sheet should show, by the converter's rules.
const beasts = () => Object.fromEntries(BLOCKS.beasts.map((b) => {
  const items = b.weapons.length + b.traits.length + (b.group ? 1 : 0) + b.feats.length + (b.talents ?? []).length + (b.powers ?? []).length;
  return [b.name, { hp: beastHp(b), reflex: beastReflex(b), weapons: b.weapons.length, items, squares: TOKEN_SQUARES[b.size] }];
}));
let page = wanted.length ? source.replace("= __PACK_DOCS__", () => `= ${JSON.stringify(docs)}`) : source;
// "= __ONCE__" becomes a wait for a hook's next call, giving its first argument. One that never comes
// fails the suite after 20 seconds, naming the hook and the line that waited, where it would have hung.
const ONCE = `(hook) => {
  const late = new Error(\`no \${hook} in 20 seconds\`);
  return new Promise((resolve, reject) => {
    const limit = setTimeout(() => reject(late), 20000);
    Hooks.once(hook, (value) => { clearTimeout(limit); resolve(value); });
  });
}`;
page = page.replace("= __ONCE__", () => `= ${ONCE}`);
if (page.includes("= __PACK_COUNTS__")) page = page.replace("= __PACK_COUNTS__", () => `= ${JSON.stringify(counts())}`);
if (page.includes("= __BEASTS__")) page = page.replace("= __BEASTS__", () => `= ${JSON.stringify(beasts())}`);
// Foundry is muted while the checks roll, and its sound put back after. It shows five notices at a time, so
// the ones a suite before this left waiting are cleared: a warning looked for would come after them.
page = `(async () => {
  const muted = game.audio.globalMute;
  game.audio.globalMute = true;
  ui.notifications.clear();
  try { return await ${page.trim().replace(/;$/, "")}
  } finally { game.audio.globalMute = muted; }
})()`;
// The pack probe embeds every compendium item and the sheet check drives every control; the
// others answer well inside a minute.
page = page.replace("const results = [];", () => "const results = globalThis.holocronChecks = [];");
const answer = await evaluate(page, ["packs", "popup-buffs", "popup-options", "beasts", "sheet", "browser", "cards", "powers", "items", "feat-sheet", "power-sheet", "session"].includes(name) ? 300000 : 60000).catch(async (error: unknown) => {
  // Stopped partway: name the last check it reached, so the line after it is the one to read.
  console.log(`${name}: stopped after "${String(await evaluate("(() => { const r = globalThis.holocronChecks ?? []; return `${r.length} checks, ${r.filter((c) => !c.pass).map((c) => c.name).join(' | ') || 'none'} failed, last: ${r.at(-1)?.name}`; })()"))}"`);
  throw error;
});
const report = JSON.parse(answer as string) as Report;

if (report.refused) {
  console.error(`${name}: refused: ${report.refused}; open the holocron-testing world first`);
  process.exit(1);
}
const results = report.results ?? [];
console.log(`${name}: world ${report.world}, build ${report.build}`);
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}  ${JSON.stringify(r.detail)}`);
const failed = results.filter((r) => !r.pass).length;
console.log(`${name}: ${results.length - failed} passed, ${failed} failed`);
if (failed || results.length === 0) process.exit(1);
