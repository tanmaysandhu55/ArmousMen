import * as THREE from 'three';

function addSuitRimShader(mat, rimColorHex, strength) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: new THREE.Color(rimColorHex) };
    shader.uniforms.uRimStrength = { value: strength };
    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimStrength;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 rimViewDir = normalize(vViewPosition);
        vec3 rimN = normalize(normal);
        float fresnel = pow(1.0 - clamp(abs(dot(rimN, rimViewDir)), 0.0, 1.0), 2.3);
        float topKey = clamp(rimN.y * 0.5 + 0.5, 0.0, 1.0);
        // Albedo-neutral studio rim & shadow preservation so white/tinted plates keep exact hue
        vec3 edgeRim = mix(vec3(0.92, 0.95, 1.0), uRimColor, topKey);
        gl_FragColor.rgb += diffuseColor.rgb * (0.09 + 0.06 * topKey);
        gl_FragColor.rgb += edgeRim * fresnel * uRimStrength;
        gl_FragColor.a = 1.0;
        #include <dithering_fragment>
        `
      );
  };
}

// One seamless, linear map for all worn and displayed suits. Three.js
// samples roughness from green, so no color or alpha channels are needed.
let brushedFinish;
function metalRoughness() {
  if (brushedFinish) return brushedFinish;
  const size = 64;
  const data = new Uint8Array(size * size * 2);
  for (let y = 0; y < size; y++) {
    const v = y * Math.PI * 2 / size;
    for (let x = 0; x < size; x++) {
      const u = x * Math.PI * 2 / size;
      const grain = Math.sin(19 * v + Math.sin(2 * u)) + Math.cos(27 * v + u);
      const wear = Math.sin(3 * v + Math.cos(u)) * Math.cos(2 * u + v);
      data[(y * size + x) * 2 + 1] = Math.round(205 + 8 * grain + 30 * wear);
    }
  }
  const map = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  map.name = 'Brushed armor roughness';
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  brushedFinish = map;
  return map;
}

// The additive jets share one linear mask. V runs from nozzle to plume tip.
// MeshBasicMaterial samples alphaMap in green, leaving the suit tint intact.
let exhaust;
function jetEmission() {
  if (exhaust) return exhaust;
  const size = 64;
  const pixels = new Uint8Array(size * size * 2);
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    for (let x = 0; x < size; x++) {
      const angle = 2 * Math.PI * x / size;
      const streak = Math.cos(6 * angle + v * 3);
      const bands = Math.cos(22 * v + 0.6 * streak);
      const power = (1 - v * v) * (0.79 + 0.14 * bands + 0.07 * streak);
      pixels[2 * (y * size + x) + 1] = Math.round(255 * power);
    }
  }
  exhaust = new THREE.DataTexture(pixels, size, size, THREE.RGFormat);
  exhaust.name = 'Jet emission';
  exhaust.wrapS = THREE.RepeatWrapping;
  exhaust.generateMipmaps = true;
  exhaust.minFilter = THREE.LinearMipmapLinearFilter;
  exhaust.magFilter = THREE.LinearFilter;
  exhaust.needsUpdate = true;
  return exhaust;
}

export function createSuitMaterials(colors) {
  const roughnessMap = metalRoughness();
  const primary = new THREE.MeshStandardMaterial({
    color: colors.primary,
    roughness: 0.39,
    roughnessMap,
    metalness: 0.80,
    envMapIntensity: 1.18,
  });
  const secondary = new THREE.MeshStandardMaterial({
    color: colors.secondary,
    roughness: 0.32,
    roughnessMap,
    metalness: 0.82,
    envMapIntensity: 1.32,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: colors.accent,
    roughness: 0.46,
    roughnessMap,
    metalness: 0.56,
    envMapIntensity: 0.95,
  });
  addSuitRimShader(primary, '#ffe4c4', 0.28);
  addSuitRimShader(secondary, '#fff0cc', 0.28);
  addSuitRimShader(accent, '#d8e4ff', 0.22);

  // Preserve hdr.a = 1.0 so Swingverse's finish.frag does not apply edgeActor dark outlines to thruster cones
  const flame = new THREE.MeshBasicMaterial({
    color: colors.glow,
    alphaMap: jetEmission(),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const flameCore = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 2.7, 2.8),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

  const fxAdditive = new THREE.MeshBasicMaterial({
    color: colors.glow,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

  const fxGold = new THREE.MeshBasicMaterial({
    color: colors.secondary || '#ffd166',
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

  return {
    primary,
    secondary,
    accent,
    glow: new THREE.MeshStandardMaterial({
      color: colors.glow,
      emissive: colors.glow,
      emissiveIntensity: 2.25,
      roughness: 0.08,
      metalness: 0.1,
    }),
    flame,
    flameCore,
    // Keep the untextured core for blade edges, light pips and nozzle orbs.
    jetCore: Object.assign(flameCore.clone(), { alphaMap: flame.alphaMap }),
    fxAdditive,
    fxGold,
  };
}

function makeCCWShape(points) {
  let area2 = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    area2 += x1 * y2 - x2 * y1;
  }
  const ordered = area2 >= 0 ? points : [...points].reverse();
  const shape = new THREE.Shape();
  shape.moveTo(ordered[0][0], ordered[0][1]);
  for (let i = 1; i < ordered.length; i++) {
    shape.lineTo(ordered[i][0], ordered[i][1]);
  }
  shape.closePath();
  return shape;
}

function extrudePlate(points, depth, bevelSize = 0.02, bevelThickness = 0.022, center = true) {
  const geo = new THREE.ExtrudeGeometry(makeCCWShape(points), {
    depth,
    bevelEnabled: bevelSize > 0 && bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
  });
  if (center) geo.center();
  geo.computeVertexNormals();
  return geo;
}

function mirrorPointsX(points) {
  return points.map(([x, y]) => [-x, y]);
}

function createArmorGeoLibrary() {
  const pecPts = [
    [0.015, -0.11],
    [0.19, -0.09],
    [0.26, 0.04],
    [0.22, 0.16],
    [0.04, 0.14],
    [0.01, 0.03],
  ];

  const thighPts = [
    [-0.105, -0.22],
    [0.105, -0.22],
    [0.135, 0.06],
    [0.115, 0.21],
    [0.0, 0.235],
    [-0.12, 0.19],
    [-0.13, 0.04],
  ];

  const shinPts = [
    [-0.082, -0.22],
    [0.082, -0.22],
    [0.11, 0.08],
    [0.095, 0.22],
    [0.0, 0.25],
    [-0.095, 0.22],
    [-0.11, 0.08],
  ];

  const pauldronPts = [
    [-0.13, -0.08],
    [0.14, -0.12],
    [0.18, 0.03],
    [0.08, 0.13],
    [-0.12, 0.1],
    [-0.16, 0.01],
  ];

  const faceplatePts = [
    [-0.068, -0.14],
    [0.068, -0.14],
    [0.115, -0.01],
    [0.108, 0.125],
    [0.035, 0.148],
    [0.0, 0.118],
    [-0.035, 0.148],
    [-0.108, 0.125],
    [-0.115, -0.01],
  ];

  const bootInstepPts = [
    [-0.072, -0.09],
    [0.072, -0.09],
    [0.092, 0.02],
    [0.068, 0.14],
    [-0.068, 0.14],
    [-0.092, 0.02],
  ];
  const bootInstep = extrudePlate(bootInstepPts, 0.08, 0.015, 0.016, true);
  bootInstep.rotateX(Math.PI / 2);

  return {
    pelvisArmor: extrudePlate(
      [
        [-0.16, -0.11],
        [0.0, -0.145],
        [0.16, -0.11],
        [0.24, 0.03],
        [0.21, 0.11],
        [-0.21, 0.11],
        [-0.24, 0.03],
      ],
      0.24,
      0.022,
      0.024
    ),
    hipTassetL: extrudePlate(
      [
        [-0.075, -0.15],
        [0.075, -0.12],
        [0.09, 0.07],
        [-0.055, 0.1],
      ],
      0.16,
      0.014,
      0.015
    ),
    hipTassetR: extrudePlate(
      mirrorPointsX([
        [-0.075, -0.15],
        [0.075, -0.12],
        [0.09, 0.07],
        [-0.055, 0.1],
      ]),
      0.16,
      0.014,
      0.015
    ),
    abPlate: extrudePlate(
      [
        [-0.15, -0.055],
        [0.0, -0.075],
        [0.15, -0.055],
        [0.18, 0.055],
        [-0.18, 0.055],
      ],
      0.22,
      0.016,
      0.018
    ),
    chestCuirass: extrudePlate(
      [
        [-0.22, -0.2],
        [0.22, -0.2],
        [0.34, 0.04],
        [0.3, 0.24],
        [0.13, 0.285],
        [-0.13, 0.285],
        [-0.3, 0.24],
        [-0.34, 0.04],
      ],
      0.28,
      0.036,
      0.038
    ),
    pecPlateL: extrudePlate(mirrorPointsX(pecPts), 0.09, 0.018, 0.02),
    pecPlateR: extrudePlate(pecPts, 0.09, 0.018, 0.02),
    collarGuard: extrudePlate(
      [
        [-0.2, -0.05],
        [-0.11, -0.09],
        [0.11, -0.09],
        [0.2, -0.05],
        [0.23, 0.04],
        [0.14, 0.08],
        [-0.14, 0.08],
        [-0.23, 0.04],
      ],
      0.24,
      0.016,
      0.018
    ),
    pauldronMainL: extrudePlate(mirrorPointsX(pauldronPts), 0.2, 0.024, 0.028),
    pauldronMainR: extrudePlate(pauldronPts, 0.2, 0.024, 0.028),
    pauldronCap: extrudePlate(
      [
        [-0.12, -0.05],
        [0.12, -0.05],
        [0.15, 0.03],
        [0.08, 0.08],
        [-0.08, 0.08],
        [-0.15, 0.03],
      ],
      0.16,
      0.015,
      0.016
    ),
    forearmShell: extrudePlate(
      [
        [-0.068, -0.17],
        [0.068, -0.17],
        [0.092, 0.06],
        [0.08, 0.17],
        [0.0, 0.195],
        [-0.08, 0.17],
        [-0.092, 0.06],
      ],
      0.12,
      0.016,
      0.018
    ),
    thighShell: extrudePlate(thighPts, 0.18, 0.022, 0.024),
    shinShell: extrudePlate(shinPts, 0.16, 0.02, 0.022),
    kneeCowl: extrudePlate(
      [
        [-0.078, -0.09],
        [0.0, -0.115],
        [0.078, -0.09],
        [0.095, 0.04],
        [0.05, 0.1],
        [-0.05, 0.1],
        [-0.095, 0.04],
      ],
      0.09,
      0.016,
      0.018
    ),
    bootInstep,
    faceplate: extrudePlate(faceplatePts, 0.07, 0.014, 0.016),
    helmetBrow: extrudePlate(
      [
        [-0.13, -0.02],
        [0.0, -0.05],
        [0.13, -0.02],
        [0.15, 0.05],
        [0.0, 0.08],
        [-0.15, 0.05],
      ],
      0.17,
      0.014,
      0.015
    ),
    sweptWing: extrudePlate(
      [
        [0.0, -0.09],
        [0.54, 0.14],
        [0.48, 0.25],
        [0.02, 0.08],
      ],
      0.028,
      0.008,
      0.008,
      false
    ),
    stealthWing: extrudePlate(
      [
        [0.0, -0.06],
        [0.46, -0.22],
        [0.5, -0.08],
        [0.06, 0.1],
      ],
      0.026,
      0.008,
      0.008,
      false
    ),
    siegeShoulder: extrudePlate(
      [
        [-0.16, -0.1],
        [0.18, -0.12],
        [0.24, 0.06],
        [0.12, 0.18],
        [-0.14, 0.14],
      ],
      0.26,
      0.025,
      0.028
    ),
  };
}

let ARMOR_GEO = null;
function getArmorGeo() {
  if (!ARMOR_GEO) ARMOR_GEO = createArmorGeoLibrary();
  return ARMOR_GEO;
}

export function buildSculptedSuitRig(colors, frame = {}, includeFlames = true) {
  const G = getArmorGeo();
  const rig = new THREE.Group();
  const materials = createSuitMaterials(colors);
  const { primary, secondary, accent, glow, flame } = materials;

  const parts = {
    flaps: [],
    hipFlaps: [],
    nozzles: [],
    missilePods: [],
    silhouettes: {},
  };

  // Root hip pivot: soles match local y = 0 at default idle pelvisY (1.02)
  const pelvisPivot = new THREE.Group();
  pelvisPivot.position.y = 1.02;
  rig.add(pelvisPivot);
  parts.pelvisPivot = pelvisPivot;
  parts.hips = pelvisPivot;

  const pelvisInner = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.18, 10), accent);
  pelvisInner.scale.set(1.22, 1, 0.78);
  pelvisInner.position.y = 0.03;
  pelvisPivot.add(pelvisInner);

  const pelvisPlate = new THREE.Mesh(G.pelvisArmor, primary);
  pelvisPlate.position.set(0, 0.03, 0.01);
  pelvisPlate.castShadow = true;
  pelvisPivot.add(pelvisPlate);

  const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.065, 0.29), secondary);
  beltBuckle.position.set(0, 0.075, 0.02);
  pelvisPivot.add(beltBuckle);

  const tassetL = new THREE.Mesh(G.hipTassetL, primary);
  tassetL.position.set(-0.22, -0.02, 0.02);
  tassetL.rotation.z = 0.18;
  const tassetR = new THREE.Mesh(G.hipTassetR, primary);
  tassetR.position.set(0.22, -0.02, 0.02);
  tassetR.rotation.z = -0.18;
  pelvisPivot.add(tassetL, tassetR);
  parts.hipFlaps.push(
    { mesh: tassetL, side: -1, baseRotZ: 0.18 },
    { mesh: tassetR, side: 1, baseRotZ: -0.18 }
  );

  // Spine pivot (child of hips)
  const spinePivot = new THREE.Group();
  spinePivot.position.y = 0.14;
  pelvisPivot.add(spinePivot);
  parts.spinePivot = spinePivot;
  parts.torso = spinePivot;

  const spineColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.26, 12), accent);
  spineColumn.scale.set(1.16, 1, 0.74);
  spineColumn.position.y = 0.12;
  spinePivot.add(spineColumn);

  for (let i = 0; i < 3; i++) {
    const abPlate = new THREE.Mesh(G.abPlate, i === 1 ? secondary : primary);
    abPlate.scale.set(0.92 + i * 0.06, 0.92, 0.92 + i * 0.05);
    abPlate.position.set(0, 0.045 + i * 0.078, 0.015);
    abPlate.castShadow = true;
    spinePivot.add(abPlate);
  }

  // Chest pivot (child of spine)
  const chestGroup = new THREE.Group();
  chestGroup.position.y = 0.36;
  spinePivot.add(chestGroup);
  parts.chest = chestGroup;

  const chestCore = new THREE.Mesh(G.chestCuirass, primary);
  chestCore.position.set(0, 0.08, 0.0);
  chestCore.castShadow = true;
  chestCore.receiveShadow = true;
  chestGroup.add(chestCore);

  const sternumInner = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.38, 12), accent);
  sternumInner.scale.set(1.22, 1, 0.75);
  sternumInner.position.set(0, 0.07, -0.02);
  chestGroup.add(sternumInner);

  const pecL = new THREE.Mesh(G.pecPlateL, secondary);
  pecL.position.set(-0.145, 0.155, 0.155);
  pecL.rotation.set(-0.08, -0.22, 0.06);
  pecL.castShadow = true;

  const pecR = new THREE.Mesh(G.pecPlateR, secondary);
  pecR.position.set(0.145, 0.155, 0.155);
  pecR.rotation.set(-0.08, 0.22, -0.06);
  pecR.castShadow = true;
  chestGroup.add(pecL, pecR);

  const collar = new THREE.Mesh(G.collarGuard, secondary);
  collar.position.set(0, 0.36, 0.01);
  collar.rotation.x = 0.14;
  chestGroup.add(collar);

  const neckSeal = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.14, 12), accent);
  neckSeal.position.set(0, 0.42, 0.0);
  chestGroup.add(neckSeal);

  // Arc Reactor
  const reactorBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.075, 6), accent);
  reactorBezel.rotation.x = Math.PI / 2;
  reactorBezel.position.set(0, 0.14, 0.18);
  chestGroup.add(reactorBezel);

  const reactorRing = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.016, 8, 6), secondary);
  reactorRing.position.set(0, 0.14, 0.22);
  chestGroup.add(reactorRing);

  const reactorCore = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.06, 6), glow);
  reactorCore.rotation.x = Math.PI / 2;
  reactorCore.position.set(0, 0.14, 0.205);
  chestGroup.add(reactorCore);
  parts.reactorCore = reactorCore;

  // Back Jetpack + Flight Flaps + Spine Conduit
  const jetpack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.15), accent);
  jetpack.position.set(0, 0.08, -0.2);
  jetpack.castShadow = true;
  chestGroup.add(jetpack);

  const jetpackCowl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.08), primary);
  jetpackCowl.position.set(0, 0.16, -0.25);
  chestGroup.add(jetpackCowl);

  const spineStrip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.06), glow);
  spineStrip.position.set(0, 0.08, -0.285);
  chestGroup.add(spineStrip);

  for (const side of [-1, 1]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.078, 0.14, 12), secondary);
    nozzle.rotation.x = Math.PI / 2 + 0.18;
    nozzle.position.set(side * 0.125, 0.19, -0.31);
    const nozzleGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.04, 12), glow);
    nozzleGlow.rotation.x = Math.PI / 2 + 0.18;
    nozzleGlow.position.set(side * 0.125, 0.175, -0.375);
    chestGroup.add(nozzle, nozzleGlow);
    parts.nozzles.push({ nozzle, nozzleGlow, side, baseRotX: Math.PI / 2 + 0.18 });

    const flapPivot = new THREE.Group();
    flapPivot.position.set(side * 0.17, 0.21, -0.27);
    const flapMesh = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.32, 0.032), primary);
    flapMesh.position.set(side * 0.075, -0.1, -0.02);
    const flapTrim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.055, 0.04), secondary);
    flapTrim.position.set(side * 0.075, -0.24, -0.02);
    flapPivot.add(flapMesh, flapTrim);
    chestGroup.add(flapPivot);
    parts.flaps.push({ pivot: flapPivot, side });
  }

  // Wing Fins (classic dorsal stabilizers toggled by frame.wingFins)
  const wingFins = new THREE.Group();
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(G.sweptWing, secondary);
    fin.position.set(side * 0.18, 0.22, -0.25);
    fin.scale.set(side * 0.72, 0.72, 1);
    fin.rotation.y = side * -0.24;
    wingFins.add(fin);
  }
  chestGroup.add(wingFins);
  parts.wingFins = wingFins;

  // Shoulder Missile Pods (articulated housings ready for Phase 3 missile launch anim)
  const missilePodGroup = new THREE.Group();
  for (const side of [-1, 1]) {
    const pod = new THREE.Group();
    pod.position.set(side * 0.3, 0.36, -0.08);
    const podHousing = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.11, 0.22), accent);
    const podLid = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.23), secondary);
    podLid.position.set(0, 0.06, 0);
    pod.add(podHousing, podLid);
    missilePodGroup.add(pod);
    parts.missilePods.push({ pod, lid: podLid, side });
  }
  chestGroup.add(missilePodGroup);
  parts.missilePodGroup = missilePodGroup;

  // Head / Sculpted Helmet (child of chestGroup)
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0.02);
  chestGroup.add(head);
  parts.head = head;

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), primary);
  cranium.scale.set(0.88, 1.14, 1.06);
  cranium.position.set(0, 0.04, -0.01);
  cranium.castShadow = true;
  head.add(cranium);

  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.092, 0.17, 8), primary);
  jaw.scale.set(0.92, 1, 1.15);
  jaw.position.set(0, -0.09, 0.02);
  head.add(jaw);

  const faceplate = new THREE.Mesh(G.faceplate, secondary);
  faceplate.position.set(0, -0.02, 0.145);
  head.add(faceplate);

  const brow = new THREE.Mesh(G.helmetBrow, primary);
  brow.position.set(0, 0.108, 0.09);
  brow.scale.set(0.92, 0.88, 0.65);
  brow.rotation.x = -0.18;
  head.add(brow);

  for (const side of [-1, 1]) {
    const earPod = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.045, 8), secondary);
    earPod.rotation.z = Math.PI / 2;
    earPod.position.set(side * 0.145, -0.01, -0.01);
    head.add(earPod);
  }

  const eyeGeo = new THREE.BoxGeometry(0.072, 0.024, 0.045);
  const eyeL = new THREE.Mesh(eyeGeo, glow);
  eyeL.position.set(-0.056, 0.022, 0.176);
  eyeL.rotation.z = -0.14;
  const eyeR = new THREE.Mesh(eyeGeo, glow);
  eyeR.position.set(0.056, 0.022, 0.176);
  eyeR.rotation.z = 0.14;

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.1, 0.24), secondary);
  crest.position.set(0, 0.22, -0.02);
  head.add(crest);
  parts.crest = crest;

  // Pivot faceplate at top brow hinge so Visor Drop flips & snaps cleanly into closed rest (rot=0)
  const faceplatePivot = new THREE.Group();
  faceplatePivot.position.set(0, 0.08, 0.145);
  faceplate.position.set(0, -0.1, 0);
  head.remove(faceplate);
  eyeL.position.sub(faceplatePivot.position);
  eyeR.position.sub(faceplatePivot.position);
  faceplatePivot.add(faceplate, eyeL, eyeR);
  head.add(faceplatePivot);
  parts.faceplatePivot = faceplatePivot;
  parts.faceplate = faceplate;
  parts.brow = brow;
  parts.eyeL = eyeL;
  parts.eyeR = eyeR;

  // Articulated Arms (Shoulder -> Elbow -> Hand)
  const buildArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.43, 0.25, 0);
    chestGroup.add(shoulder);

    const shoulderSocket = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), accent);
    shoulder.add(shoulderSocket);

    // Sculpted layered angular pauldron (no plain sphere!)
    const pauldron = new THREE.Group();
    pauldron.position.set(side * 0.03, 0.04, 0);
    const pauldronMain = new THREE.Mesh(side < 0 ? G.pauldronMainL : G.pauldronMainR, primary);
    pauldronMain.rotation.z = side * -0.22;
    pauldronMain.castShadow = true;
    const pauldronTop = new THREE.Mesh(G.pauldronCap, secondary);
    pauldronTop.position.set(side * 0.01, 0.08, 0);
    pauldronTop.rotation.z = side * -0.18;
    pauldron.add(pauldronMain, pauldronTop);
    shoulder.add(pauldron);

    const bicepFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.074, 0.3, 10), accent);
    bicepFrame.position.set(0, -0.18, 0);
    bicepFrame.castShadow = true;
    shoulder.add(bicepFrame);

    const bicepArmor = new THREE.Mesh(G.forearmShell, primary);
    bicepArmor.scale.set(0.86, 0.68, 0.88);
    bicepArmor.position.set(side * 0.015, -0.17, 0);
    shoulder.add(bicepArmor);

    // Real Elbow Pivot
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.34, 0);
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.13, 10), accent);
    elbowJoint.rotation.z = Math.PI / 2;
    elbow.add(elbowJoint);

    const elbowShield = new THREE.Mesh(G.kneeCowl, secondary);
    elbowShield.scale.set(0.7, 0.72, 0.72);
    elbowShield.position.set(0, 0.01, -0.045);
    elbowShield.rotation.y = Math.PI;
    elbow.add(elbowShield);

    const forearmFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.3, 10), accent);
    forearmFrame.position.set(0, -0.16, 0.01);
    forearmFrame.castShadow = true;
    elbow.add(forearmFrame);

    const forearmArmor = new THREE.Mesh(G.forearmShell, primary);
    forearmArmor.position.set(0, -0.16, 0.015);
    forearmArmor.castShadow = true;
    elbow.add(forearmArmor);

    const wristBracer = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.075, 0.14), secondary);
    wristBracer.position.set(side * 0.012, -0.21, 0.02);
    elbow.add(wristBracer);

    // Articulated Hand Pivot
    const hand = new THREE.Group();
    hand.position.set(0, -0.33, 0.01);
    elbow.add(hand);

    const gauntletHand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.1), primary);
    gauntletHand.position.set(0, -0.04, 0);
    const knucklePlate = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.04, 0.06), secondary);
    knucklePlate.position.set(side * 0.02, -0.03, 0.035);
    hand.add(gauntletHand, knucklePlate);

    const palmGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.042, 12), glow);
    palmGlow.position.set(0, -0.11, 0.01);
    hand.add(palmGlow);

    let palmFlame = null;
    let palmOrb = null;
    let blade = null;
    if (includeFlames) {
      palmFlame = new THREE.Group();
      palmFlame.position.set(0, -0.14, 0.01);
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.56, 10), flame);
      outer.rotation.x = Math.PI;
      outer.position.set(0, -0.26, 0);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.36, 8), materials.jetCore);
      inner.rotation.x = Math.PI;
      inner.position.set(0, -0.16, 0);
      palmFlame.add(outer, inner);
      hand.add(palmFlame);

      // Luminous anime cyan/gold palm repulsor orb
      palmOrb = new THREE.Group();
      palmOrb.position.set(0, -0.13, 0.01);
      const orbWhite = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), materials.flameCore);
      const orbCyan = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), materials.fxAdditive);
      const orbGold = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), materials.fxGold);
      palmOrb.add(orbWhite, orbCyan, orbGold);
      palmOrb.visible = false;
      hand.add(palmOrb);

      // Retractable holographic forearm energy blade for melee combos
      blade = new THREE.Group();
      blade.position.set(side * 0.075, -0.12, 0.03);
      const bladeShape = makeCCWShape([
        [0, 0.08],
        [0.09, -0.18],
        [0.055, -0.68],
        [-0.02, -0.92],
        [-0.04, -0.22],
      ]);
      const bladeGeo = new THREE.ShapeGeometry(bladeShape);
      const bladeOuter = new THREE.Mesh(bladeGeo, materials.fxAdditive);
      bladeOuter.rotation.y = side * Math.PI * 0.5;
      const bladeCore = new THREE.Mesh(bladeGeo, materials.flameCore);
      bladeCore.rotation.y = side * Math.PI * 0.5;
      bladeCore.scale.set(0.55, 0.88, 1);
      blade.add(bladeOuter, bladeCore);
      blade.visible = false;
      elbow.add(blade);
    }

    return { shoulder, elbow, hand, pauldron, palmGlow, palmFlame, palmOrb, blade };
  };

  parts.armL = buildArm(-1);
  parts.armR = buildArm(1);

  // Articulated Legs (Hip -> Knee -> Ankle -> Foot)
  const buildLeg = (side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.165, -0.02, 0);
    pelvisPivot.add(leg);

    const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), accent);
    leg.add(hipJoint);

    const thighInner = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.095, 0.44, 10), accent);
    thighInner.position.set(0, -0.23, 0);
    thighInner.castShadow = true;
    leg.add(thighInner);

    const thighArmor = new THREE.Mesh(G.thighShell, secondary);
    thighArmor.position.set(0, -0.23, 0.02);
    thighArmor.castShadow = true;
    leg.add(thighArmor);

    const thighStripe = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.34, 0.06), primary);
    thighStripe.position.set(side * 0.105, -0.21, 0.01);
    leg.add(thighStripe);

    // Real Knee Pivot
    const knee = new THREE.Group();
    knee.position.set(0, -0.48, 0);
    leg.add(knee);

    const kneeJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.16, 10), accent);
    kneeJoint.rotation.z = Math.PI / 2;
    knee.add(kneeJoint);

    const kneeCap = new THREE.Mesh(G.kneeCowl, primary);
    kneeCap.position.set(0, 0.02, 0.095);
    knee.add(kneeCap);

    const shinInner = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.084, 0.44, 10), accent);
    shinInner.position.set(0, -0.23, 0);
    shinInner.castShadow = true;
    knee.add(shinInner);

    const shinArmor = new THREE.Mesh(G.shinShell, primary);
    shinArmor.position.set(0, -0.23, 0.02);
    shinArmor.castShadow = true;
    knee.add(shinArmor);

    const calfStabilizer = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.09), secondary);
    calfStabilizer.position.set(0, -0.17, -0.095);
    calfStabilizer.rotation.x = 0.14;
    knee.add(calfStabilizer);

    // Real Ankle Pivot
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.46, 0.0);
    knee.add(ankle);

    const ankleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.112, 0.08, 10), secondary);
    ankle.add(ankleCollar);

    // Articulated Foot Pivot
    const foot = new THREE.Group();
    foot.position.set(0, -0.03, 0.03);
    ankle.add(foot);

    const bootInstep = new THREE.Mesh(G.bootInstep, primary);
    bootInstep.position.set(0, 0.005, 0.035);
    bootInstep.castShadow = true;
    foot.add(bootInstep);

    const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.045, 0.27), accent);
    bootSole.position.set(0, -0.01, 0.035);
    foot.add(bootSole);

    const heelThruster = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.065, 0.08), secondary);
    heelThruster.position.set(0, 0.015, -0.085);
    foot.add(heelThruster);

    const soleGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 12), glow);
    soleGlow.position.set(0, -0.025, 0.0);
    foot.add(soleGlow);

    let bootFlame = null;
    let bootOrb = null;
    if (includeFlames) {
      bootFlame = new THREE.Group();
      bootFlame.position.set(0, -0.04, 0.0);
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.88, 10), flame);
      outer.rotation.x = Math.PI;
      outer.position.set(0, -0.42, 0);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.52, 8), materials.jetCore);
      inner.rotation.x = Math.PI;
      inner.position.set(0, -0.24, 0);
      bootFlame.add(outer, inner);
      foot.add(bootFlame);

      // Luminous cyan/gold boot sole repulsor orb
      bootOrb = new THREE.Group();
      bootOrb.position.set(0, -0.045, 0.0);
      const bWhite = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), materials.flameCore);
      const bCyan = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), materials.fxAdditive);
      const bGold = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), materials.fxGold);
      bootOrb.add(bWhite, bCyan, bGold);
      bootOrb.visible = false;
      foot.add(bootOrb);
    }

    return { leg, knee, ankle, foot, bootFlame, bootOrb };
  };

  parts.legL = buildLeg(-1);
  parts.legR = buildLeg(1);

  if (includeFlames) {
    // Directional Mid-Air Micro-Jet Thruster Flares (Shoulders, Hips, Calves)
    const microGeoOuter = new THREE.ConeGeometry(0.055, 0.42, 7);
    microGeoOuter.translate(0, -0.21, 0);
    const microGeoCore = new THREE.ConeGeometry(0.028, 0.24, 6);
    microGeoCore.translate(0, -0.12, 0);
    // Side jets attach at the narrow end, opposite the boot and palm cones.
    for (const geo of [microGeoOuter, microGeoCore]) {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    }

    const makeMicroJet = (parent, pos, dirEuler, side) => {
      const grp = new THREE.Group();
      grp.position.copy(pos);
      grp.rotation.set(dirEuler.x, dirEuler.y, dirEuler.z);
      const outer = new THREE.Mesh(microGeoOuter, flame);
      const core = new THREE.Mesh(microGeoCore, materials.jetCore);
      grp.add(outer, core);
      grp.visible = false;
      parent.add(grp);
      return { grp, side };
    };

    parts.microJets = {
      shoulderL: makeMicroJet(chestGroup, new THREE.Vector3(-0.39, 0.34, 0.02), new THREE.Euler(0, 0, Math.PI * 0.48), -1),
      shoulderR: makeMicroJet(chestGroup, new THREE.Vector3(0.39, 0.34, 0.02), new THREE.Euler(0, 0, -Math.PI * 0.48), 1),
      hipL: makeMicroJet(pelvisPivot, new THREE.Vector3(-0.24, -0.02, 0.06), new THREE.Euler(0.18, 0, Math.PI * 0.42), -1),
      hipR: makeMicroJet(pelvisPivot, new THREE.Vector3(0.24, -0.02, 0.06), new THREE.Euler(0.18, 0, -Math.PI * 0.42), 1),
      calfL: makeMicroJet(parts.legL.knee, new THREE.Vector3(-0.08, -0.16, 0.08), new THREE.Euler(-0.38, 0, Math.PI * 0.36), -1),
      calfR: makeMicroJet(parts.legR.knee, new THREE.Vector3(0.08, -0.16, 0.08), new THREE.Euler(-0.38, 0, -Math.PI * 0.36), 1),
    };

    // Nanotech Morphing Wing Blades (bloom on nanotech / boost states)
    const nanoWings = new THREE.Group();
    for (const side of [-1, 1]) {
      const wingCluster = new THREE.Group();
      wingCluster.position.set(side * 0.16, 0.24, -0.22);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(G.sweptWing, b === 0 ? materials.fxAdditive : secondary);
        blade.scale.set(side * (0.85 - b * 0.16), 0.9 - b * 0.12, 1.0);
        blade.position.set(side * (0.14 + b * 0.07), 0.12 - b * 0.14, -b * 0.04);
        blade.rotation.z = side * (-0.32 - b * 0.24);
        blade.rotation.y = side * -0.28;
        wingCluster.add(blade);
      }
      nanoWings.add(wingCluster);
    }
    nanoWings.visible = false;
    chestGroup.add(nanoWings);
    parts.nanoWings = nanoWings;
  }

  // Silhouette Accessory Packs (all 6 suits share this skeleton, toggled by frame.silhouette)
  const addPack = (key, builder) => {
    const grp = new THREE.Group();
    grp.visible = false;
    builder(grp);
    parts.silhouettes[key] = grp;
  };

  addPack('vanguard', (grp) => {
    chestGroup.add(grp);
    for (const side of [-1, 1]) {
      const collarBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.16), secondary);
      collarBlade.position.set(side * 0.24, 0.36, -0.05);
      collarBlade.rotation.z = side * -0.25;
      grp.add(collarBlade);
    }
  });

  addPack('interceptor', (grp) => {
    chestGroup.add(grp);
    for (const side of [-1, 1]) {
      const deltaWing = new THREE.Mesh(G.sweptWing, primary);
      deltaWing.position.set(side * 0.2, 0.18, -0.23);
      deltaWing.scale.set(side * 1.38, 1.15, 1.0);
      deltaWing.rotation.set(-0.08, side * -0.2, side * 0.08);
      grp.add(deltaWing);

      const tailVane = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.28, 0.22), secondary);
      tailVane.position.set(side * 0.21, 0.27, -0.31);
      tailVane.rotation.z = side * -0.28;
      grp.add(tailVane);
    }
  });

  addPack('titan', (grp) => {
    chestGroup.add(grp);
    const siegeArc = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.075, 10, 16, Math.PI), secondary);
    siegeArc.position.set(0, 0.36, -0.02);
    grp.add(siegeArc);

    const chestBumper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.16), secondary);
    chestBumper.position.set(0, -0.02, 0.17);
    grp.add(chestBumper);

    for (const side of [-1, 1]) {
      const heavyShoulder = new THREE.Mesh(G.siegeShoulder, primary);
      heavyShoulder.position.set(side * 0.48, 0.31, 0);
      heavyShoulder.scale.set(side, 1, 1);
      grp.add(heavyShoulder);
    }
  });

  addPack('nighthawk', (grp) => {
    chestGroup.add(grp);
    for (const side of [-1, 1]) {
      const stealthBlade = new THREE.Mesh(G.stealthWing, accent);
      stealthBlade.position.set(side * 0.18, 0.14, -0.24);
      stealthBlade.scale.set(side * 1.25, 1.1, 1);
      stealthBlade.rotation.y = side * -0.28;
      grp.add(stealthBlade);

      const stealthEdge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.16), secondary);
      stealthEdge.position.set(side * 0.31, 0.34, -0.14);
      stealthEdge.rotation.z = side * -0.38;
      grp.add(stealthEdge);
    }
  });

  addPack('starburst', (grp) => {
    chestGroup.add(grp);
    const solarHalo = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.036, 8, 28), glow);
    solarHalo.position.set(0, 0.36, -0.28);
    grp.add(solarHalo);

    for (const side of [-1, 1]) {
      for (let v = 0; v < 2; v++) {
        const solarVane = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, 0.045), secondary);
        solarVane.position.set(side * (0.42 + v * 0.08), 0.31 - v * 0.16, -0.27);
        solarVane.rotation.z = side * (0.38 - v * 0.25);
        grp.add(solarVane);
      }
    }
  });

  addPack('sentinel', (grp) => {
    chestGroup.add(grp);
    const commandCollar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.16), primary);
    commandCollar.position.set(0, 0.38, -0.16);
    grp.add(commandCollar);

    for (const side of [-1, 1]) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.28), secondary);
      rack.position.set(side * 0.34, 0.42, -0.06);
      grp.add(rack);
    }
  });

  // Supersonic Slipstream Wake Ribbons & Unibeam Holographic Orbital Ring (includeFlames only)
  if (includeFlames) {
    // Sleek UV-faded shader for translucent edge-softened slipstream fins (zero hard cone edges)
    const slipstreamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(colors.glow) },
        uOpacity: { value: 0.65 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
          float across = smoothstep(0.0, 0.45, vUv.x) * smoothstep(1.0, 0.55, vUv.x);
          float alpha = along * across * uOpacity;
          vec3 col = mix(uColor, vec3(1.0), across * 0.65);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    materials.slipstreamMat = slipstreamMat;

    const dashAura = new THREE.Group();
    dashAura.position.set(0, 1.32, 0);
    // Thin outer aerodynamic slipstream wake ribbons outside shoulders (leaves suit & jet flames crisp)
    for (const side of [-1, 1]) {
      const wakeRibbon = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 2.2), slipstreamMat);
      wakeRibbon.position.set(side * 0.58, -0.55, -0.08);
      wakeRibbon.rotation.z = side * 0.08;
      wakeRibbon.rotation.y = side * 0.35;
      dashAura.add(wakeRibbon);

      const wingWake = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 1.6), slipstreamMat);
      wingWake.position.set(side * 0.72, -0.4, -0.22);
      wingWake.rotation.z = side * 0.15;
      wingWake.rotation.y = Math.PI * 0.5 + side * 0.2;
      dashAura.add(wingWake);
    }
    // Delicate open Mach vapor halo around shoulders (zero opaque cone body)
    const machRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.014, 6, 36),
      materials.fxAdditive
    );
    machRing.rotation.x = Math.PI / 2;
    machRing.position.set(0, 0.18, 0);
    dashAura.add(machRing);

    dashAura.visible = false;
    rig.add(dashAura);
    parts.dashAura = dashAura;
    parts.machRing = machRing;

    // Tilted holographic orbital ring circling suit during Unibeam / Meteor Slam Lock
    const orbitalRingGroup = new THREE.Group();
    orbitalRingGroup.position.set(0, 0.14, 0.04);
    orbitalRingGroup.rotation.set(0.32, 0, -0.22);
    const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.036, 8, 48), materials.fxAdditive);
    ringOuter.rotation.x = Math.PI / 2;
    const ringInner = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.022, 8, 36, Math.PI * 1.45), materials.fxGold);
    ringInner.rotation.x = Math.PI / 2;
    const ringNodes = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pip = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), materials.flameCore);
      pip.position.set(Math.cos(a) * 1.18, 0, Math.sin(a) * 1.18);
      orbitalRingGroup.add(pip);
      ringNodes.push(pip);
    }
    orbitalRingGroup.add(ringOuter, ringInner);
    orbitalRingGroup.visible = false;
    chestGroup.add(orbitalRingGroup);
    parts.orbitalRingGroup = orbitalRingGroup;
    parts.orbitalRingInner = ringInner;
  }

  applySuitAppearance(rig, materials, parts, colors, frame);

  // Register modular armor sections for Hall of Armor nanotech assembly sequence
  parts.assemblyNodes = [
    { node: parts.legL.ankle, rest: parts.legL.ankle.position.clone(), offset: new THREE.Vector3(-0.35, -0.25, 0.25), start: 0.0, dur: 0.35 },
    { node: parts.legR.ankle, rest: parts.legR.ankle.position.clone(), offset: new THREE.Vector3(0.35, -0.25, 0.25), start: 0.04, dur: 0.35 },
    { node: parts.legL.knee, rest: parts.legL.knee.position.clone(), offset: new THREE.Vector3(-0.42, 0.0, 0.35), start: 0.1, dur: 0.35 },
    { node: parts.legR.knee, rest: parts.legR.knee.position.clone(), offset: new THREE.Vector3(0.42, 0.0, 0.35), start: 0.14, dur: 0.35 },
    { node: parts.spinePivot, rest: parts.spinePivot.position.clone(), offset: new THREE.Vector3(0, 0.22, -0.35), start: 0.22, dur: 0.38 },
    { node: parts.chest, rest: parts.chest.position.clone(), offset: new THREE.Vector3(0, 0.36, 0.32), start: 0.32, dur: 0.38 },
    { node: parts.armL.shoulder, rest: parts.armL.shoulder.position.clone(), offset: new THREE.Vector3(-0.55, 0.25, 0.15), start: 0.42, dur: 0.36 },
    { node: parts.armR.shoulder, rest: parts.armR.shoulder.position.clone(), offset: new THREE.Vector3(0.55, 0.25, 0.15), start: 0.46, dur: 0.36 },
    { node: parts.armL.elbow, rest: parts.armL.elbow.position.clone(), offset: new THREE.Vector3(-0.32, -0.28, 0.35), start: 0.52, dur: 0.34 },
    { node: parts.armR.elbow, rest: parts.armR.elbow.position.clone(), offset: new THREE.Vector3(0.32, -0.28, 0.35), start: 0.55, dur: 0.34 },
    { node: parts.head, rest: parts.head.position.clone(), offset: new THREE.Vector3(0, 0.65, 0.0), start: 0.64, dur: 0.36 },
  ];

  return { rig, materials, parts };
}

function easeOutBack(x) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Staggered bottom-to-top suit assembly animation when equipping armor in the Hall of Armor.
 */
export function updateArmorAssembly(parts, materials, progress) {
  if (!parts?.assemblyNodes) return;
  if (progress >= 1) {
    for (const item of parts.assemblyNodes) {
      item.node.position.copy(item.rest);
      item.node.scale.setScalar(1);
    }
    if (materials?.glow) materials.glow.emissiveIntensity = 2.25;
    return;
  }

  for (const item of parts.assemblyNodes) {
    const local = Math.max(0, Math.min(1, (progress - item.start) / item.dur));
    const eased = local <= 0 ? 0 : easeOutBack(local);
    const inv = 1 - eased;
    item.node.position.set(
      item.rest.x + item.offset.x * inv,
      item.rest.y + item.offset.y * inv,
      item.rest.z + item.offset.z * inv
    );
    const s = 0.08 + 0.92 * Math.min(1.06, Math.max(0, eased));
    item.node.scale.setScalar(s);
  }
  if (materials?.glow) {
    const ignite = Math.max(0, Math.min(1, (progress - 0.55) / 0.45));
    materials.glow.emissiveIntensity = 0.35 + ignite * 2.4;
  }
}

export function getSuitVfxProfile(armor) {
  const id = armor?.id || '';
  const sil = armor?.frame?.silhouette || 'vanguard';
  const secondary = armor?.colors?.secondary || '#ffd166';

  if (id === 'mk5-nighthawk' || (sil === 'stealth' || sil === 'nighthawk')) {
    return {
      key: 'stealth',
      label: 'STEALTH SHADOW TECH',
      blastColor: '#a855f7',
      secondaryColor: '#c084fc',
      ribbonColor: '#9333ea',
      bladeColor: '#c084fc',
      smokeTint: '#160b29',
      morphWings: false,
    };
  }

  if (id === 'mk7-interceptor' || id === 'mk9-starburst' || id === 'mk12-emerald' || ['interceptor', 'starburst', 'sentinel'].includes(sil)) {
    return {
      key: 'nanotech',
      label: 'NANOTECH MORPH ARRAY',
      blastColor: '#ff3366',
      secondaryColor: '#fff1f2',
      ribbonColor: '#ff2e54',
      bladeColor: '#ff2e54',
      smokeTint: '#241422',
      morphWings: true,
    };
  }

  // Classic Red/Gold & Heavy Vanguard/Titan
  return {
    key: 'classic',
    label: 'CLASSIC STARK ALLOY',
    blastColor: '#fbbf24',
    secondaryColor: '#5ce1ff',
    ribbonColor: '#5ce1ff',
    bladeColor: secondary,
    smokeTint: '#28202c',
    morphWings: false,
  };
}

// The wide skirt guards need clearance in the armory. Static displays
// return to their bind pose when the original Vanguard is selected.
export function setInspectionStance({ armL, armR, legL, legR }, wide = true) {
  armL.shoulder.rotation.z = wide ? -0.151 : 0;
  armR.shoulder.rotation.z = wide ? 0.158 : 0;
  legL.leg.rotation.z = wide ? -0.086 : 0;
  legR.leg.rotation.z = wide ? 0.071 : 0;
  armL.elbow.rotation.x = wide ? -0.16 : 0;
  armR.elbow.rotation.x = wide ? -0.125 : 0;
}

export function applySuitAppearance(rig, materials, parts, colors, frame = {}) {
  materials.primary.color.set(colors.primary);
  materials.secondary.color.set(colors.secondary);
  materials.accent.color.set(colors.accent);
  materials.glow.color.set(colors.glow);
  materials.glow.emissive.set(colors.glow);
  materials.flame.color.set(colors.glow);
  if (materials.fxAdditive) materials.fxAdditive.color.set(colors.glow);
  if (materials.fxGold) materials.fxGold.color.set(colors.secondary || '#ffd166');
  if (materials.slipstreamMat) materials.slipstreamMat.uniforms.uColor.value.set(colors.glow);

  const f = {
    bulk: 1,
    shoulderScale: 1,
    wingFins: true,
    crest: false,
    silhouette: 'vanguard',
    ...frame,
  };
  rig.scale.set(f.bulk, 0.96 + (f.bulk - 1) * 0.55, f.bulk);
  parts.armL.pauldron.scale.setScalar(f.shoulderScale);
  parts.armR.pauldron.scale.setScalar(f.shoulderScale);
  parts.wingFins.visible = Boolean(f.wingFins);
  parts.crest.visible = Boolean(f.crest);

  if (parts.missilePodGroup) {
    parts.missilePodGroup.visible = f.silhouette === 'titan' || f.silhouette === 'sentinel' || f.silhouette === 'vanguard';
  }
  if (parts.silhouettes) {
    for (const [key, grp] of Object.entries(parts.silhouettes)) {
      grp.visible = key === f.silhouette;
    }
  }
  if (parts.nanoWings) {
    parts.nanoWings.visible = f.silhouette === 'interceptor' || f.silhouette === 'starburst' || f.silhouette === 'sentinel';
  }
}
