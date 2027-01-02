# Holocron: Saga Edition

A Star Wars Saga Edition system for Foundry VTT v14, built on the Episode VII house rules. It has character and NPC
sheets, attack and damage rolls, Force powers, and 13 compendiums. Vehicles and starships are not in it.

## Install

In Foundry (14.368 or later), Game Systems, Install System, paste this into Manifest URL:

```
https://github.com/Brianthas/Holocron-SWSE-Homebrew/releases/latest/download/system.json
```

`CHANGELOG.md` lists what each version changed. Characters made in 0.0.1 have to be made again. `docs/rulings.md` says how
each house rule is read.

## Development

Requires Node 24 and Foundry 14.368.

```
npm install
npm run build        # vite build into dist/
npm run link         # junction Foundry's systems/holocron to dist/
npm run verify:live  # confirm the running client loaded this build
npm run verify:f1       # F1 acceptance checks in the holocron-testing world
npm run verify:effects  # effect change types, read off the rendered sheet
npm run verify:models   # every item type embeds; armor and DT+5 on the sheet
npm run verify:resources # levels, hit points, Force Points, languages, slots
npm run verify:rest     # the sheet's Rest and the GM's New Day
npm run verify:expiry   # effects lasting 1 and 2 rounds end on the right round
npm run verify:feats    # converted feats from packs/_source, read off the sheet
npm run verify:talents  # converted talents from packs/_source, read off the sheet
npm run verify:species  # converted species: size, abilities, Reflex, the Killik size choice
npm run verify:classes  # converted classes embed; level-1 HP and BAB; Jedi Master's access
npm run verify:gear     # converted weapons and armor: attack, damage, worn armor's Reflex and STR, proficiency
npm run verify:droids   # converted droid systems embed; the Translator Unit installed and removed; the slots a droid's systems use
npm run verify:packs    # the built compendiums load, and every item embeds and prepares cleanly
npm run verify:beasts   # every beast comes out of its compendium and its sheet shows the converter's numbers
npm run verify:sheet    # the character sheet, driven through its own controls
npm run verify:items    # the weapon sheet, driven through its own controls: abilities, hands, types, rolls, editing
npm run verify:feat-sheet # the talent and feat window, driven through its own controls: choice, prerequisites, bonus editor
npm run verify:armor-sheet # armor: its rows, Send to chat, and its window with the bonus editor, driven through their own controls
npm run verify:equipment-sheet # equipment: its rows, quantity, Send to chat, its window, and when its bonuses count
npm run verify:record-sheet # species, classes, droid systems, Force techniques, secrets and regimens: their window, and droid system rows
npm run verify:browser  # the compendium browser: search, filters, Add from a sheet, drag onto one
npm run verify:cards    # chat cards, with forced dice: results, the list of rolls and bonuses, the head, cards from before, DR, immunity, Apply and Undo, rerolls, 3D dice waits, Dueling Stance
npm run verify:tokens   # token size, defaults and bars, the size link in core's token config, Small art, the portrait and the token image, blade and bolt colours
npm run verify:health   # Staggered, Dying and Dead on tokens, and the Health Estimate module's labels; the module has to be on
npm run verify:power-sheet # Force powers, techniques and secrets: their rows, Send to chat, and the power window, driven through their own controls
npm run verify:colours  # text contrast of 4.5:1 or better on the sheet, light and dark, and on chat cards
npm run verify:powers   # Force powers: targets judged by defense, damage, range techniques and secrets, buffs, Lightsaber attacks; unarmed attacks, Attacks of Opportunity
npm run verify:lightsaber-defense # Lightsaber Defense used from Play: Makashi, Jar'Kai, Twin Strike, and when it ends
npm run verify:kinetic-combat # Kinetic Combat: raising, moving and attacking with floating Lightsabers, upkeep, concentration, every way it ends; crystals and Flanking
npm run verify:speed    # speed on Play: size, armor, Long Stride, Juggernaut, a droid's locomotion systems, a bonus
npm run verify:conditions # the token's status menu and the Effects tab's switches: what each condition does to Defenses, attacks, speed and Attacks of Opportunity
npm run verify:does-nothing # the red "(does nothing)" beside a name on the character and NPC sheets, in windows and on chat cards
npm run verify:crystals # the Crystal, Attuned and Modification controls on weapons and armor, and what each changes in rolls, Defenses and skills
npm run verify:uses     # uses per encounter and per day: the marks, what Use takes, what brings them back, and the window's editor
npm run verify:full-attack # Full Attack on Play: the weapon pickers, the penalty with its feats and talents, and when it ends
npm run verify:roll-popup # the popup of an attack and its damage: its switches, your own bonuses, the Force Point, and what the card remembers
npm run verify:popup-options # what feats and talents add to an attack: bonuses off until ticked, linked switches, copies on one row, the critical
npm run verify:criticals # critical range, Triple Crit's x3, a Dying target, area attacks, the popup's range switches, the krayt dragons, the groups its window offers
npm run verify:popup-buffs # what an attack uses up, such as Battle Strike: locked in the popup, spent once, and Improved Battle Strike's full attack
npm run verify:swaps    # abilities and skills that stand in for others: the sheet, the check dialog, the chat card, the item window's editor
npm run verify:species-feats # what a species gives besides its size, dropped on the sheet from the compendium
npm run verify:npc      # the NPC sheet, driven through its own controls: a boss with class levels, a beast, a squad of three, a companion
npm run verify:dying    # a Dying character's rolls, on the character sheet, an NPC's token and with dice rolled at the table
npm run verify:session  # Rest, New Day, powers used, double clicks, levels added and removed, skill pins, token names, Add in the browser
npm run verify:class-abilities # the free class ability's slot, the others from a talent slot, and what they add by class level
npm run verify:class-features # Trusty Sidearm, Familiar Foe, Hunter's Target, the Elite Trooper's Damage Reduction, and Exceptional Skill's die
npm run verify:sheet-editing # text half typed when a sheet redraws, tabs from the keyboard, the biography, budgets overspent, an NPC made a droid
```

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build` and `npm run packs:build` run in
CI on every push.

`link` looks for Foundry's data folder at `%LOCALAPPDATA%/FoundryVTT/Data`; set `FOUNDRY_DATA` to
use another. `verify:live` needs Foundry started with `--remote-debugging-port=9222` and a world
open. The `verify:` checks in `tools/checks/` refuse any world but `holocron-testing`: each creates
its own test documents there, marked with a `flags.holocron` fixture flag, and deletes the previous
run's. Their characters open the debug sheet (`flags.core.sheetClass`), whose layout the engine
checks read; `verify:sheet`, `verify:items`, `verify:feat-sheet`, `verify:power-sheet`, `verify:armor-sheet`, `verify:equipment-sheet`, `verify:record-sheet`, `verify:browser`, `verify:cards`, `verify:does-nothing`, `verify:uses`, `verify:crystals` and `verify:tokens` drive the character sheet. `verify:rest` also creates one player user, since New Day only rests player-owned
characters.

### Content

`npm run packs:convert` builds `packs/_source` from the SWSE fork's `packs/_source`, read from a
checkout beside this repo (or `FORK_PACKS`). Converted so far: Force powers, techniques,
secrets, regimens, feats, talents, species, classes, weapons, armor, equipment, droid systems and beasts. Ids are derived from each item's pack and name, so a rebuild never changes them; the
fork's id is kept in `flags.holocron.sourceId`. The run fails on a source field it has no mapping
for, on a duplicate id, and on a file in an output pack it did not write (`--prune` deletes those).
`tools/convert/out/report.json` lists every document left out, with the rule that removes it.

`npm run packs:validate` checks `packs/_source` as it stands, converted or edited by hand: ids,
keys and file names; that every item names a picture in `static/icons`; that an actor's feats, talents and powers match the ones in the packs; item types against `system.json`; one system shape per type; every effect
change against the change types, phases, selectors and grants the engine reads, and its bonus type
against the item's own text; references between packs (a class's trees, talents and starting feat,
a technique's power); the base classes against the house class table; and no text the description
cleanup removes. It prints how many documents, effects and changes it read. `test/validate.test.ts`
breaks one document per test and expects the one problem that names it. It also checks that
`system.json` declares exactly the packs in `packs/_source`, each in one pack folder: Foundry drops
a pack it cannot read with only a warning in the server log.

`npm run packs:build` runs the validator, compiles each declared pack into `dist/packs` (LevelDB,
with `@foundryvtt/foundryvtt-cli`), and reads every pack back against its source counts. It
builds nothing on a validation problem. A running world holds its packs open, so the build stops at
the first pack with "Foundry has this pack open" and changes nothing; rebuild with the world shut
down. A world needs a relaunch, not a reload, to pick up a pack added to `system.json`.

`verify:packs` loads every pack from the running client, checks its documents and effects against
`packs/_source`, and embeds every item on scratch level-1 Jedi, 200 items each. With Armor Proficiency, armor worn and
droid systems installed, every effect change must reach the character's modifiers, grants or dice,
with no Holocron console error. `verify:beasts` brings every beast into the world, opens its sheet, compares it with the
converter's numbers, and takes them out again.

Beasts are written from `tools/convert/beast-blocks.json`, the printed stat blocks. The converter's report lists each
one's printed hit points and Reflex beside the ones here, and the printed numbers the core rules do not give.

Types come from fvtt-types (v14 beta). `types/probes.ts` checks the handful of Foundry APIs the
system depends on and fails typecheck when those types change.
