import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RepeatWrapping,
  RGFormat,
  ShaderMaterial,
} from 'three';
import { aerial } from '../swingverse/render/aerial.js';
import { makeRng } from './palette.js';

export const river = { north: 142, south: 232, mouth: 226, bridgeX: -214, level: 0.098 };
// Shared with the promenade mesh so reflected light stays under each fixture.
export const quayLights = { west: -398, inset: 6, spacing: 16, bridgeHalfWidth: 8.5 };
const profileWidth = 1024;

function waterGeometry() {
  const { north, south, mouth, level } = river;
  // Shared mouth vertices keep the estuary watertight. Piers, the bridge and
  // the outer headland occlude this surface through the normal depth buffer.
  const points = [
    [-5000, north],
    [mouth, north],
    [5000, north],
    [-5000, south],
    [mouth, south],
    [5000, south],
    [mouth, 5000],
    [5000, 5000],
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      points.flatMap(([x, z]) => [x, level, z]),
      3,
    ),
  );
  geometry.setIndex([3, 4, 0, 0, 4, 1, 4, 5, 1, 1, 5, 2, 6, 7, 4, 4, 7, 5]);
  return geometry;
}

// One texel per metre of each waterfront. Red stores the skyline height,
// green the distance back from the quay. No second scene render is needed.
function bankProfile(shapes) {
  const data = new Uint8Array(profileWidth * 2 * 2);
  for (const s of shapes) {
    if (s.tag !== 'building' || s.h < 4) continue;
    const south = s.z >= river.south;
    const setback = (south ? s.z - river.south : river.north - s.z) - s.d / 2;
    if (setback < 0 || setback > 68) continue;
    const x = s.x + profileWidth / 2;
    const end = Math.min(profileWidth, Math.round(x + s.w / 2));
    const height = Math.min(255, Math.round(s.y + s.h / 2));
    for (let i = Math.max(0, Math.round(x - s.w / 2)); i < end; i++) {
      const k = 2 * (i + (south ? profileWidth : 0));
      if (height <= data[k]) continue;
      data[k] = height;
      data[k + 1] = Math.round(setback);
    }
  }
  const map = new DataTexture(data, profileWidth, 2, RGFormat);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Integer wave periods let the two scrolling layers wrap without seams.
// Bake slopes once so the fragment shader only samples filtered textures.
function rippleMap() {
  const size = 128;
  const slopes = new Float32Array(size * size * 2);
  const rand = makeRng(1872);
  for (let i = 0; i < 26; i++) {
    const dx = Math.floor(rand() * 15) - 7,
      dz = 2 + Math.floor(rand() * 18);
    const phase = rand() * Math.PI * 2;
    const gain = 1 / Math.hypot(dx, dz);
    for (let y = 0, k = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const wave = Math.cos((x * dx + y * dz) * ((2 * Math.PI) / size) + phase) * gain;
        slopes[k++] += wave * dx;
        slopes[k++] += wave * dz;
      }
  }
  const data = new Uint8Array(slopes.length);
  for (let i = 0; i < data.length; i++)
    data[i] = Math.round(Math.min(255, Math.max(0, 127.5 + slopes[i] * 14)));
  const map = new DataTexture(data, size, size, RGFormat);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function buildWater(ctx) {
  const normals = rippleMap(),
    banks = bankProfile(ctx.shapes);
  const { time, sun, night, mist } = ctx.u;
  const material = new ShaderMaterial({
    name: 'HarbourWater',
    uniforms: { time, sun, night, mist, waves: { value: normals }, banks: { value: banks } },
    defines: { ARC_CITY: 1 },
    vertexShader: `
      varying vec3 surface;
      void main(){
        surface=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float time,night;
      uniform vec3 sun;
      uniform sampler2D waves,banks;
      varying vec3 surface;
      ${aerial}

      void main(){
        vec2 p=surface.xz;
        vec3 view=normalize(cameraPosition-surface);
        vec2 a=texture2D(waves,p/31.+time*vec2(.016,-.023)).rg-.5;
        vec2 b=texture2D(waves,p.yx/vec2(9.,14.)+time*vec2(-.027,.018)).gr-.5;
        vec2 tilt=a+.54*b;
        vec3 normal=normalize(vec3(tilt.x*.38,1.,tilt.y*.31));
        vec3 ray=reflect(-view,normal);
        float grazing=1.-clamp(dot(view,normal),0.,1.);
        float daylight=1.-night;
        float north=p.y-${river.north}.;
        float south=${river.south}.-p.y;
        float coast=p.x-${river.mouth}.;
        float beach=length(max(vec2(coast,south),0.));
        float edge=min(north,beach);
        float bridge=abs(p.x-(${river.bridgeX}.))-8.5;
        if(south>0.) edge=min(edge,bridge);

        // Intersect the reflected view with a strip of real building heights.
        // Dampen the displacement near grazing angles to avoid flickering.
        float bank=step(0.,-view.z);
        float gap=mix(north,south,bank);
        float reach=(gap+mix(17.,46.,bank))/max(.18,abs(view.z));
        float x=p.x-view.x*reach+tilt.x*12.;
        vec2 profile=texture2D(banks,vec2(.5+x/${profileWidth}.,.25+.5*bank)).rg*255.;
        float y=(gap+profile.g)*max(.025,view.y+tilt.y*.4)/max(.18,abs(view.z));
        float skyline=smoothstep(-2.,2.,profile.r-y)*smoothstep(0.,5.,profile.r);
        skyline*=smoothstep(.1,.34,abs(view.z))*(1.-smoothstep(100.,240.,gap))*step(0.,gap);
        skyline*=1.-smoothstep(475.,512.,abs(x));

        float sunward=max(0.,dot(ray,sun));
        vec3 sky=mix(vec3(.64,.48,.56),vec3(.15,.41,.68),smoothstep(.0,.7,ray.y));
        sky=mix(vec3(.075,.10,.29),sky,daylight);
        #ifdef ENVMAP_TYPE_CUBE_UV
          sky=mix(sky,skyPaint(bilinearCubeUV(skyMap,ray,4.)),.66);
        #endif
        vec3 deep=mix(vec3(.015,.053,.125),vec3(.026,.215,.29),daylight);
        vec3 color=mix(deep,sky,.28+.55*grazing*grazing);
        color+=vec3(.08,.16,.21)*tilt.y;
        color=mix(color,vec3(.043,.068,.16)+daylight*vec3(.04,.06,.07),.64*skyline);
        float glint=smoothstep(.987,.9997,sunward);
        color+=vec3(1.,.68,.37)*daylight*(.26*pow(sunward,12.)+1.15*glint)*(1.-skyline);
        // Project the south quay lamps onto the ripples without a mirror camera.
        float bankX=p.x-view.x*south/max(.18,-view.z);
        float origin=mix(${quayLights.west + quayLights.inset}.,
          ${river.bridgeX + quayLights.bridgeHalfWidth + quayLights.inset},step(0.,bankX-(${river.bridgeX}.)));
        float spacing=${quayLights.spacing}.;
        float lampX=origin+spacing*floor(.5+(bankX-origin)/spacing);
        float lamps=step(origin,lampX)*step(lampX, ${river.mouth - 1}.)
          *step(${quayLights.bridgeHalfWidth + 1},abs(lampX-(${river.bridgeX}.)));
        float ripple=abs(bankX-lampX+tilt.x*(1.+south*.24));
        float streak=(1.-smoothstep(.08,.73+max(0.,south)*.05,ripple))
          *(1.-smoothstep(0.,18.,south))*step(0.,south)*smoothstep(.1,.44,-view.z);
        color+=vec3(1.,.62,.28)*lamps*streak*(.28+.95*night)*smoothstep(-.2,.18,tilt.y);
        color*=.68+.32*smoothstep(0.,5.,edge);
        float foam=1.-smoothstep(.02,.62,edge+.24*tilt.y);
        color+=vec3(.36,.72,.78)*foam*(.42+.52*daylight);
        gl_FragColor=vec4(linearPaint(air(max(color,vec3(.001)),surface)),1.);
      }`,
  });
  ctx.skyLighting?.bind(material);
  material.addEventListener('dispose', () => {
    normals.dispose();
    banks.dispose();
  });
  const water = new Mesh(waterGeometry(), material);
  water.name = 'ArcCityWater';
  ctx.scene.add(water);
  return water;
}
