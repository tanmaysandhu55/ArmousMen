import * as THREE from 'three';
import { MULTIVERSE_THEMES } from './multiverse.js';
import { makeStage, makeRenderer } from '../swingverse/render/index.js';
import { sheetBudget } from '../swingverse/render/budget.js';
import { buildArcDowntown } from '../arcCity/downtown.js';
import { QUALITY_PRESETS, getInitialQualityKey, createCityQuality } from './qualitySettings.js';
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
        // A cool sky, dark street and warm window bands give curved metal
        // distinct reflection edges. This runs only during the PMREM bake.
        vec3 zenith = vec3(0.32, 0.50, 0.85);
        vec3 horizon = vec3(1.05, 0.76, 0.58);
        vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.75, y));
        float sector = atan(d.x, d.z + 0.00001) * 5.092958;
        float block = floor(sector);
        float height = 0.05 + 0.26 * fract(sin(block * 12.9898) * 43758.5453);
        float skyline = 1.0 - smoothstep(height - 0.012, height, y);
        float glass = smoothstep(0.08, 0.16, fract(sector)) * smoothstep(-0.2, 0.08, y);
        vec3 street = vec3(0.095, 0.085, 0.135) + glass * vec3(0.09, 0.13, 0.21);
        float windows = step(0.75, fract(44.0 * y)) * glass;
        street += windows * vec3(0.75, 0.40, 0.16);
        col = mix(col, street, skyline);
        float strip = 1.0 - smoothstep(0.035, 0.12, abs(y - 0.59));
        col += vec3(1.35, 1.65, 2.0) * strip * smoothstep(-0.6, 0.5, d.z);
        col += vec3(0.86, 0.50, 0.22) * sunAmt + vec3(3.2, 2.2, 1.35) * sunHot;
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
      surfaceDetail: next.surfaceDetail,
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
    scene.environmentIntensity = 1 - 0.44 * weights.y;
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
