import * as THREE from 'three';
import { MULTIVERSE_THEMES } from './multiverse.js';
import { makeStage, makeRenderer } from '../swingverse/render/index.js';
import { sheetBudget } from '../swingverse/render/budget.js';
import { createQuality } from '../swingverse/quality.js';
import { buildArcDowntown } from '../arcCity/downtown.js';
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
    arcCity: true,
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

  const builtArc = await buildArcDowntown(stage, onProgress);
  // Re-apply preset after build in case finish/freeze expects initial quality
  applyQuality(activePreset.key);

  const { scene, camera } = stage;
  const sunDir = stage.u.sun.value.clone().normalize();
  scene.environment = generateSwingverseEnvironment(renderer, sunDir);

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
