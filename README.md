# 💠 CORE DEFENDERS

**A 3D top-down survival tower-defense shooter for the browser.**
Control a hero, gun down endless waves of void-spawn, and build a fortress of
turrets, walls and traps to protect the crystal core at the heart of the arena.

Built with [Three.js](https://threejs.org/) — no build step, no framework, pure ES modules.

![Gameplay](docs/screenshot-gameplay.png)

## ▶ How to run

The game is a static web app; it just needs any local HTTP server
(ES modules don't load from `file://`):

```bash
# from the repository root — pick whichever you have:
python3 -m http.server 8000
# or
npx serve .
```

Then open **http://localhost:8000** in a modern browser (Chrome, Edge, Firefox, Safari).
Everything is vendored — no install, no internet needed.

## 🎮 Controls

| Input | Action |
|---|---|
| `WASD` / arrows | Move |
| Mouse | Aim |
| `LMB` (hold) | Shoot |
| `1–5` / mouse wheel | Switch weapon |
| `Shift` / `Space` | Dash (brief invulnerability) |
| `Q` / `E` | Character abilities |
| `B` | Toggle build mode |
| `R` | Rotate building · `RMB` sell (60% refund) |
| `Tab` / `I` | Inventory |
| `F` / `G` | Quick-use medkit / throw grenade |
| `N` | Start next wave early (scrap bonus) |
| `Esc` | Pause |

### 📱 Touch controls (iPad / tablets / phones)

Touch controls activate automatically on touch devices (or force them in Settings):

| Input | Action |
|---|---|
| Left half of screen | Virtual movement stick (appears under your thumb) |
| Right half of screen | Aim stick — push past ~40% deflection to fire (aim assist optional) |
| Tap hotbar / ability / dash slots | Switch weapon, cast Q/E, dash |
| 🔨 / 🎒 buttons | Build mode / inventory |
| 🩹 / 🧨 buttons | Quick-use medkit / grenade |
| Build mode | Drag on the right half to position, then ✓ place · ⟳ rotate · 💰 sell · ✕ exit |
| Tap the wave panel | Start the next wave early |
| ⏸ button | Pause |

For the best iPad experience, use **Add to Home Screen** in Safari — the game
then runs fullscreen without browser chrome.

## ✨ Features

- **True 3D** — angled top-down camera, dynamic shadows, ACES tone mapping,
  bloom glow, GPU particles, screen shake and procedural WebAudio sound effects.
- **3 playable characters**, each with unique stats and two abilities:
  - 🪖 **Vance (Commando)** — Frag Barrage + Adrenaline rush
  - 🔧 **Wrench (Engineer)** — deployable Sentry + Repair Pulse, 20% cheaper buildings, stronger turrets
  - 🏹 **Nyx (Ranger)** — piercing Rail Lance + Shadow Cloak, fast with bonus crits
- **5 weapons** unlocked by leveling: Pulse Pistol (∞ ammo), Ripper SMG,
  Scattergun, Rail Carbine (pierces), Havoc Launcher (AoE rockets).
- **Tower-defense building system** — grid placement with ghost preview:
  Barricades, Gun Turrets, Tesla Coils (chain lightning), Frost Emitters,
  Prox Mines and scrap-generating Rigs. Enemies smash whatever blocks their path.
- **Survival waves** — 5 enemy types (Husks, Skitters, Lobbers, Maulers and a
  boss **Overlord** every 5th wave) that scale forever. Build during intermissions.
- **Leveling system** — XP orbs drop from kills; every level offers a draft of
  3 random perks (damage, crit, lifesteal, regen, cooldowns, scrap gain…).
- **Inventory** — 18-slot grid with drag-and-drop, stacking consumables
  (medkits, grenades, ammo caches, cooldown batteries, core-repair fragments).
- **Main menu, character select, pause, settings** (volume / shadows / bloom /
  screen shake) and persistent best-wave & total-kill records via `localStorage`.

![Main menu](docs/screenshot-menu.png)

## 🗺 How to play

1. Enemies pour out of the four purple portals and march toward the 💠 core.
2. Kill them for scrap 🪙 and XP; spend scrap in build mode (`B`) on defenses.
3. Funnel enemies with walls into turret and tesla kill zones; slow them with frost.
4. Level up, draft perks, unlock bigger guns, and survive as long as you can.
5. The run ends if **you** die or the **core** is destroyed.

## 🧱 Project structure

```
index.html            entry point (import map + module bootstrap)
css/style.css         all UI styling (HUD, menus, inventory)
src/
  main.js             app bootstrap: renderer, save data, menu <-> game flow
  game.js             orchestrator: scene, camera, entities, combat rules
  world.js            terrain, lighting, core crystal, portals, decoration
  player.js           character controller (move / aim / dash / damage)
  characters.js       roster definitions + low-poly model builder
  weapons.js          weapon defs, firing, projectile simulation
  enemies.js          enemy types, AI (targeting, separation), spitters
  buildings.js        build system: placement, turret/tesla/frost/mine logic
  abilities.js        Q/E ability definitions per character
  inventory.js        items, world pickups, 18-slot inventory
  leveling.js         XP curve + perk pool
  waves.js            wave composition, spawning, intermissions
  hud.js              in-game HUD (bars, hotbar, minimap, build bar)
  menu.js             all menu screens
  input.js            keyboard/mouse + mouse-to-world raycasting
  effects.js          GPU particles, shockwaves, lightning, combat text
  audio.js            procedural WebAudio sfx (no audio assets)
  utils.js            math + DOM helpers
vendor/three/         vendored Three.js r160 + bloom post-processing addons
```

## 🛠 Tech notes

- Three.js is vendored under `vendor/` and mapped via an
  [import map](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/script/type/importmap),
  so the game runs fully offline with zero dependencies or bundlers.
- Rendering: `EffectComposer` → `RenderPass` → `UnrealBloomPass` → `OutputPass`,
  PCF soft shadows, fog, emissive materials for all the glowy bits.
- All models are built from primitives at runtime; all sounds are synthesized
  with the WebAudio API — the repo contains no binary game assets.
