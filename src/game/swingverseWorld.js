import * as THREE from 'three';
import { makeStage, makeRenderer } from '../swingverse/render/index.js';
import { sheetBudget } from '../swingverse/render/budget.js';
import { createQuality } from '../swingverse/quality.js';
import { city as buildSwingverseCity } from '../swingverse/world.js';
import { QUALITY_PRESETS, getInitialQualityKey } from './qualitySettings.js';
import { generateDuskEnvironment } from './city.js';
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

  const [sky, east, flight] = await Promise.all([
    loadPaintingTexture(sundownUrl, 'sundown'),
    loadPaintingTexture(eastUrl, 'east'),
    loadPaintingTexture(flightUrl, 'flight'),
  ]);

  let activePreset = QUALITY_PRESETS[getInitialQualityKey()] || QUALITY_PRESETS.high;
  const quality = createQuality({ tier: 'high', mode: 'auto', pin: activePreset.swingverseLevel });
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
    sheets,
    quality,
  });

  const resize = (w, h) => {
    const dpr = Math.min(window.devicePixelRatio || 1, activePreset.maxDpr);
    const scale = dpr * activePreset.renderScale;
    stage.resize(Math.max(1, w) * scale, Math.max(1, h) * scale);
  };

  const applyQuality = (presetKey) => {
    const next = QUALITY_PRESETS[presetKey];
    if (!next) return activePreset.key;
    activePreset = next;
    stage.quality.setLevel(next.swingverseLevel);
    stage.shadowInterval = next.shadowInterval;
    stage.print?.tune({
      samples: next.msaaSamples,
      shaftDivisor: next.shaftDivisor,
      bloomLevels: next.bloomLevels,
      scatterEnabled: next.scatterEnabled,
    });
    stage.camera.far = next.farClip;
    stage.camera.updateProjectionMatrix();
    resize(window.innerWidth, window.innerHeight);
    return activePreset.key;
  };

  applyQuality(activePreset.key);

  await buildSwingverseCity(stage, onProgress);
  // Re-apply preset after build in case finish/freeze expects initial quality
  applyQuality(activePreset.key);

  const { scene, camera } = stage;
  scene.environment = generateDuskEnvironment(renderer);

  // Match metallic PBR entities (Iron Men suit, Hall of Armor, enemies) to Swingverse's dusk sun & bounce light
  const sunDir = stage.u.sun.value.clone().normalize();
  const sunLight = new THREE.DirectionalLight('#ffb17a', 2.65);
  sunLight.position.copy(sunDir).multiplyScalar(220);
  scene.add(sunLight);

  const fillLight = new THREE.HemisphereLight('#7894d8', '#4a2e54', 1.35);
  scene.add(fillLight);

  const backRim = new THREE.DirectionalLight('#6cb8ff', 0.85);
  backRim.position.copy(sunDir).multiplyScalar(-140).add(new THREE.Vector3(0, 60, 0));
  scene.add(backRim);

  // Defended Arc Spire Core beacon visible above the foreground Swingverse rooftops
  const spireCenter = new THREE.Vector3(0, 14.5, -19);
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
  });
  const coreHalo = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.14, 10, 40), coreHaloMat);
  coreHalo.rotation.x = Math.PI / 2;
  const spireLight = new THREE.PointLight('#5ce1ff', 4.5, 45, 1.5);
  coreGroup.add(coreOrb, coreHalo, spireLight);
  scene.add(coreGroup);

  const spawnPad = new THREE.Vector3(0, 0.38, 16.0);

  const rooftopPads = [
    new THREE.Vector3(0, 0.2, 16.0),
    new THREE.Vector3(0, 0.2, -19),
    new THREE.Vector3(31, -2.35, -2),
  ];

  // Stage 1 temporary landing colliders; Stage 2 replaces these with all ctx.shapes colliders
  const colliders = [
    { minX: -16, maxX: 16, minZ: 2, maxZ: 25, height: 20, topY: 0, bottomY: -20 },
    { minX: -16, maxX: 16, minZ: -29, maxZ: -9, height: 20, topY: 0, bottomY: -20 },
    { minX: 22, maxX: 40, minZ: -29, maxZ: 25, height: 18, topY: -2.55, bottomY: -20.55 },
  ];

  const healthyTint = new THREE.Color('#5ce1ff');
  const criticalTint = new THREE.Color('#ff3b3b');
  const workingTint = new THREE.Color();

  function update(dt, elapsed, coreHpRatio = 1) {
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
