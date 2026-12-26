import * as THREE from 'three';
import { createSkyLighting } from '../swingverse/render/skyLighting.js';
import { MULTIVERSE_THEMES } from './multiverse.js';
import { makeStage, makeRenderer } from '../swingverse/render/index.js';
import { sheetBudget } from '../swingverse/render/budget.js';
import { createCitySurfaces } from '../arcCity/surfaces.js';
import surfacesUrl from '../arcCity/surfaces.ktx2?url';
import { buildArcDowntown } from '../arcCity/downtown.js';
import { QUALITY_PRESETS, getInitialQualityKey, createCityQuality } from './qualitySettings.js';
import sundownUrl from '../swingverse/art/sundown.webp?url';
import eastUrl from '../swingverse/art/east.webp?url';
import flightUrl from '../swingverse/art/flight.webp?url';

async function loadPaintingTexture(url, name) {
  const tex = new THREE.Texture();
  tex.name = name;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load painting ${name}: ${res.status}`);
  }
  const blob = await res.blob();
  if (typeof createImageBitmap === 'function') {
    try {
      tex.image = await createImageBitmap(blob, {
        imageOrientation: 'flipY',
        colorSpaceConversion: 'none',
      });
      tex.needsUpdate = true;
      return tex;
    } catch {
      // Fall back to Image decoding if createImageBitmap options are unsupported
    }
  }

  const objUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = objUrl;
    });
    tex.image = img;
    tex.flipY = true;
    tex.needsUpdate = true;
    return tex;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

export async function createSwingverseWorld(canvas, onProgress) {
  const renderer = makeRenderer(canvas, 'high-performance');
  // Only the final screen pass applies these. Intermediate targets stay linear.
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.88;

  const [sky, east, flight] = await Promise.all([
    loadPaintingTexture(sundownUrl, 'sundown'),
    loadPaintingTexture(eastUrl, 'east'),
    loadPaintingTexture(flightUrl, 'flight'),
  ]);

  let activePreset = QUALITY_PRESETS[getInitialQualityKey()] || QUALITY_PRESETS.high;
  const quality = createCityQuality(activePreset);
  const longest = Math.max(
    window.innerWidth,
    window.innerHeight,
    window.screen.width || window.innerWidth,
    window.screen.height || window.innerHeight
  ) * Math.min(window.devicePixelRatio || 1, activePreset.maxDpr);
  const sheets = sheetBudget({ low: false, longest });

  const stage = makeStage(renderer, {
    sky,
    art: { east, flight },
    low: false,
    portions: false,
    arcCity: true,
    sheets,
    quality,
  });

  stage.surfaces = createCitySurfaces(surfacesUrl, renderer.capabilities.getMaxAnisotropy());
  const resize = (w, h) => {
    const dpr = Math.min(window.devicePixelRatio || 1, activePreset.maxDpr);
    const scale = dpr * activePreset.renderScale;
    stage.resize(Math.max(1, w) * scale, Math.max(1, h) * scale);
  };

  const applyQuality = (presetKey) => {
    const next = QUALITY_PRESETS[presetKey];
    if (!next) return activePreset.key;
    activePreset = next;
    stage.surfaces.setQuality(next.key);
    stage.quality.setLevel(next.swingverseLevel);
    stage.shadowInterval = next.shadowInterval;
    stage.print?.tune({
      samples: next.msaaSamples,
      shaftDivisor: next.shaftDivisor,
      bloomLevels: next.bloomLevels,
      scatterEnabled: next.scatterEnabled,
      surfaceDetail: next.surfaceDetail,
    });
    stage.camera.far = next.farClip;
    stage.camera.updateProjectionMatrix();
    resize(window.innerWidth, window.innerHeight);
    return activePreset.key;
  };

  applyQuality(activePreset.key);

  stage.skyLighting = createSkyLighting(stage, sky, MULTIVERSE_THEMES);
  const builtArc = await buildArcDowntown(stage, onProgress);
  // Re-apply preset after build in case finish/freeze expects initial quality
  applyQuality(activePreset.key);

  const { scene, camera } = stage;
  const sunDir = stage.u.sun.value.clone().normalize();
  // Custom city materials already model aerial perspective. Standard Three.js
  // materials (vehicles, drones, suit) need a matching falloff of their own.
  const dayMist = new THREE.Color(0x9a97ba);
  const nightMist = new THREE.Color(0x292e61);
  const canyonMist = new THREE.Color(0xd57953);
  scene.fog = new THREE.Fog(dayMist, 60, 430);

  // Key sunset directional light (from Swingverse sun toward city)
  const [day] = MULTIVERSE_THEMES;
  const sunLight = new THREE.DirectionalLight(day.sunColor, day.sunIntensity);
  sunLight.position.copy(sunDir).multiplyScalar(220);
  scene.add(sunLight);

  // Neutral-balanced sky + street irradiance so white & tinted PBR plates stay color-true
  const fillLight = new THREE.HemisphereLight(day.skyColor, day.groundColor, day.hemiIntensity);
  scene.add(fillLight);

  // Camera-side front key fill so armor faces & Armory bays read crisp and color-accurate
  const avenueFill = new THREE.DirectionalLight(day.avenueColor, day.avenueIntensity);
  avenueFill.position.set(-sunDir.x * 80, 95, -sunDir.z * 160);
  scene.add(avenueFill);

  const warmBounce = new THREE.DirectionalLight(day.bounceColor, day.bounceIntensity);
  warmBounce.position.set(-70, 38, -120);
  scene.add(warmBounce);

  // Defended Arc Spire Core cradled atop Arc Plaza Nexus Pylon at (0, 19.5, -12)
  const spireCenter = new THREE.Vector3(0.0, 19.5, -12.0);

  const coreGroup = new THREE.Group();
  coreGroup.position.copy(spireCenter);
  const coreOrbMat = new THREE.MeshStandardMaterial({
    color: '#5ce1ff',
    emissive: '#38bdf8',
    emissiveIntensity: 3.0,
    roughness: 0.12,
    metalness: 0.2,
  });
  const coreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), coreOrbMat);
  const coreHaloMat = new THREE.MeshBasicMaterial({
    color: '#7dd3fc',
    wireframe: true,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const coreHalo = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.14, 10, 40), coreHaloMat);
  coreHalo.rotation.x = Math.PI / 2;
  const spireLight = new THREE.PointLight('#5ce1ff', 4.5, 45, 1.5);
  coreGroup.add(coreOrb, coreHalo, spireLight);
  scene.add(coreGroup);

  const spawnPad = new THREE.Vector3(0, 0.35, 16.0);

  const rooftopPads = [
    new THREE.Vector3(0, 0.35, 16.0),
    ...(builtArc?.rooftopPads ?? []),
  ];

  // Legacy fallback list (actual collisions built from stage.shapes via PhysicsWorld)
  const colliders = [];

  const healthyTint = new THREE.Color('#5ce1ff');
  const criticalTint = new THREE.Color('#ff3b3b');
  const workingTint = new THREE.Color();

  function update(dt, elapsed, coreHpRatio = 1) {
    const weights = stage.u.themeWeights.value;
    scene.fog.color.lerpColors(dayMist, nightMist, weights.y).lerp(canyonMist, weights.z);
    scene.environmentIntensity = 1.14 + 0.38 * weights.y - 0.18 * weights.z;
    coreOrb.rotation.y += dt * 1.1;
    coreOrb.rotation.x = Math.sin(elapsed * 1.4) * 0.22;
    coreHalo.rotation.x = Math.PI / 2 + Math.sin(elapsed * 0.9) * 0.35;
    coreHalo.rotation.y += dt * 1.6;

    workingTint.copy(criticalTint).lerp(healthyTint, Math.max(0, Math.min(1, coreHpRatio)));
    coreOrbMat.color.copy(workingTint);
    coreOrbMat.emissive.copy(workingTint);
    coreHaloMat.color.copy(workingTint);
    spireLight.color.copy(workingTint);
  }

  return {
    isSwingverse: true,
    renderer,
    scene,
    camera,
    stage,
    lights: { sunLight, fillLight, avenueFill, warmBounce },
    shapes: stage.shapes,
    spawnPad,
    spireCenter,
    rooftopPads,
    colliders,
    resize,
    applyQuality,
    getQualityKey: () => activePreset.key,
    update,
    render: (elapsed, dt, playerPos, actor) => stage.render(elapsed, dt, playerPos, actor),
  };
}
