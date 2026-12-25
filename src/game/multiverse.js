import * as THREE from 'three';

export const MULTIVERSE_THEMES = [
  {
    key: 'sunny',
    label: 'SUNNY METROPOLIS',
    weights: new THREE.Vector3(1, 0, 0),
    dusk: 0.0,
    sunColor: '#ffd198',
    sunIntensity: 3.35,
    skyColor: '#ccdfff',
    groundColor: '#695b88',
    hemiIntensity: 1.95,
    avenueColor: '#c5d3ff',
    avenueIntensity: 1.65,
    bounceColor: '#ffe0ba',
    bounceIntensity: 1.1,
    curtainColor: '#5ce1ff',
  },
  {
    key: 'cyber',
    label: 'NEON CYBER-CITY',
    weights: new THREE.Vector3(0, 1, 0),
    dusk: 0.78,
    sunColor: '#d946ef',
    sunIntensity: 2.45,
    skyColor: '#38bdf8',
    groundColor: '#2e1065',
    hemiIntensity: 2.1,
    avenueColor: '#a855f7',
    avenueIntensity: 2.35,
    bounceColor: '#22d3ee',
    bounceIntensity: 1.75,
    curtainColor: '#38bdf8',
  },
  {
    key: 'canyon',
    label: 'RED-ROCK CANYON',
    weights: new THREE.Vector3(0, 0, 1),
    dusk: 0.14,
    sunColor: '#ff8a3d',
    sunIntensity: 3.65,
    skyColor: '#fed7aa',
    groundColor: '#7c2d12',
    hemiIntensity: 1.85,
    avenueColor: '#fdba74',
    avenueIntensity: 2.25,
    bounceColor: '#f97316',
    bounceIntensity: 1.7,
    curtainColor: '#ffd166',
  },
];

const ADDITIVE_INK_SAFE = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
};

export function cycleThemeIndex(currentIndex) {
  return (currentIndex + 1) % MULTIVERSE_THEMES.length;
}

/**
 * Manages the 3 Multiverse Portals across Arc City, diamond-tessellated
 * Swing-Shift Curtain sweeps (`T` / portal fly-through), and seamless skybox/lighting morphs.
 */
export class MultiverseController {
  constructor(scene, lights, stageUniforms, vfx) {
    this.scene = scene;
    this.lights = lights; // { sunLight, fillLight, avenueFill, warmBounce }
    this.u = stageUniforms;
    this.vfx = vfx;

    this.themeIndex = 0;
    this.prevWeights = MULTIVERSE_THEMES[0].weights.clone();
    this.currWeights = MULTIVERSE_THEMES[0].weights.clone();
    this.currDusk = MULTIVERSE_THEMES[0].dusk;

    this.transitionTimer = 0;
    this.transitionDuration = 1.15;
    this.portalCooldown = 0;
    this.previous = new THREE.Vector3();
    this.hasPrevious = false;
    this.anchorWorld = new THREE.Vector3();

    this.group = new THREE.Group();
    this.group.name = 'MultiverseGroup';
    this.scene.add(this.group);

    this.portals = [];
    this._buildPortals();
    this._buildCurtainShell();

    this._tmpColorA = new THREE.Color();
    this._tmpColorB = new THREE.Color();
    this._projVec = new THREE.Vector3();
  }

  _buildPortals() {
    const portalConfigs = [
      { pos: new THREE.Vector3(0, 44, -92), yaw: 0, label: 'CYBER PORTAL' },
      { pos: new THREE.Vector3(82, 48, -14), yaw: Math.PI * 0.48, label: 'CANYON PORTAL' },
      { pos: new THREE.Vector3(-82, 42, -48), yaw: -Math.PI * 0.42, label: 'SUNNY PORTAL' },
    ];

    const outerGeo = new THREE.TorusGeometry(8.2, 0.34, 8, 28);
    const innerGeo = new THREE.TorusGeometry(6.8, 0.2, 6, 4); // Diamond frame
    const coreGeo = new THREE.CircleGeometry(6.7, 24);

    for (let i = 0; i < portalConfigs.length; i++) {
      const cfg = portalConfigs[i];
      const theme = MULTIVERSE_THEMES[(i + 1) % MULTIVERSE_THEMES.length];
      const root = new THREE.Group();
      root.position.copy(cfg.pos);
      root.rotation.y = cfg.yaw;

      const outerMat = new THREE.MeshBasicMaterial({
        color: theme.curtainColor,
        opacity: 0.72,
        ...ADDITIVE_INK_SAFE,
      });
      const innerMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        wireframe: true,
        opacity: 0.65,
        ...ADDITIVE_INK_SAFE,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: theme.sunColor,
        side: THREE.DoubleSide,
        opacity: 0.26,
        ...ADDITIVE_INK_SAFE,
      });

      const outerRing = new THREE.Mesh(outerGeo, outerMat);
      const innerDiamond = new THREE.Mesh(innerGeo, innerMat);
      const coreDisc = new THREE.Mesh(coreGeo, coreMat);
      root.add(outerRing, innerDiamond, coreDisc);
      this.group.add(root);

      this.portals.push({
        root,
        outerRing,
        innerDiamond,
        coreDisc,
        pos: cfg.pos,
        themeIndex: (i + 1) % MULTIVERSE_THEMES.length,
        radius: 7.9,
        normal: new THREE.Vector3(Math.sin(cfg.yaw), 0, Math.cos(cfg.yaw)),
      });
    }
  }

  _buildCurtainShell() {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    this.curtainWireMat = new THREE.MeshBasicMaterial({
      color: '#67e8f9',
      wireframe: true,
      opacity: 0.85,
      ...ADDITIVE_INK_SAFE,
    });
    this.curtainGlowMat = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      side: THREE.DoubleSide,
      opacity: 0.22,
      ...ADDITIVE_INK_SAFE,
    });
    this.curtainWire = new THREE.Mesh(geo, this.curtainWireMat);
    this.curtainGlow = new THREE.Mesh(geo, this.curtainGlowMat);
    this.curtainShell = new THREE.Group();
    this.curtainShell.add(this.curtainWire, this.curtainGlow);
    this.curtainShell.visible = false;
    this.group.add(this.curtainShell);
  }

  get currentTheme() {
    return MULTIVERSE_THEMES[this.themeIndex];
  }

  syncAtmosphere() {
    if (this.u.themeWeights) this.u.themeWeights.value.copy(this.currWeights);
    if (this.u.dusk) this.u.dusk.value = this.currDusk;
    if (this.u.night) this.u.night.value = this.currDusk;
  }

  reset() {
    this.hasPrevious = false;
    this.themeIndex = 0;
    this.currWeights.copy(this.currentTheme.weights);
    this.currDusk = this.currentTheme.dusk;
    this.syncAtmosphere();
    this.transitionTimer = 0;
    this.portalCooldown = 0;
    this.curtainShell.visible = false;
    if (this.u.curtainFx) this.u.curtainFx.value.set(0.5, 0.5, 0, 0);
  }

  triggerShift(worldPos, nextIndex = null, source = 'manual') {
    if (this.transitionTimer > 0) {
      return null;
    }
    this.prevWeights.copy(this.currWeights);
    this.themeIndex = nextIndex !== null ? nextIndex % MULTIVERSE_THEMES.length : cycleThemeIndex(this.themeIndex);
    this.transitionTimer = 0.001;
    this.portalCooldown = 2.6;

    if (worldPos) {
      this.anchorWorld.copy(worldPos).add(new THREE.Vector3(0, 1.3, 0));
    }
    const theme = this.currentTheme;
    this.curtainWireMat.color.set(theme.curtainColor);
    this.curtainGlowMat.color.set('#ffffff');
    this.curtainShell.position.copy(this.anchorWorld);
    this.curtainShell.scale.setScalar(2.2);
    this.curtainShell.visible = true;

    this.vfx?.spawnShockwaveDome?.(this.anchorWorld, theme.curtainColor, 26, 0.72);
    this.vfx?.spawnAnamorphicFlare?.(this.anchorWorld, theme.curtainColor, 12.0, 0.36);
    this.vfx?.spawnDiamondShards?.(this.anchorWorld, theme.curtainColor, 14, new THREE.Vector3(0, 1, 0), 1.45);
    return { theme, source };
  }

  update(dt, elapsed, playerPos, camera, onPortalShift) {
    this.portalCooldown = Math.max(0, this.portalCooldown - dt);

    // Sweep the chest across the portal plane, even on a long frame.
    for (let i = 0; i < this.portals.length; i++) {
      const p = this.portals[i];
      p.outerRing.rotation.z = elapsed * 0.9 + i;
      p.innerDiamond.rotation.z = -elapsed * 1.45 + i * 0.7;
      p.coreDisc.scale.setScalar(1 + Math.sin(elapsed * 3.1 + i) * 0.06);

      if (this.portalCooldown <= 0 && playerPos && this.hasPrevious) {
        const plane = p.pos.dot(p.normal);
        const a = this.previous.dot(p.normal) - plane;
        const b = playerPos.dot(p.normal) - plane;
        if (a === 0 || a * b > 0) continue;
        this._projVec.lerpVectors(this.previous, playerPos, a / (a - b));
        this._projVec.y += 1.2;
        if (this._projVec.distanceToSquared(p.pos) <= p.radius * p.radius) {
          const targetIdx =
            p.themeIndex === this.themeIndex ? cycleThemeIndex(this.themeIndex) : p.themeIndex;
          const res = this.triggerShift(playerPos, targetIdx, 'portal');
          if (res) onPortalShift?.(res.theme);
        }
      }
    }

    this.hasPrevious = !!playerPos;
    if (playerPos) this.previous.copy(playerPos);

    const targetTheme = this.currentTheme;
    if (this.transitionTimer > 0) {
      this.transitionTimer += dt;
      const t = Math.min(1, this.transitionTimer / this.transitionDuration);
      const ease = t * t * (3 - 2 * t);

      this.currWeights.lerpVectors(this.prevWeights, targetTheme.weights, ease);
      this.currDusk = THREE.MathUtils.lerp(this.currDusk, targetTheme.dusk, 1 - Math.exp(-5.5 * dt));

      // Project anchor for screen-space diamond-tessellated curtain sweep
      if (camera && this.u.curtainFx) {
        this._projVec.copy(this.anchorWorld).project(camera);
        const sx = this._projVec.z > 1 ? 0.5 : THREE.MathUtils.clamp(this._projVec.x * 0.5 + 0.5, 0.1, 0.9);
        const sy = this._projVec.z > 1 ? 0.5 : THREE.MathUtils.clamp(this._projVec.y * 0.5 + 0.5, 0.1, 0.9);
        this.u.curtainFx.value.set(sx, sy, ease, Math.sin(t * Math.PI) * 1.15);
      }

      // Expand 3D diamond wireframe shell over city blocks
      const shellR = 3.0 + Math.pow(t, 0.72) * 320.0;
      this.curtainShell.scale.setScalar(shellR);
      this.curtainShell.rotation.y += dt * 0.85;
      this.curtainShell.rotation.x += dt * 0.35;
      this.curtainWireMat.opacity = Math.max(0, (1 - t) * 0.88);
      this.curtainGlowMat.opacity = Math.max(0, Math.sin(t * Math.PI) * 0.24);

      if (t >= 1) {
        this.transitionTimer = 0;
        this.curtainShell.visible = false;
        if (this.u.curtainFx) this.u.curtainFx.value.set(0.5, 0.5, 0, 0);
      }
    } else {
      this.currWeights.lerp(targetTheme.weights, 1 - Math.exp(-6 * dt));
      this.currDusk = THREE.MathUtils.lerp(this.currDusk, targetTheme.dusk, 1 - Math.exp(-5 * dt));
      if (this.u.curtainFx) this.u.curtainFx.value.set(0.5, 0.5, 0, 0);
    }

    this.syncAtmosphere();

    // Smoothly blend key/fill scene lights to harmonize suit & enemies with current theme
    const rate = 1 - Math.exp(-5.5 * dt);
    if (this.lights) {
      const { sunLight, fillLight, avenueFill, warmBounce } = this.lights;
      if (sunLight) {
        sunLight.color.lerp(this._tmpColorA.set(targetTheme.sunColor), rate);
        sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, targetTheme.sunIntensity, rate);
      }
      if (fillLight) {
        fillLight.color.lerp(this._tmpColorA.set(targetTheme.skyColor), rate);
        fillLight.groundColor.lerp(this._tmpColorB.set(targetTheme.groundColor), rate);
        fillLight.intensity = THREE.MathUtils.lerp(fillLight.intensity, targetTheme.hemiIntensity, rate);
      }
      if (avenueFill) {
        avenueFill.color.lerp(this._tmpColorA.set(targetTheme.avenueColor), rate);
        avenueFill.intensity = THREE.MathUtils.lerp(avenueFill.intensity, targetTheme.avenueIntensity, rate);
      }
      if (warmBounce) {
        warmBounce.color.lerp(this._tmpColorA.set(targetTheme.bounceColor), rate);
        warmBounce.intensity = THREE.MathUtils.lerp(warmBounce.intensity, targetTheme.bounceIntensity, rate);
      }
    }
  }
}
