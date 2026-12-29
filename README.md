# ArmousMen (IronMen Game)

An open-city 3D aerial flight & combat game built with Three.js and Rapier3D physics.

## Credits & Attribution

- **City, Sky, Shaders & Post-Processing**: Ported from **[Swingverse](https://github.com/earthtojake/swingverse)** by Thompson Labs LLC, licensed under the MIT License (see [SWINGVERSE_LICENSE.txt](./SWINGVERSE_LICENSE.txt)).
- **Player Rig, Physics, Flight, Combat, Waves, Audio & Armory UI**: Original ArmousMen / IronMen Game systems using Three.js and `@dimforge/rapier3d-compat`.

## Vanguard armour — Vector

The Vector design pairs a moving smoked visor with twin back vents and articulated
thrusters. Changing the plate or light colours leaves the visor tint intact.

`public/models/vanguard.glb` is an original model authored for this project.
The plate profiles, joint hardware and procedural scratch mask use no
third-party art. Run `npm run bake:vanguard` to rebuild the Meshopt GLB after
editing `scripts/bake-vanguard.mjs` or `scripts/vanguard-geometry.mjs`. The
Meshopt decoder credit and license are listed under Model detail and transit assets.

`src/game/vanguardJoints.js` maps the skin's 31 joints to the existing animator.
The display and player share vertex data while retaining independent poses and
colours. Low draws only the first set of triangles in each surface. The capsule
still uses the original rig height. Run `node --test vanguard.test.js` to check
the packed asset, socket positions, quality levels and suit switching.

## City textures

The city shares one KTX2 array across concrete, brick, glass, metal and asphalt.
Its source is the project's Swingverse material swatches, copyright 2026
Thompson Labs LLC, used under the [MIT license](./SWINGVERSE_LICENSE.txt).
Run `npm run bake:surfaces` to regenerate `src/arcCity/surfaces.ktx2` after
editing the swatches or bake settings. Commit the generated file with any changes.

The array packs linear color and metalness into one layer per material. A second
layer stores normal XY, roughness and ambient occlusion. Zlib compresses the
download. The browser inflates it once and generates mipmaps for the shared
RGBA8 array. High fades this detail out by 105 world units and Medium by 52.
Starting on Low skips the download. Switching back to Low keeps a loaded array
available for reuse while disabling the extra samples.

## Emission maps

Window occupancy, sign lettering, street lamp lenses and jet exhaust use
original procedural masks generated locally. They require no external assets
or extra downloads. Signs pack coverage into the existing atlas alpha channel.
The other masks use about 1.35 MiB combined including mipmaps. Street lamps
reuse the existing light budget, and the jet mask follows the suit glow color.

## Model detail and transit assets

The existing Arc City vehicles and metro are generated from original CC0-1.0
models in `review/models.mjs`. Run `npm run bake:fleet` to rebuild all eight
GLBs, including wheel, steering and door animation channels. The offline
writer in `scripts/pack-transit.mjs` checks the compressed vertex attributes
against their source bytes using Three.js's bundled Meshopt decoder.
Meshoptimizer is copyright 2016–2024 Arseny Kapoulkine and distributed under
the [MIT license](./public/MESHOPT_LICENSE.txt).

Distant traffic, rooftop machinery, water tower fittings and facade trim use
original procedural geometry. These details share the existing palette and
require no extra texture downloads. Collision shapes and traffic simulation
are independent of the camera's level of detail.
