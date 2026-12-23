import * as THREE from 'three';

function createBuildingTexture(baseHex, litWindowHex, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  // Painterly vertical tonal bands & warm sunset sheen
  for (let i = 0; i < 64; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 198, 150, 0.055)' : 'rgba(16, 12, 36, 0.09)';
    ctx.fillRect(rand() * 256, 0, 8 + rand() * 28, 512);
  }

  // Horizontal architectural floor bands
  ctx.fillStyle = 'rgba(14, 12, 28, 0.22)';
  for (let y = 0; y < 512; y += 32) {
    ctx.fillRect(0, y, 256, 4);
  }

  // Crisp glowing dusk windows
  const cols = 8;
  const rows = 16;
  const padX = 16;
  const padY = 18;
  const cellW = (256 - padX * 2) / cols;
  const cellH = (512 - padY * 2) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = rand();
      if (lit > 0.62) {
        ctx.fillStyle = litWindowHex;
      } else if (lit > 0.36) {
        ctx.fillStyle = 'rgba(255, 178, 112, 0.45)';
      } else {
        ctx.fillStyle = 'rgba(20, 22, 44, 0.62)';
      }
      ctx.fillRect(
        padX + c * cellW + 4,
        padY + r * cellH + 5,
        cellW - 8,
        cellH - 10
      );
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const SUN_DIR = new THREE.Vector3(-0.68, 0.21, -0.7).normalize();
const FOG_COLOR = '#b05d7c';
const FOG_DENSITY = 0.00118;

function createSkyDome() {
  const geo = new THREE.SphereGeometry(980, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color('#132873') },
      uUpperMidColor: { value: new THREE.Color('#5a358c') },
      uLowerMidColor: { value: new THREE.Color('#ae4786') },
      uHorizonColor: { value: new THREE.Color('#ff8456') },
      uHorizonGlow: { value: new THREE.Color('#ffc478') },
      uSunDir: { value: SUN_DIR },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uUpperMidColor;
      uniform vec3 uLowerMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uHorizonGlow;
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        mat2 rot = mat2(0.82, -0.57, 0.57, 0.82);
        for (int i = 0; i < 4; i++) {
          v += amp * valueNoise(p);
          p = rot * p * 2.05 + vec2(11.3, 5.7);
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Rich Swingverse-inspired cobalt-indigo -> violet -> magenta -> coral-peach dusk sky
        vec3 col = mix(uHorizonGlow, uHorizonColor, smoothstep(0.0, 0.08, h));
        col = mix(col, uLowerMidColor, smoothstep(0.06, 0.24, h));
        col = mix(col, uUpperMidColor, smoothstep(0.22, 0.48, h));
        col = mix(col, uZenithColor, smoothstep(0.45, 0.86, h));

        // Sunset atmospheric halo & crisp sun disc
        float sunAmt = max(dot(dir, uSunDir), 0.0);
        col += vec3(1.0, 0.56, 0.36) * pow(sunAmt, 5.0) * 0.48;
        col += vec3(1.0, 0.78, 0.52) * pow(sunAmt, 18.0) * 0.55;
        col += vec3(1.0, 0.96, 0.88) * smoothstep(0.9968, 0.9993, sunAmt) * 1.6;

        // Painterly streaked dusk clouds projected onto sky dome
        if (dir.y > 0.025) {
          vec2 skyUv = dir.xz / (dir.y + 0.16);
          // Diagonal sweep toward the sunset
          vec2 windUv = vec2(skyUv.x * 0.55 + skyUv.y * 0.35, skyUv.y * 0.9 - skyUv.x * 0.25);
          windUv += vec2(uTime * 0.004, uTime * 0.0015);

          float n1 = fbm(windUv * 1.35);
          float n2 = fbm(windUv * 2.8 + vec2(3.1, -1.7));
          float cloudDensity = smoothstep(0.48, 0.76, n1 * 0.7 + n2 * 0.35);

          // Sunlit coral-peach edge vs deep cobalt-violet shadow body
          float sunEdge = smoothstep(0.32, 0.72, n1 + sunAmt * 0.38 - dir.y * 0.25);
          vec3 shadowCloud = mix(vec3(0.16, 0.20, 0.49), vec3(0.38, 0.24, 0.52), sunEdge);
          vec3 litCloud = mix(vec3(0.98, 0.42, 0.45), vec3(1.0, 0.72, 0.52), pow(sunAmt, 2.0));

          // Subtle painterly stipple texture breakup inside shadow clouds
          float stipple = hash21(floor(gl_FragCoord.xy * 0.35));
          float shadowMix = smoothstep(0.35, 0.75, sunEdge + (stipple - 0.5) * 0.14);
          vec3 cloudCol = mix(shadowCloud, litCloud, shadowMix);

          float horizonFade = smoothstep(0.025, 0.14, dir.y) * smoothstep(0.92, 0.35, dir.y);
          col = mix(col, cloudCol, cloudDensity * horizonFade * 0.86);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function createDuskRiverMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIR },
      uFogColor: { value: new THREE.Color(FOG_COLOR) },
      uFogDensity: { value: FOG_DENSITY },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz * 0.085;
        float w1 = sin(p.x * 2.3 + uTime * 1.15 + sin(p.y * 1.4 - uTime * 0.7));
        float w2 = cos(p.y * 3.1 - uTime * 1.45 + cos(p.x * 1.9 + uTime * 0.6));
        float w3 = sin((p.x + p.y) * 5.2 + uTime * 2.1);
        float ripple = (w1 + w2 * 0.7 + w3 * 0.4) * 0.12;

        vec3 normal = normalize(vec3(ripple * 0.75, 1.0, ripple * 0.95));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);

        // Twilight plum-indigo base -> rose-violet sky reflection
        vec3 deepWater = vec3(0.19, 0.17, 0.36);
        vec3 skyReflect = vec3(0.68, 0.36, 0.56);
        vec3 col = mix(deepWater, skyReflect, clamp(fresnel * 0.85 + 0.18, 0.0, 1.0));

        // Shimmering rose-peach & gold sun reflection path on ripples
        vec3 halfVec = normalize(uSunDir + viewDir);
        float specBroad = pow(max(dot(normal, halfVec), 0.0), 18.0);
        float specSharp = pow(max(dot(normal, halfVec), 0.0), 96.0);
        col += vec3(0.98, 0.54, 0.48) * specBroad * 0.65;
        col += vec3(1.0, 0.86, 0.68) * specSharp * 1.15;

        // Subtle wave crest highlight
        col += vec3(0.95, 0.65, 0.72) * smoothstep(0.14, 0.24, ripple) * 0.18;

        // Match scene FogExp2 cleanly
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function generateDuskEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(createSkyDome());
  const warmLight = new THREE.DirectionalLight('#ff9a59', 2.45);
  warmLight.position.copy(SUN_DIR).multiplyScalar(20);
  const coolLight = new THREE.DirectionalLight('#5474ff', 1.25);
  coolLight.position.set(10, 5, 10);
  envScene.add(warmLight, coolLight, new THREE.HemisphereLight('#ffb899', '#252a6b', 1.48));
  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return envRT.texture;
}

export function buildPainterlyDuskCity(scene) {
  const colliders = [];
  const rooftopPads = [];
  const trams = [];
  const clouds = [];

  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);

  const sky = createSkyDome();
  scene.add(sky);

  const hemi = new THREE.HemisphereLight('#ffb899', '#252a6b', 1.48);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ff9a59', 2.45);
  sun.position.copy(SUN_DIR).multiplyScalar(360);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 700;
  const d = 260;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const rimLight = new THREE.DirectionalLight('#5474ff', 1.25);
  rimLight.position.set(210, 95, 210);
  scene.add(rimLight);

  // City Ground & Dusk Avenue Strips
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshStandardMaterial({ color: '#27233b', roughness: 0.88, metalness: 0.1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Illuminated Avenue Centerlines & Streetlights
  const roadMat = new THREE.MeshStandardMaterial({ color: '#1b182c', roughness: 0.72 });
  const mainAve = new THREE.Mesh(new THREE.PlaneGeometry(520, 26), roadMat);
  mainAve.rotation.x = -Math.PI / 2;
  mainAve.position.set(-40, 0.06, 0);
  scene.add(mainAve);

  const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#ffcf86' });
  for (let lx = -220; lx <= 150; lx += 38) {
    for (const lz of [-12, 12]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), lampGlowMat);
      lamp.position.set(lx, 5.2, lz);
      scene.add(lamp);
    }
  }

  // Shimmering Dusk River (+X >= 175)
  const riverMat = createDuskRiverMaterial();
  const river = new THREE.Mesh(new THREE.PlaneGeometry(360, 1200, 1, 1), riverMat);
  river.rotation.x = -Math.PI / 2;
  river.position.set(355, 0.2, 0);
  scene.add(river);

  const seawall = new THREE.Mesh(
    new THREE.BoxGeometry(10, 3.2, 900),
    new THREE.MeshStandardMaterial({ color: '#473e5c', roughness: 0.8 })
  );
  seawall.position.set(175, 1.5, 0);
  seawall.receiveShadow = true;
  scene.add(seawall);

  // Central Arc Spire + Expansive Armory Terrace (y = 64)
  const spireGroup = new THREE.Group();
  const spireBase = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 30, 58, 12),
    new THREE.MeshStandardMaterial({ color: '#333958', roughness: 0.4, metalness: 0.58 })
  );
  spireBase.position.y = 29;
  spireBase.castShadow = true;
  spireBase.receiveShadow = true;
  spireGroup.add(spireBase);

  const spireDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 25, 6, 16),
    new THREE.MeshStandardMaterial({
      color: '#3f4a6b',
      roughness: 0.3,
      metalness: 0.72,
      envMapIntensity: 1.25,
    })
  );
  spireDeck.position.y = 61;
  spireDeck.castShadow = true;
  spireDeck.receiveShadow = true;
  spireGroup.add(spireDeck);

  // Terrace Perimeter Safety Lights
  const deckRim = new THREE.Mesh(
    new THREE.TorusGeometry(27.6, 0.22, 8, 48),
    new THREE.MeshBasicMaterial({ color: '#5ce1ff' })
  );
  deckRim.rotation.x = Math.PI / 2;
  deckRim.position.y = 64.1;
  spireGroup.add(deckRim);

  // Upper Arc Pylon behind the Hall of Armor
  const upperTower = new THREE.Mesh(
    new THREE.CylinderGeometry(4.8, 9.5, 58, 10),
    new THREE.MeshStandardMaterial({ color: '#272e47', roughness: 0.35, metalness: 0.7 })
  );
  upperTower.position.set(0, 91, -18);
  upperTower.castShadow = true;
  spireGroup.add(upperTower);

  const coreOrbMat = new THREE.MeshStandardMaterial({
    color: '#6ce8ff',
    emissive: '#38bdf8',
    emissiveIntensity: 3.0,
    roughness: 0.1,
  });
  const coreOrb = new THREE.Mesh(new THREE.OctahedronGeometry(7.2, 1), coreOrbMat);
  coreOrb.position.set(0, 126, -18);
  spireGroup.add(coreOrb);

  const coreHalo = new THREE.Mesh(
    new THREE.TorusGeometry(12.5, 0.75, 12, 48),
    new THREE.MeshBasicMaterial({ color: '#7ee8ff' })
  );
  coreHalo.position.set(0, 126, -18);
  spireGroup.add(coreHalo);

  const spireLight = new THREE.PointLight('#5ce1ff', 4.0, 140, 1.4);
  spireLight.position.set(0, 126, -18);
  spireGroup.add(spireLight);

  scene.add(spireGroup);
  colliders.push({ minX: -27, maxX: 27, minZ: -27, maxZ: 27, height: 64 });

  // Stylized Painterly Palette for City Blocks
  const buildingPalettes = [
    { wall: '#46395c', win: '#ffd18a' },
    { wall: '#5b3f5e', win: '#ffe1a8' },
    { wall: '#374263', win: '#9be7ff' },
    { wall: '#6c4959', win: '#ffc478' },
    { wall: '#4e4c6b', win: '#ffe5a3' },
  ];
  const buildingMats = buildingPalettes.map((p, idx) => {
    const tex = createBuildingTexture(p.wall, p.win, 100 + idx * 77);
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.72,
      metalness: 0.18,
      emissive: '#ffaa66',
      emissiveMap: tex,
      emissiveIntensity: 0.24,
    });
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#342c47',
    roughness: 0.8,
  });

  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const blockStep = 52;
  for (let gx = -4; gx <= 2; gx++) {
    for (let gz = -4; gz <= 4; gz++) {
      const cx = gx * blockStep;
      const cz = gz * blockStep;

      if (Math.abs(cx) < 48 && Math.abs(cz) < 48) continue;
      if (Math.abs(cz) < 16) continue;

      if (gx === 2 && Math.abs(gz) <= 1) {
        for (let t = 0; t < 7; t++) {
          const tx = cx + (rand() - 0.5) * 30;
          const tz = cz + (rand() - 0.5) * 30;
          const trunk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.6, 0.9, 5, 6),
            new THREE.MeshStandardMaterial({ color: '#4c3438', roughness: 0.9 })
          );
          trunk.position.set(tx, 2.5, tz);
          const foliage = new THREE.Mesh(
            new THREE.DodecahedronGeometry(3.8 + rand() * 1.5, 0),
            new THREE.MeshStandardMaterial({
              color: rand() > 0.5 ? '#c46555' : '#8d4c63',
              roughness: 0.85,
            })
          );
          foliage.position.set(tx, 6.8, tz);
          foliage.castShadow = true;
          scene.add(trunk, foliage);
        }
        continue;
      }

      const w = 22 + rand() * 16;
      const dLen = 22 + rand() * 16;
      const distFromCenter = Math.hypot(cx, cz);
      const h = Math.max(
        24,
        distFromCenter < 130 ? 55 + rand() * 72 : 28 + rand() * 54
      );

      const mat = buildingMats[Math.floor(rand() * buildingMats.length)];
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, dLen), mat);
      body.position.set(cx, h / 2, cz);
      body.castShadow = true;
      body.receiveShadow = true;
      scene.add(body);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 1.4, dLen + 0.8), roofMat);
      cap.position.set(cx, h + 0.7, cz);
      scene.add(cap);

      let totalH = h + 1.4;
      if (h > 68 && rand() > 0.32) {
        const crownH = 14 + rand() * 18;
        const crown = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.62, crownH, dLen * 0.62),
          mat
        );
        crown.position.set(cx, totalH + crownH / 2, cz);
        crown.castShadow = true;
        scene.add(crown);
        totalH += crownH;

        if (rand() > 0.4) {
          const spire = new THREE.Mesh(
            new THREE.CylinderGeometry(0.2, 0.7, 15, 6),
            new THREE.MeshBasicMaterial({ color: '#ffad70' })
          );
          spire.position.set(cx, totalH + 7.5, cz);
          const beacon = new THREE.Mesh(
            new THREE.SphereGeometry(0.7, 8, 8),
            new THREE.MeshBasicMaterial({ color: '#ff7b54' })
          );
          beacon.position.set(cx, totalH + 15.2, cz);
          scene.add(spire, beacon);
        }
      }

      colliders.push({
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minZ: cz - dLen / 2,
        maxZ: cz + dLen / 2,
        height: totalH,
      });
      rooftopPads.push({ x: cx, y: totalH, z: cz });
    }
  }

  // Iconic Suspension Bridge across the Dusk River
  const bridgeGroup = new THREE.Group();
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(220, 2.4, 18),
    new THREE.MeshStandardMaterial({ color: '#433b56', roughness: 0.75 })
  );
  deck.position.set(275, 22, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  bridgeGroup.add(deck);

  const towerXs = [215, 325];
  const towerMat = new THREE.MeshStandardMaterial({
    color: '#9e535e',
    roughness: 0.55,
    metalness: 0.3,
  });
  for (const tx of towerXs) {
    for (const tz of [-8.5, 8.5]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(4.2, 68, 4.2), towerMat);
      pylon.position.set(tx, 34, tz);
      pylon.castShadow = true;
      bridgeGroup.add(pylon);
    }
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(4, 3.5, 21), towerMat);
    crossBar.position.set(tx, 62, 0);
    bridgeGroup.add(crossBar);
  }

  const cableMat = new THREE.LineBasicMaterial({ color: '#ffd39c', transparent: true, opacity: 0.85 });
  for (const tz of [-8.5, 8.5]) {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = 165 + t * 220;
      const sag = Math.sin(t * Math.PI) * 18;
      const nearTower = Math.min(Math.abs(x - 215), Math.abs(x - 325));
      const y = nearTower < 40 ? 64 - nearTower * 0.75 : 28 + sag * 0.4;
      pts.push(new THREE.Vector3(x, y, tz));
    }
    bridgeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
  }
  scene.add(bridgeGroup);

  // Elevated Sky-Rail Track & Animated Trams
  const railY = 26;
  const railZ = -34;
  const railBeam = new THREE.Mesh(
    new THREE.BoxGeometry(480, 1.8, 3.4),
    new THREE.MeshStandardMaterial({ color: '#393252', roughness: 0.65 })
  );
  railBeam.position.set(-20, railY - 1.2, railZ);
  scene.add(railBeam);

  for (let px = -220; px <= 160; px += 48) {
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.4, railY - 1, 8),
      new THREE.MeshStandardMaterial({ color: '#312b47', roughness: 0.8 })
    );
    pillar.position.set(px, (railY - 1) / 2, railZ);
    scene.add(pillar);
  }

  for (let i = 0; i < 2; i++) {
    const tram = new THREE.Group();
    const car = new THREE.Mesh(
      new THREE.BoxGeometry(18, 3.6, 3.8),
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#fb923c',
        emissiveIntensity: 0.5,
        roughness: 0.4,
      })
    );
    const windows = new THREE.Mesh(
      new THREE.BoxGeometry(15, 1.4, 4.0),
      new THREE.MeshBasicMaterial({ color: '#fff3c4' })
    );
    windows.position.y = 0.5;
    tram.add(car, windows);
    tram.position.set(-220 + i * 240, railY + 1.8, railZ);
    scene.add(tram);
    trams.push({ mesh: tram, speed: 34, dir: i === 0 ? 1 : -1, minX: -245, maxX: 195 });
  }

  // Stylized 3D Parallax Dusk Cloud Ribbons (coral undersides, cobalt-violet tops)
  const cloudMat = new THREE.MeshLambertMaterial({
    color: '#9e4c7c',
    emissive: '#ff6f68',
    emissiveIntensity: 0.22,
    transparent: true,
    opacity: 0.42,
  });
  const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 14; i++) {
    const ribbon = new THREE.Group();
    const puffs = 2 + Math.floor(rand() * 3);
    for (let p = 0; p < puffs; p++) {
      const seg = new THREE.Mesh(cloudGeo, cloudMat);
      const sx = 34 + rand() * 48;
      const sy = 3.2 + rand() * 3.5;
      const sz = 14 + rand() * 18;
      seg.scale.set(sx, sy, sz);
      seg.position.set((p - (puffs - 1) * 0.5) * 26, (rand() - 0.5) * 4, (rand() - 0.5) * 12);
      ribbon.add(seg);
    }
    ribbon.rotation.y = 0.42 + (rand() - 0.5) * 0.3;
    ribbon.position.set(
      (rand() - 0.5) * 780,
      175 + rand() * 65,
      (rand() - 0.5) * 780
    );
    scene.add(ribbon);
    clouds.push({ mesh: ribbon, speed: 2.2 + rand() * 2.5 });
  }

  function update(dt, elapsed, coreHpRatio) {
    sky.material.uniforms.uTime.value = elapsed;
    riverMat.uniforms.uTime.value = elapsed;

    for (const c of clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 440) c.mesh.position.x = -440;
    }

    coreOrb.rotation.y += dt * 1.1;
    coreOrb.rotation.x = Math.sin(elapsed * 1.4) * 0.22;
    coreHalo.rotation.x = Math.PI / 2 + Math.sin(elapsed * 0.9) * 0.35;
    coreHalo.rotation.y += dt * 1.6;

    const healthy = new THREE.Color('#5ce1ff');
    const critical = new THREE.Color('#ff3b3b');
    const tint = critical.lerp(healthy, Math.max(0, Math.min(1, coreHpRatio)));
    coreOrbMat.color.copy(tint);
    coreOrbMat.emissive.copy(tint);
    coreHalo.material.color.copy(tint);
    spireLight.color.copy(tint);

    for (const t of trams) {
      t.mesh.position.x += t.speed * t.dir * dt;
      if (t.dir > 0 && t.mesh.position.x > t.maxX) t.mesh.position.x = t.minX;
      if (t.dir < 0 && t.mesh.position.x < t.minX) t.mesh.position.x = t.maxX;
    }
  }

  return {
    colliders,
    rooftopPads,
    spireCenter: new THREE.Vector3(0, 122, -18),
    spawnPad: new THREE.Vector3(0, 64.38, 6),
    update,
  };
}
