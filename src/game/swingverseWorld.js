import * as THREE from 'three';
import { makeStage, makeRenderer } from '../swingverse/render/index.js';
import { sheetBudget } from '../swingverse/render/budget.js';
import { createQuality } from '../swingverse/quality.js';
import { city as buildSwingverseCity } from '../swingverse/world.js';
import { QUALITY_PRESETS, getInitialQualityKey } from './qualitySettings.js';
import sundownUrl from '../swingverse/art/sundown.webp?url';
import eastUrl from '../swingverse/art/east.webp?url';
import flightUrl from '../swingverse/art/flight.webp?url';

function generateSwingverseEnvironment(renderer, sunDir) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  // Gradient twilight dome matching Swingverse sundown.webp + wash.frag irradiance
  const domeGeo = new THREE.SphereGeometry(24, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { uSunDir: { value: sunDir.clone().normalize() } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = clamp(d.y, -1.0, 1.0);
        float sunAmt = pow(max(0.0, dot(d, uSunDir)), 4.0);
        float sunHot = pow(max(0.0, dot(d, uSunDir)), 28.0);
        vec3 zenith = vec3(0.68, 0.74, 0.88);
        vec3 horizon = vec3(0.94, 0.86, 0.90);
        vec3 ground = vec3(0.42, 0.34, 0.44);
        vec3 col = y >= 0.0
          ? mix(horizon, zenith, smoothstep(0.0, 0.68, y))
          : mix(horizon * 0.78, ground, smoothstep(0.0, 0.55, -y));
        // Overhead & front studio reflection strips for crisp PBR metallic sheen without blue crush
        float topStudio = smoothstep(0.35, 0.88, y);
        float frontStudio = smoothstep(0.1, 0.85, d.z) * smoothstep(-0.2, 0.65, y);
        col += vec3(0.62, 0.62, 0.64) * topStudio;
        col += vec3(0.58, 0.56, 0.55) * frontStudio;
        col += vec3(1.15, 0.72, 0.44) * sunAmt;
        col += vec3(2.1, 1.75, 1.4) * sunHot;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const envRT = pmrem.fromScene(envScene, 0.03);
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return envRT.texture;
}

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
  const sunDir = stage.u.sun.value.clone().normalize();
  scene.environment = generateSwingverseEnvironment(renderer, sunDir);

  // Key sunset directional light (from Swingverse sun toward city)
  const sunLight = new THREE.DirectionalLight('#ffd4a8', 3.35);
  sunLight.position.copy(sunDir).multiplyScalar(220);
  scene.add(sunLight);

  // Neutral-balanced sky + street irradiance so white & tinted PBR plates stay color-true
  const fillLight = new THREE.HemisphereLight('#f2f4ff', '#785a6f', 1.95);
  scene.add(fillLight);

  // Camera-side front key fill so armor faces & Armory bays read crisp and color-accurate
  const avenueFill = new THREE.DirectionalLight('#fff5eb', 2.45);
  avenueFill.position.set(-sunDir.x * 80, 95, -sunDir.z * 160);
  scene.add(avenueFill);

  const warmBounce = new THREE.DirectionalLight('#ffe0ba', 1.45);
  warmBounce.position.set(-70, 38, -120);
  scene.add(warmBounce);

  // Grounded Arc Spire Pylon & Defended Core anchored on Roof 2 (x = -1, z = -20.5)
  const spireBase = new THREE.Vector3(-1.0, 0.0, -20.5);
  const spireCenter = new THREE.Vector3(spireBase.x, 16.5, spireBase.z);

  const spireTowerGroup = new THREE.Group();
  spireTowerGroup.position.copy(spireBase);
  const pylonMetalMat = new THREE.MeshStandardMaterial({
    color: '#4c5b7a',
    roughness: 0.34,
    metalness: 0.6,
    envMapIntensity: 1.5,
  });
  const pylonAccentMat = new THREE.MeshStandardMaterial({
    color: '#b8945e',
    roughness: 0.3,
    metalness: 0.65,
    envMapIntensity: 1.6,
  });

  const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 1.3, 8), pylonMetalMat);
  basePlinth.position.y = 0.65;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.65, 12.6, 8), pylonMetalMat);
  shaft.position.y = 7.4;
  const upperCollar = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 1.2, 1.1, 8), pylonAccentMat);
  upperCollar.position.y = 13.7;
  spireTowerGroup.add(basePlinth, shaft, upperCollar);

  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3 + Math.PI / 6;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.42, 14.5, 0.72), pylonAccentMat);
    rib.position.set(Math.cos(angle) * 1.95, 7.6, Math.sin(angle) * 1.95);
    rib.rotation.y = -angle;
    rib.rotation.z = 0.06;
    spireTowerGroup.add(rib);
  }
  scene.add(spireTowerGroup);

  // Add Pylon static collider to stage.shapes for PhysicsWorld Stage 2 builder
  stage.shapes.push(
    { x: spireBase.x, y: 0.65, z: spireBase.z, w: 6.0, h: 1.3, d: 6.0, r: 3.0, yaw: 0, slope: 0, tag: 'building', grip: true, roof: true, camera: true, player: true },
    { x: spireBase.x, y: 7.4, z: spireBase.z, w: 3.4, h: 12.8, d: 3.4, r: 1.7, yaw: 0, slope: 0, tag: 'building', grip: true, roof: true, camera: true, player: true }
  );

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

  const spawnPad = new THREE.Vector3(0, 0.38, 16.0);

  const rooftopPads = [
    new THREE.Vector3(0, 0.2, 16.0),
    new THREE.Vector3(-1.0, 0.2, -16.5),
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
