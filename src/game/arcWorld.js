import * as THREE from 'three';
import { MULTIVERSE_THEMES } from './multiverse.js';
import { createCitySurfaces } from '../arcCity/surfaces.js';
import surfacesUrl from '../arcCity/surfaces.ktx2?url';
import { buildArcDowntown } from '../arcCity/downtown.js';
import { QUALITY_PRESETS, getInitialQualityKey, createCityQuality } from './qualitySettings.js';
import { createStage, localSun } from '../arcCity/stage.js';

export async function createArcWorld(canvas, onProgress) {
  const renderer = new THREE.WebGLRenderer({canvas, powerPreference:'high-performance'});
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.88;
  let activePreset = QUALITY_PRESETS[getInitialQualityKey()] || QUALITY_PRESETS.high;
  const stage = createStage(renderer,createCityQuality(activePreset));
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
    stage.quality.setLevel(next.key);
    stage.screen.tune(next);
    stage.camera.far = next.farClip;
    stage.camera.updateProjectionMatrix();
    resize(window.innerWidth, window.innerHeight);
    return activePreset.key;
  };

  applyQuality(activePreset.key);


  const builtArc = await buildArcDowntown(stage, onProgress);
  const { scene, camera } = stage;
  const sunDir = stage.u.sun.value.clone().normalize();
  const dayMist = new THREE.Color(0x9a97ba);
  const nightMist = new THREE.Color(0x292e61);
  const canyonMist = new THREE.Color(0xd57953);
  scene.fog = new THREE.FogExp2(dayMist, 0.00255);


  const [day] = MULTIVERSE_THEMES;
  const sunLight = new THREE.DirectionalLight(day.sunColor, day.sunIntensity);
  sunLight.position.copy(sunDir).multiplyScalar(220);
  scene.add(sunLight);
  const track = localSun(renderer,sunLight,scene);
  stage.shadows = (focus,actor) => track(focus,actor,activePreset);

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
    stage.u.mist.value.copy(scene.fog.color);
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
    isArcCity: true,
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
