# Iron Steppe

A browser-based 3D WW2 real-time tactics game set on the Eastern Front, in the spirit of
squad-and-armour tactics games such as *Gates of Hell: Ostfront* and *Men of War*.
It is an original fan-made project and is not affiliated with or endorsed by the makers of those games.

No base building. You command infantry squads, towed guns and armour, fight over five
capture points, call in reinforcements with manpower, and can take direct control of any
single unit.

## Put it on GitHub Pages

1. Create a repository and upload everything in this folder (keep `index.html` and `game.js` in the root).
2. In the repository go to **Settings → Pages**.
3. Under **Build and deployment** choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute the game is live at `https://<your-user>.github.io/<repo>/`.

There is no build step on the server: `index.html` loads the pre-built `game.js`, which
already contains three.js. The game also runs offline by double-clicking `index.html`.

## What is in the game

- Two playable factions with ten units each: Wehrmacht (Panzer IV, StuG III, Tiger, Sd.Kfz. 222, Pak 40, Panzerschreck …) and Red Army (T-34, SU-85, IS-2, T-70, ZiS-3, PTRS …)
- Every soldier is simulated: stances, suppression, cover behind sandbags, walls, trees, craters, buildings and wrecks
- Armour model with front / side / rear and turret plates, impact angle, range drop-off, ricochets, broken tracks, crew losses, dead engines, knocked-out guns, fires and ammunition explosions
- AP and HE shells, machine guns, mortars, grenades, AT grenades, Panzerfausts and AT rifles
- Direct control: drive and shoot any vehicle or lead any squad yourself
- Fog of war with line of sight blocked by hills, buildings and deep forest; concealed guns stay hidden until they fire
- Destructible houses, crushable trees and fences, shell craters that become cover
- An enemy commander that buys units, garrisons its points and attacks in waves
- Minimap, control groups, facing orders, hold fire, three difficulty levels
- Synthesised sound effects and a generative score

## Controls

| | |
|---|---|
| Left mouse | Select · drag for a box · double-click selects all of that type on screen |
| Right mouse | Move / attack · hold and drag to set facing |
| WASD / arrows | Pan camera (Shift = faster) |
| Q / E, middle-drag | Rotate and tilt camera |
| Wheel | Zoom |
| F | Take or release direct control of the selected unit |
| X / H | Stop / toggle hold fire |
| Shift + 1-9, 1-9 | Assign / recall control group (double-tap to jump) |
| Space or P | Pause |
| M / N / G / I | Music / sound / shadows / unit icons |
| F1 | Field manual |

In direct control: **WASD** drives, the mouse aims, **left mouse** fires the main weapon,
**right mouse** fires the machine gun (vehicles) or throws a grenade (infantry),
**R** swaps AP / HE, **C** crouches.

## Changing the game

Source is in `src/` as plain ES modules:

| File | Contents |
|---|---|
| `config.js` | All unit, weapon and rule numbers — the place to rebalance or add units |
| `world.js` | Terrain, map layout (roads, houses, forests, points), cover and line of sight |
| `models.js` | Procedural vehicle, soldier and prop models |
| `infantry.js`, `vehicle.js`, `combat.js` | Unit behaviour and damage |
| `ai.js` | Enemy commander |
| `input.js`, `ui.js` | Camera, orders, direct control, HUD |
| `fx.js`, `audio.js` | Particles, tracers, synthesised sound and music |

Rebuild `game.js` after editing:

```
npm install
npm run build      # or: npm run dev  (watch + local server)
```

Add `?debug` to the URL to expose the game state as `window.__G` in the console.

## Credits and licences

- Rendering uses [three.js](https://threejs.org) (MIT licence), bundled into `game.js`.
- All models, textures, sounds and music are generated in code at runtime. There are no
  third-party art or audio files in this repository.
- Vehicle and weapon names are historical designations.
