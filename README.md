# ArmousMen (IronMen Game)

An open-city 3D aerial flight & combat game built with Three.js and Rapier3D physics.

## Run locally

Install dependencies with `npm ci`, then run `npm run dev`. Use `node --test`
for the regression suite and `npm run build` for a release in `dist/`.

## Portfolio routes

The home page offers a quick portfolio and résumé without loading the 3D city.
Choose Guided flight (`?mode=tour`) for 17 stops. The flight visits the
Experience gallery, Server Operations Centre, Projects gallery, three project
rooftops, Skills gallery and University Campus. Each tab opens automatically.
The tour waits at the Communication Tower until you leave or replay.

During free flight, press E and use the City directory to preview, track or
land at any of the six rooftop destinations. The server lab simulates three
32-slot racks locally. The tower prepares a draft in the visitor’s email app.
The site does not submit messages or save draft text to storage.

Select a section or tab, use the left and right arrows to skip, or press P to
pause. Adjusting a demo slider pauses the tour. Reduced motion starts paused
and skips the flights. Take control or Escape starts free flight from the
suit’s current location without reloading the city. Press E for the gallery,
M for rooftop routes and I for the quick portfolio. Direct links to free flight
and combat use `?mode=explore` and `?mode=combat` respectively.

### Ask AURA

Select AURA or press `/` during the guided tour, free flight or a gallery visit.
The city pauses while the guide is open. Ask "What did Tanmay build?", then
"Show me FloorPlan3D" and "Can I try the demo?" Select a result to visit its
tab or rooftop. Press Escape to return without changing destinations.

AURA matches questions to the portfolio and its city directory locally.
It uses no API key and stores no conversation history across page loads.

## Weather, city sound and the metro

Open the sun icon during a guided tour or free flight. The automatic cycle
takes four minutes, starting at sunset. Choose Day, Sunset, Night, Rain or
Storm to hold a look. Direct links accept `?mode=explore&weather=rain`.
In free flight or combat, `]` cycles the weather and `[` toggles ambient sound.
The canyon stays dry. Reduced motion holds the automatic sky and suppresses
falling rain, lightning and landing leaves.

City sound is opt-in. Listen for traffic and trains as you cross the avenues,
or for thunder after lightning. AURA's Read aloud uses the browser's speech
voices where supported.

Choose Metro in free flight to see the trains below Pier and Spire stations.
Change platform switches views. Back to flight or Escape restores the flight
camera and the suit's position. The platforms are observation views.

Look for fountains on both sides of Arc Plaza, display windows on the shopping
street, rooftop dining south of the plaza, construction cranes farther east
and west, and pocket gardens along the far bank of the harbour.

## Exploring Arc City

Follow the two avenues at x = ±110 or the harbour to spot commuter shuttles.
People pause near a stopped train, wave at close hovers and scatter during
fast low passes. Three flocks circle the waterfront. The aircraft and birds
are ambient scenery with no combat targets or additional collisions.

Hold forward while turning to carry momentum through the turn. Boost has a
short camera pull and pressure cone. Flying low over the channel kicks up
spray. These effects share the combat particle batch and use fewer segments
on Low. Test the three skies with T. The local review tool
`node review/city-compare.mjs world` produces a Low/High comparison page.

## Credits & Attribution

- Arc City uses custom geometry batches, seeded cloud panoramas and a linear HDR pipeline built on Three.js. Water and sky sample the same three local panoramas. Reflection lighting uses Three.js PMREM.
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
A seed, layered noise and mathematical tile patterns generate all ten layers.
Run `npm run bake:surfaces` to regenerate `src/arcCity/surfaces.ktx2` after
editing the material functions or bake settings. Commit the generated file with any changes.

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
