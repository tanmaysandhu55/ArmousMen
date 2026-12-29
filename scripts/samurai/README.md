# Samurai model preview

Run from the game root with dependencies installed.

```sh
node scripts/samurai/bake.mjs
node scripts/samurai/preview.mjs
node scripts/samurai/verify.mjs
```

Open `out/SamuraiPreview.html` directly in a WebGL 2 browser. The viewer
embeds the four original Meshopt GLBs, Three.js, the decoder and the player
animator. A downloaded GLB includes a skin and rest pose. Animation is driven
by the viewer's game code. Preview colours stay in memory and exports retain
the original palette. The studio counter measures only the selected preview.

The generator uses the Vanguard bind pose. No game presets, saves, combat
values or public models are replaced. Generated outputs stay in `out/`.

The GLBs carry baked contact shading as linear vertex colours. The generated
viewer uses two additional shared roughness and bump maps for brushed metal
and woven joint seals. These maps are generated in memory for the viewer only.
High includes machined fasteners, optics, vent blades, plates and joint covers.
Low draws just the leading part of each indexed mesh. Both use the same
31 joints. The model generator and the studio run separately from the game.
