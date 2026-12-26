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
