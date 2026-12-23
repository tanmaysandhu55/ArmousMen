import * as THREE from 'three';

function addSuitRimShader(mat, rimColorHex, strength, shadowLiftHex = '#3b2448') {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: new THREE.Color(rimColorHex) };
    shader.uniforms.uRimStrength = { value: strength };
    shader.uniforms.uShadowLift = { value: new THREE.Color(shadowLiftHex) };
    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform vec3 uShadowLift;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 rimViewDir = normalize(vViewPosition);
        vec3 rimN = normalize(normal);
        float fresnel = pow(1.0 - clamp(abs(dot(rimN, rimViewDir)), 0.0, 1.0), 2.1);
        float topKey = clamp(rimN.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 duskRim = mix(vec3(0.45, 0.68, 1.0), uRimColor, topKey);
        gl_FragColor.rgb += uShadowLift * (0.35 + 0.35 * fresnel);
        gl_FragColor.rgb += duskRim * fresnel * uRimStrength;
        gl_FragColor.a = 1.0;
        #include <dithering_fragment>
        `
      );
  };
}

export function createSuitMaterials(colors) {
  const primary = new THREE.MeshStandardMaterial({
    color: colors.primary,
    roughness: 0.28,
    metalness: 0.56,
    envMapIntensity: 1.8,
  });
  const secondary = new THREE.MeshStandardMaterial({
    color: colors.secondary,
    roughness: 0.23,
    metalness: 0.62,
    envMapIntensity: 1.9,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: colors.accent,
    roughness: 0.40,
    metalness: 0.46,
    envMapIntensity: 1.4,
  });
  addSuitRimShader(primary, '#ffbe8a', 0.48, '#321e3f');
  addSuitRimShader(secondary, '#ffe6b0', 0.46, '#36233d');
  addSuitRimShader(accent, '#9ecaff', 0.38, '#281d38');

  // Preserve hdr.a = 1.0 so Swingverse's finish.frag does not apply edgeActor dark outlines to thruster cones
  const flame = new THREE.MeshBasicMaterial({
    color: colors.glow,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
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
      emissiveIntensity: 3.1,
      roughness: 0.08,
      metalness: 0.1,
    }),
    flame,
  };
}

function createExtrudedChestGeo() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.34, -0.3);
  shape.lineTo(0.34, -0.3);
  shape.lineTo(0.46, 0.12);
  shape.lineTo(0.39, 0.38);
  shape.lineTo(0.16, 0.44);
  shape.lineTo(-0.16, 0.44);
  shape.lineTo(-0.39, 0.38);
  shape.lineTo(-0.46, 0.12);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.4,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

const SHARED_CHEST_GEO = createExtrudedChestGeo();
const SHARED_PAULDRON_GEO = new THREE.SphereGeometry(0.25, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);

export function buildSculptedSuitRig(colors, frame = {}, includeFlames = true) {
  const rig = new THREE.Group();
  const materials = createSuitMaterials(colors);
  const { primary, secondary, accent, glow, flame } = materials;

  const parts = {
    flaps: [],
  };

  // Pelvis root pivot sits at human hip height (y = 1.02 so soles rest at y = 0)
  const pelvisPivot = new THREE.Group();
  pelvisPivot.position.y = 1.02;
  rig.add(pelvisPivot);
  parts.pelvisPivot = pelvisPivot;

  const pelvisMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.25, 0.22, 10), primary);
  pelvisMesh.scale.set(1.16, 1, 0.74);
  pelvisMesh.position.y = 0.04;
  pelvisMesh.castShadow = true;
  pelvisPivot.add(pelvisMesh);

  // Spine / Torso Pivot (child of pelvis for natural human lean, twist, & crouch)
  const spinePivot = new THREE.Group();
  spinePivot.position.y = 0.18;
  pelvisPivot.add(spinePivot);
  parts.spinePivot = spinePivot;
  parts.torso = spinePivot;

  // Segmented abs
  for (let i = 0; i < 2; i++) {
    const ab = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31 - i * 0.02, 0.28 - i * 0.02, 0.14, 10),
      i === 0 ? accent : primary
    );
    ab.scale.set(1.1, 1, 0.72);
    ab.position.y = 0.06 + i * 0.13;
    ab.castShadow = true;
    spinePivot.add(ab);
  }

  const chestGroup = new THREE.Group();
  chestGroup.position.y = 0.44;
  spinePivot.add(chestGroup);
  parts.chest = chestGroup;

  const chestCore = new THREE.Mesh(SHARED_CHEST_GEO, primary);
  chestCore.castShadow = true;
  chestCore.receiveShadow = true;
  chestGroup.add(chestCore);

  // Upper trim plates
  const pecGeo = new THREE.BoxGeometry(0.33, 0.25, 0.13);
  const pecL = new THREE.Mesh(pecGeo, secondary);
  pecL.position.set(-0.2, 0.16, 0.24);
  pecL.rotation.z = 0.14;
  pecL.rotation.y = -0.18;
  const pecR = new THREE.Mesh(pecGeo, secondary);
  pecR.position.set(0.2, 0.16, 0.24);
  pecR.rotation.z = -0.14;
  pecR.rotation.y = 0.18;
  chestGroup.add(pecL, pecR);

  // Collar ring
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 8, 16), accent);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.42, 0.02);
  chestGroup.add(collar);

  // Arc Reactor
  const reactorBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.08, 20), accent);
  reactorBezel.rotation.x = Math.PI / 2;
  reactorBezel.position.set(0, 0.13, 0.25);
  chestGroup.add(reactorBezel);

  const reactorRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.02, 8, 24), secondary);
  reactorRing.position.set(0, 0.13, 0.3);
  chestGroup.add(reactorRing);

  const reactorCore = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 20), glow);
  reactorCore.rotation.x = Math.PI / 2;
  reactorCore.position.set(0, 0.13, 0.28);
  chestGroup.add(reactorCore);
  parts.reactorCore = reactorCore;

  // Back Jetpack + Thruster Nozzles + Flight Flaps
  const jetpack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.2), accent);
  jetpack.position.set(0, 0.06, -0.28);
  jetpack.castShadow = true;
  chestGroup.add(jetpack);

  const spineStrip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.45, 0.07), glow);
  spineStrip.position.set(0, 0.06, -0.37);
  chestGroup.add(spineStrip);

  for (const side of [-1, 1]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 0.16, 12), secondary);
    nozzle.rotation.x = Math.PI / 2 + 0.15;
    nozzle.position.set(side * 0.16, 0.2, -0.38);
    const nozzleGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12), glow);
    nozzleGlow.rotation.x = Math.PI / 2 + 0.15;
    nozzleGlow.position.set(side * 0.16, 0.18, -0.45);
    chestGroup.add(nozzle, nozzleGlow);

    const flapPivot = new THREE.Group();
    flapPivot.position.set(side * 0.24, 0.22, -0.34);
    const flapMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.4, 0.04), primary);
    flapMesh.position.set(side * 0.09, -0.13, -0.02);
    const flapTrim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.05), secondary);
    flapTrim.position.set(side * 0.09, -0.3, -0.02);
    flapPivot.add(flapMesh, flapTrim);
    chestGroup.add(flapPivot);
    parts.flaps.push({ pivot: flapPivot, side });
  }

  // Wing Fins
  const wingFins = new THREE.Group();
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.055), secondary);
    fin.position.set(side * 0.45, 0.27, -0.34);
    fin.rotation.z = side * -0.34;
    fin.rotation.y = side * 0.2;
    wingFins.add(fin);
  }
  chestGroup.add(wingFins);
  parts.wingFins = wingFins;

  // Head / Helmet (child of chestGroup)
  const head = new THREE.Group();
  head.position.set(0, 0.68, 0.02);
  chestGroup.add(head);
  parts.head = head;

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), primary);
  cranium.scale.set(0.92, 1.12, 1.04);
  cranium.castShadow = true;
  head.add(cranium);

  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.135, 0.2, 10), primary);
  jaw.scale.set(0.95, 1, 1.12);
  jaw.position.set(0, -0.13, 0.03);
  head.add(jaw);

  const faceplate = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.31, 0.12), secondary);
  faceplate.position.set(0, -0.03, 0.18);
  head.add(faceplate);

  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.16), primary);
  brow.position.set(0, 0.13, 0.17);
  head.add(brow);

  const eyeGeo = new THREE.BoxGeometry(0.1, 0.038, 0.045);
  const eyeL = new THREE.Mesh(eyeGeo, glow);
  eyeL.position.set(-0.078, 0.035, 0.24);
  eyeL.rotation.z = -0.12;
  const eyeR = new THREE.Mesh(eyeGeo, glow);
  eyeR.position.set(0.078, 0.035, 0.24);
  eyeR.rotation.z = 0.12;
  head.add(eyeL, eyeR);

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.13, 0.32), secondary);
  crest.position.set(0, 0.28, -0.02);
  head.add(crest);
  parts.crest = crest;

  // Articulated Arms (Shoulder -> Elbow -> Palm)
  const buildArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.56, 0.32, 0);
    chestGroup.add(shoulder);

    const pauldron = new THREE.Mesh(SHARED_PAULDRON_GEO, primary);
    pauldron.scale.set(1.05, 0.95, 1.15);
    pauldron.rotation.z = side * -0.25;
    pauldron.castShadow = true;
    shoulder.add(pauldron);

    const pauldronRim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.028, 6, 16), secondary);
    pauldronRim.rotation.x = Math.PI / 2;
    pauldronRim.rotation.y = side * -0.25;
    pauldronRim.position.y = -0.04;
    shoulder.add(pauldronRim);

    const bicep = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.105, 0.36, 10), accent);
    bicep.position.set(0, -0.26, 0);
    bicep.castShadow = true;
    shoulder.add(bicep);

    // Real Elbow Pivot
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.45, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), primary);
    elbow.add(elbowCap);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.105, 0.42, 10), primary);
    forearm.position.set(0, -0.23, 0.01);
    forearm.castShadow = true;
    elbow.add(forearm);

    const gauntletTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.13, 0.15, 10), secondary);
    gauntletTrim.position.set(0, -0.18, 0.01);
    elbow.add(gauntletTrim);

    const palmGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.055, 12), glow);
    palmGlow.position.set(0, -0.46, 0.02);
    elbow.add(palmGlow);

    let palmFlame = null;
    if (includeFlames) {
      palmFlame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.62, 10), flame);
      palmFlame.rotation.x = Math.PI;
      palmFlame.position.set(0, -0.78, 0.02);
      elbow.add(palmFlame);
    }

    return { shoulder, elbow, pauldron, palmGlow, palmFlame };
  };

  parts.armL = buildArm(-1);
  parts.armR = buildArm(1);

  // Articulated Legs (Hip -> Knee -> Boot)
  const buildLeg = (side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.22, -0.02, 0);
    pelvisPivot.add(leg);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.135, 0.46, 10), secondary);
    thigh.position.set(0, -0.24, 0);
    thigh.castShadow = true;
    leg.add(thigh);

    // Real Knee Pivot
    const knee = new THREE.Group();
    knee.position.set(0, -0.48, 0);
    leg.add(knee);

    const kneeCap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.26), primary);
    kneeCap.position.set(0, 0, 0.04);
    knee.add(kneeCap);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.125, 0.46, 10), primary);
    shin.position.set(0, -0.24, 0);
    shin.castShadow = true;
    knee.add(shin);

    // Real Ankle Pivot (allows boot/thruster vectoring during hover, cruise, braking)
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.44, 0.03);
    knee.add(ankle);

    const bootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.18, 0.15, 10), secondary);
    bootFlare.position.set(0, 0, 0);
    ankle.add(bootFlare);

    const soleGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.04, 12), glow);
    soleGlow.position.set(0, -0.07, 0);
    ankle.add(soleGlow);

    let bootFlame = null;
    if (includeFlames) {
      bootFlame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.9, 10), flame);
      bootFlame.rotation.x = Math.PI;
      bootFlame.position.set(0, -0.51, 0);
      ankle.add(bootFlame);
    }

    return { leg, knee, ankle, bootFlame };
  };

  parts.legL = buildLeg(-1);
  parts.legR = buildLeg(1);

  applySuitAppearance(rig, materials, parts, colors, frame);

  return { rig, materials, parts };
}

export function applySuitAppearance(rig, materials, parts, colors, frame = {}) {
  materials.primary.color.set(colors.primary);
  materials.secondary.color.set(colors.secondary);
  materials.accent.color.set(colors.accent);
  materials.glow.color.set(colors.glow);
  materials.glow.emissive.set(colors.glow);
  materials.flame.color.set(colors.glow);

  const f = { bulk: 1, shoulderScale: 1, wingFins: true, crest: false, ...frame };
  rig.scale.set(f.bulk, 0.96 + (f.bulk - 1) * 0.55, f.bulk);
  parts.armL.pauldron.scale.set(1.05 * f.shoulderScale, 0.95 * f.shoulderScale, 1.15 * f.shoulderScale);
  parts.armR.pauldron.scale.set(1.05 * f.shoulderScale, 0.95 * f.shoulderScale, 1.15 * f.shoulderScale);
  parts.wingFins.visible = Boolean(f.wingFins);
  parts.crest.visible = Boolean(f.crest);
}
