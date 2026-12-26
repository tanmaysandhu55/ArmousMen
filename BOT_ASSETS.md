# Bot model assets

The four robot mesh designs, vertex palettes and joint layouts authored for this update in [botModel.js](src/game/botModel.js) are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). No third-party models, textures or animation clips were downloaded. This dedication covers only the new robot assets. The rest of the game and its dependencies retain their existing terms.

| Game name | Type | Distinguishing equipment |
| --- | --- | --- |
| Vulture Drone | scout | Twin stabilizers, silver armor, red optics |
| Razor Wing | interceptor | Swept flight blades, indigo plates, orange optics |
| Siege Gunship | gunship | Shoulder rocket pods, yellow pauldrons |
| Dreadnought Carrier | dreadnought | Twin siege cannons, crown fins, crimson plating |

The game builds the meshes locally and animates them with Three.js. Armor and lamps share a 12-bone skeleton. Each type has two geometry levels, selected using the active graphics preset and camera distance. The collision radius remains in the combat configuration. Obsidian uses its existing model.

Run `node review/bot-preview.mjs` from the repository root and open `out/BotPreview.html` to inspect the four poses, collision spheres and reduced geometry. The viewer normalizes display size and uses studio lighting. The game uses world lighting and each bot's original radius.

## Bot destruction preview

Run `node review/bot-death-preview.mjs` and open `out/BotDestruction.html` in a WebGL 2 browser. Select any of the four bots, choose Laser, Missile or Punch and click Sound off to enable audio. The preview applies one controlled lethal hit in an isolated arena. The silent `review/scout-laser.gif` shows the original Scout prototype with approximate lighting and particles.

All four bots use the CC0 meshes above. Panels separate at existing joints, including the Interceptor blades, Gunship pods and Dreadnought cannons. Web Audio synthesizes the failing core, impact and metal clatter from oscillators and noise. No external samples, textures or debris models are used.

The shared pool supports up to four wrecks and 48 independently moving pieces on High. Low budgets 12 pieces total with six per new wreck. Beyond 80 world units, the lower-detail rig keeps forearms, shins and weapon mounts attached. Wreckage collides with scenery and fades after five seconds. Obsidian keeps its separate cinematic.
