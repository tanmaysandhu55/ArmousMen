# Waterfront model review

These are isolated approval models. The game still loads its usual fleet and pedestrians.
All distances use metres with +X forward and +Y up.

| File in public/models/samples | Source | Motion |
| --- | --- | --- |
| courier.glb | Original articulated mesh and animation in courier.mjs | Idle, Walk at 1.32 m/s, Run at 4.4 m/s |
| estate.glb | Original body in wagon.mjs with wheel meshes, steering pivots and animation from the project's public/models/transit/suv.glb | RollingSteer |
| launch.glb | Original hull, instruments and interior in launch.mjs | AtAnchor |

No external model or texture files are needed. No brand marks, third-party character designs or external game assets were imported. Existing dependency licenses still apply. The new meshes use the repository's own Meshopt packing script.

From the project root, run the following after changing an asset.

```sh
node review/city-samples/bake.mjs
node --test review/city-samples/samples.test.mjs
node review/city-samples/preview.mjs
```

Open out/Waterfront.html in a WebGL 2 browser. Use the comparison button to switch between existing and sample models, drag to orbit and scroll to zoom. The street view holds the walking pose for side-by-side inspection. Walker, Drive and Harbour show motion along short looping routes in the existing world.

The viewer is isolated from gameplay. These detailed samples are for close-range review only. Crowd batching, traffic integration and distance tiers are pending approval.
