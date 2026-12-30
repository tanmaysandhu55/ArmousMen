import * as THREE from 'three';
import { ARMOR_PRESETS } from './armors.js';
import { applySuitAppearance, buildSculptedSuitRig, setInspectionStance } from './suitModel.js';

export function buildHallOfArmor(scene, basePos, vanguard = null) {
  const group = new THREE.Group();
  group.position.copy(basePos);
  scene.add(group);

  const deckMat = new THREE.MeshStandardMaterial({
    color: '#2e3856',
    roughness: 0.34,
    metalness: 0.52,
    envMapIntensity: 1.55,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#7c8ea8',
    roughness: 0.32,
    metalness: 0.58,
    envMapIntensity: 1.65,
  });
  // Keep hdr.a = 1.0 behind curved glass bays so finish.frag does not ink the alcove
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#7dd3fc',
    transparent: true,
    opacity: 0.16,
    roughness: 0.1,
    metalness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

  const colliders = [];

  // Main Suit-Swap Gantry Platform at local (0, 0, 0)
  const gantryBase = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.35, 32), deckMat);
  gantryBase.position.y = 0.18;
  gantryBase.receiveShadow = true;
  group.add(gantryBase);
  colliders.push({
    type: 'cylinder',
    x: basePos.x,
    y: basePos.y + 0.175,
    z: basePos.z,
    radius: 4.5,
    halfHeight: 0.175,
  });

  const gantryGlowRing = new THREE.Mesh(
    new THREE.RingGeometry(3.2, 3.65, 40),
    new THREE.MeshBasicMaterial({ color: '#5ce1ff', side: THREE.DoubleSide })
  );
  gantryGlowRing.rotation.x = -Math.PI / 2;
  gantryGlowRing.position.y = 0.37;
  group.add(gantryGlowRing);

  const gantryInnerRing = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 1.85, 32),
    new THREE.MeshBasicMaterial({ color: '#f5b82e', side: THREE.DoubleSide })
  );
  gantryInnerRing.rotation.x = -Math.PI / 2;
  gantryInnerRing.position.y = 0.37;
  group.add(gantryInnerRing);

  // Moving holographic suit-scan ring
  const scanRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.15, 0.045, 8, 40),
    new THREE.MeshBasicMaterial({
      color: '#5ce1ff',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    })
  );
  scanRing.rotation.x = Math.PI / 2;
  scanRing.position.y = 1.6;
  group.add(scanRing);

  // 4 Robotic Assembly Arms around the Suit-Swap Pad
  const assemblyArms = [];
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const armPivot = new THREE.Group();
    armPivot.position.set(Math.cos(angle) * 3.8, 0.35, Math.sin(angle) * 3.8);
    armPivot.rotation.y = -angle;

    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.2, 0.32), trimMat);
    pillar.position.set(0, 1.1, 0);
    pillar.castShadow = true;

    const boom = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.18), trimMat);
    boom.position.set(-0.65, 2.35, 0);
    boom.rotation.z = 0.32;

    const laserTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#5ce1ff' })
    );
    laserTip.position.set(-1.35, 2.12, 0);

    armPivot.add(pillar, boom, laserTip);
    group.add(armPivot);
    assemblyArms.push({ pivot: armPivot, boom, laserTip, baseRot: -angle, index: i });
  }

  // Semicircle Hall of Armor Display Alcoves behind the pad
  const bayMeshes = [];
  let displayArmor = () => {};
  const bayPresets = ARMOR_PRESETS.filter((p) => !p.glbUrl);
  const bayCount = bayPresets.length;
  const arcRadius = 11.2;

  // Curved canopy header arch above bays
  const archGeo = new THREE.TorusGeometry(arcRadius, 0.45, 8, 36, Math.PI * 0.92);
  const arch = new THREE.Mesh(archGeo, trimMat);
  arch.rotation.x = Math.PI / 2;
  arch.rotation.z = Math.PI * 1.04;
  arch.position.set(0, 5.1, -1.2);
  group.add(arch);

  for (let i = 0; i < bayCount; i++) {
    const preset = bayPresets[i];
    const t = bayCount === 1 ? 0.5 : i / (bayCount - 1);
    const angle = Math.PI * 0.12 + t * Math.PI * 0.76; // 21 deg to 158 deg behind pad (-Z)
    const bx = Math.cos(angle) * arcRadius;
    const bz = -Math.sin(angle) * arcRadius - 0.5;

    const bay = new THREE.Group();
    bay.position.set(bx, 0, bz);
    bay.lookAt(basePos.x, basePos.y, basePos.z);

    // Pedestal
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.8, 0.5, 16), deckMat);
    ped.position.y = 0.25;
    ped.receiveShadow = true;
    bay.add(ped);

    const bayRingMat = new THREE.MeshBasicMaterial({ color: preset.colors.glow });
    const bayRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.05, 8, 28), bayRingMat);
    bayRing.rotation.x = Math.PI / 2;
    bayRing.position.y = 0.52;
    bay.add(bayRing);

    // Back frame columns + top header
    for (const sx of [-1.45, 1.45]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.4, 0.28), trimMat);
      col.position.set(sx, 2.2, -1.05);
      col.castShadow = true;
      bay.add(col);
    }

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(2.7, 4.1, 0.12), deckMat);
    backWall.position.set(0, 2.2, -1.12);
    bay.add(backWall);

    const headerGlow = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.14, 0.24),
      new THREE.MeshBasicMaterial({ color: preset.colors.glow })
    );
    headerGlow.position.set(0, 4.35, -0.75);
    bay.add(headerGlow);

    // Curved glass bay shield
    const glassArc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 3.8, 16, 1, true, -Math.PI * 0.35, Math.PI * 0.7),
      glassMat
    );
    glassArc.position.set(0, 2.4, 0);
    bay.add(glassArc);

    // Sculpted 3D Suit standing inside the alcove
    const built = buildSculptedSuitRig(preset.colors, preset.frame, false);
    const { rig } = built;
    const display = { id: preset.id, bay, rig, bayRingMat, headerGlow, baseGlow: preset.colors.glow };
    // Reuse the existing pedestal and collider for all Vanguard finishes.
    if (preset.frame.silhouette === 'vanguard' && vanguard) {
      const skin = vanguard.attach(built);
      skin.select(true);
      displayArmor = armor => {
        const active = armor.frame?.silhouette === 'vanguard' ? armor : preset;
        applySuitAppearance(rig, built.materials, built.parts, active.colors, active.frame);
        skin.select(true, active.frame.design);
        setInspectionStance(built.parts, Boolean(active.frame.design));
        display.id = active.id;
        display.baseGlow = active.colors.glow;
        headerGlow.material.color.set(active.colors.glow);
      };
    }
    rig.position.set(0, 0.52, 0);
    bay.add(rig);

    group.add(bay);
    colliders.push({
      type: 'cylinder',
      x: basePos.x + bx,
      y: basePos.y + 2.2,
      z: basePos.z + bz,
      radius: 1.65,
      halfHeight: 2.2,
    });
    bayMeshes.push(display);
  }

  // Overhead studio key light + rear rim light so gantry suits pop cleanly with true metallic color
  const bayLight = new THREE.PointLight('#fff8f0', 4.4, 34, 1.4);
  bayLight.position.set(0, 6.2, 3.2);
  group.add(bayLight);

  const bayRimLight = new THREE.PointLight('#ffd6aa', 3.6, 26, 1.4);
  bayRimLight.position.set(0, 4.4, -4.8);
  group.add(bayRimLight);

  let inspecting = false;
  let equipPulse = 0;

  function triggerSwapPulse(colorHex) {
    equipPulse = 1.0;
    scanRing.material.color.set(colorHex);
    gantryGlowRing.material.color.set(colorHex);
    for (const arm of assemblyArms) {
      arm.laserTip.material.color.set(colorHex);
    }
  }

  function update(dt, elapsed, selectedArmorId) {
    gantryGlowRing.rotation.z += dt * 0.4;
    gantryInnerRing.rotation.z -= dt * 0.7;

    if (equipPulse > 0) {
      equipPulse = Math.max(0, equipPulse - dt * 1.18);
      const t = 1 - equipPulse;
      scanRing.position.y = 0.4 + t * 2.45;
      scanRing.scale.setScalar(1 + Math.sin(equipPulse * Math.PI) * 0.18);
      scanRing.material.opacity = 0.95;
      for (const arm of assemblyArms) {
        const converge = Math.sin(t * Math.PI);
        arm.pivot.rotation.y = arm.baseRot + Math.sin(elapsed * 8 + arm.index) * 0.06 * converge;
        arm.boom.rotation.z = 0.32 - converge * 0.42;
        arm.laserTip.scale.setScalar(1 + converge * 1.6);
      }
    } else {
      scanRing.position.y = 1.55 + Math.sin(elapsed * 2.1) * 0.95;
      scanRing.scale.setScalar(1);
      scanRing.material.opacity = 0.55;
      for (const arm of assemblyArms) {
        arm.pivot.rotation.y = arm.baseRot + Math.sin(elapsed * 1.2 + arm.index) * 0.08;
        arm.boom.rotation.z = 0.32;
        arm.laserTip.scale.setScalar(1);
      }
    }

    // Keep the scan ring below the boots during close inspection.
    if (inspecting) {
      scanRing.position.y = 0.385;
      scanRing.scale.setScalar(0.42 + 0.14 * equipPulse);
      scanRing.material.opacity = 0.7 + 0.25 * equipPulse;
    }

    for (const b of bayMeshes) {
      const isSelected = b.id === selectedArmorId;
      b.rig.visible = true;
      b.bayRingMat.color.set(isSelected ? '#ffffff' : b.baseGlow);
      b.rig.position.y = 0.52 + (isSelected ? Math.sin(elapsed * 3) * 0.04 : 0);
    }
  }

  return {
    group,
    colliders,
    padWorldPos: basePos.clone(),
    setInspection(enabled) { inspecting = enabled; },
    displayArmor,
    triggerSwapPulse,
    update,
  };
}
