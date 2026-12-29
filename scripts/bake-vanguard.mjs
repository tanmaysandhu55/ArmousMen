// Original Vanguard flight armour. Measurements match the existing joint
// positions at rest. Bake with npm run bake:vanguard, never during play.
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { writeFileSync } from 'node:fs';
import { ARMOR_PRESETS } from '../src/game/armors.js';
import { buildSculptedSuitRig } from '../src/game/suitModel.js';
import { vanguardJoints } from '../src/game/vanguardJoints.js';
import { packModel } from './pack-transit.mjs';
import { forge } from './vanguard-geometry.mjs';

const preset = ARMOR_PRESETS.find(p=>p.id==='mk4-vanguard');
const {rig,parts} = buildSculptedSuitRig(preset.colors,preset.frame,false);
rig.scale.setScalar(1);
rig.updateMatrixWorld(true);
const targets = vanguardJoints(parts);
const names = Object.keys(targets);
const red='primary', copper='secondary', dark='accent', glow='glow', glass='visor';
const channels=[red,copper,dark,glow,glass];
const {bind,shell,panel,hub,blade,shield,strip,fine,geometry}=forge(names,channels);
const down=[0,-1,0];

// The graphite pressure suit carries the weight through the waist.
// Floating pieces are fitted over it, leaving space to bend at the hips.
bind('pelvis');
shell(dark,[[907,92,80,0,-18],[960,193,128,0,-16],[1034,223,139,0,-18],[1100,218,139],[1160,180,110]],16);
blade(dark,[[0,915,76,44,7],[0,986,130,93,22],[0,1084,137,111,18]],18);
bind('spine');
shell(dark,[[1015,204,119,0,-8],[1120,185,126],[1226,177,120],[1348,214,149],[1440,254,153],[1540,259,145]],16);
blade(red,[[0,1000,146,12,6],[0,1060,148,79,16],[0,1210,137,93,25],[0,1374,157,139,30],[0,1484,166,160,24]],31);
blade(dark,[[0,1025,152,1,1],[0,1111,169,3,1],[0,1210,163,3,1],[0,1388,193,4,1]],4);
blade(dark,[[0,1032,-142,40,4],[0,1176,-132,94,13],[0,1368,-159,112,14],[0,1502,-166,133,10]],21,true);
fine(()=>{
  for(let i=0;i<5;i++){
    const y=1090+i*56;
    const z=-144-Math.abs(y-1165)*.15;
    panel(dark,[[-68,y+29],[0,y+6],[68,y+29],[51,y],[0,y-19],[-51,y]],z,9,4);
  }
});

bind('chest');
shell(dark,[[1330,215,133],[1480,281,164],[1620,320,189],[1744,344,174],[1812,277,132],[1868,114,93]],18);
shell(dark,[[1822,112,83],[1887,92,95],[1990,82,80],[2028,105,90]],14);
shell(red,[[1801,208,121],[1846,202,148,0,-8,-25],[1884,155,135,0,-7,-26],[1889,118,127,0,-13,-25]],16);
fine(()=>{
  for(let y=1886;y<1930;y+=15) shell(dark,[[y,96,98],[y+6,98,99],[y+13,97,97]],16);
});
blade(red,[[0,1328,165,17,8],[0,1440,175,148,21],[0,1542,165,250,44],[0,1669,169,265,50],[0,1773,141,228,44],[0,1831,114,96,18]],37);
// Split chest aperture, aligned with the existing chest shot.
for(const [y,z] of [[1643,224],[1680,223]]){
  panel(dark,[[-80,y-15],[68,y-15],[80,y+15],[-68,y+15]],z,18,2);
  panel(glow,[[-66,y-7],[59,y-7],[66,y+7],[-59,y+7]],z+10,4,1);
}
blade(dark,[[0,1342,178,2,1],[0,1440,201,3,1],[0,1542,214,3,1],[0,1616,221,3,1],[0,1698,228,2,1],[0,1773,187,3,1],[0,1831,138,3,1]],9);
blade(red,[[0,1369,-161,42,6],[0,1490,-185,176,26],[0,1705,-197,274,26],[0,1806,-160,248,28],[0,1870,-98,112,11]],48,true);
blade(dark,[[0,1374,-183,7,6],[0,1490,-216,24,7],[0,1631,-228,32,9],[0,1705,-229,33,7],[0,1802,-196,21,7],[0,1858,-134,8,4]],24,true);

// One continuous dark shield tapers down into the chin. Its concealed
// inner liner is still visible while the animator raises the shield.
bind('helmet');
shell(dark,[[1927,67,71,0,54],[1983,114,125,0,26],[2086,138,155,0,7],[2163,143,137,0,5],[2231,102,104],[2261,66,69]],20);
shell(red,[[1990,101,111,0,-10,46],[2077,148,155,0,-15,47],[2156,157,173,0,-5,31],[2228,135,152,0,-4,11],[2269,95,109,0,-5],[2287,48,69,0,-2],[2292,21,38]],24);
blade(dark,[[0,2019,-120,3,1],[0,2080,-168,4,2],[0,2156,-183,5,2],[0,2228,-159,4,2],[0,2269,-118,4,1],[0,2287,-77,3,1]],9,true);
bind('visor');
const canopy=[
  [1929,40,34,128,13],[1946,66,66,108,55],[1998,107,142,52,85],
  [2063,148,195,8,54],[2125,157,202,1,35],[2141,157,186,6,49],
];
shield(glass,canopy,24);
// The raised chin exposes the underside. Fold the lining back into the
// lower rim so the viewer cannot see through its single-sided outer skin.
const lining=canopy.map(([y,w,d,z,lift])=>[y+2,w-4,d-5,z-4,lift]);
shield(dark,[...lining.reverse(),canopy[0]],24);
shell(dark,[[1930,32,22,0,137],[1948,60,41,0,126],[1989,87,59,0,106],[2029,88,58,0,92]],16);
shield(red,[
  [2141,157,186,6,49],[2149,159,188,5,48],[2192,155,180,3,26],
  [2247,122,137,1,5],[2287,53,73,0,0],[2293,14,29,0,0],
],24);
shield(dark,[[2136,158,194,4,48],[2144,159,192,4,49]],24);
blade(dark,[[0,2144,200,2,1],[0,2192,187,3,1],[0,2247,145,3,1],[0,2288,79,3,1]],10);

for(const [side,sign] of [['L',-1],['R',1]]){
  const joint=name=>bind(name+side,sign);
  bind('helmet',sign);
  // Swept ear cowling, tip of the cheek and a small illuminated temple slit.
  blade(red,[[55,1943,138,6,3,-2],[110,2000,91,24,9,-32],[147,2075,20,16,8,-41],[150,2139,-8,12,5,-35],[142,2188,-27,9,3,-30]],24);
  blade(red,[[89,1974,-56,9,5,9],[128,2040,-63,25,14,22],[141,2127,-86,24,17,34],[135,2194,-64,11,9,18]],13,true);
  bind('visor',sign);
  blade(copper,[[24,1930,157,5,3],[52,1954,159,7,2,-4],[99,2013,131,10,2,-10],[139,2074,83,10,4,-13],[151,2094,50,5,2,-8]],9);
  blade(red,[[35,1936,146,7,3,-3],[75,1968,132,18,11,-12],[115,2019,103,20,10,-23],[145,2068,58,15,7,-21],[153,2101,14,8,4,-23]],29);

  joint('eye');
  strip(glow,canopy,[
    [39,2.64,.01],[43,2.8,.06],[48,2.98,.1],[53,3.17,.13],
    [58,3.3,.13],[63,3.42,.12],[68,3.53,.08],[73,3.61,.01]
  ]);
  bind('visor',sign);
  fine(()=>{
    blade(dark,[[35,2161,194,2,1],[69,2190,175,4,1,-3],[90,2227,140,4,1,-3],[87,2250,110,2,1,-3]],8);
  });

  bind('chest',sign);
  blade(red,[[91,1458,184,9,6,-2],[152,1548,173,111,34,-31],[180,1659,160,136,51,-51],[194,1744,147,131,45,-42],[227,1815,96,81,26,-23],[247,1842,44,43,13,-14]],42);
  blade(red,[[73,1731,201,4,2,-2],[126,1784,163,49,17,-16],[163,1837,119,42,11,-8],[144,1874,63,28,9,-7]],32);
  blade(dark,[[7,1386,186,3,1],[93,1497,211,7,2,-2],[195,1566,206,7,1,-4],[288,1637,151,6,1,-8]],10);
  blade(copper,[[82,1420,190,3,2],[145,1492,186,11,3,-4],[245,1556,161,12,4,-9],[290,1597,129,5,2,-6]],10);
  joint('pod');
  shell(red,[[1764,55,78,287,-56],[1810,69,97,286,-64],[1850,51,77,274,-50,-10]],12);
  joint('lid');
  shell(copper,[[1845,54,78,274,-50,-10],[1857,52,78,272,-48,-10],[1868,37,59,266,-42,-12]],12);
  joint('hip');
  blade(red,[[207,911,59,7,5,-3],[204,987,81,42,15,-49],[193,1051,94,46,18,-39],[194,1124,52,17,10,-35]],46);
  bind('spine',sign);
  for (let i=0;i<2;i++){
    const y=1165+i*124;
    blade(red,[[81,y-53,151,4,3],[125,y+9,130,34,12,-26],[171+i*22,y+63,96,36,10,-36],[187+i*28,y+112,50,13,6,-14]],23);
    fine(()=>blade(copper,[[104,y-12,153,2,1],[144,y+41,132,6,2,-5],[193+i*18,y+89,81,6,3,-7]],8));
  }

  // Vector's rear thrusters nest inside two folding dorsal blades.
  // Each blade travels with its own flap. The lit diffuser vectors with the jet.
  joint('flap');
  blade(red,[[74,1264,-167,6,5],[86,1391,-203,41,14,7],[99,1563,-245,66,23,5],[118,1713,-251,69,25,3],[143,1805,-191,68,13,24],[130,1863,-106,23,7,11]],40,true);
  blade(dark,[[79,1276,-183,3,1],[93,1427,-243,16,6],[106,1598,-282,27,8],[123,1716,-284,26,7],[147,1799,-218,14,3,6]],22,true);
  blade(red,[[120,1391,-199,4,3],[175,1568,-233,31,14,10],[213,1690,-201,62,26,21],[246,1789,-168,59,14,24],[212,1841,-117,21,12,18]],40,true);
  fine(()=>{
    blade(copper,[[128,1401,-209,3,1],[170,1590,-254,4,1,2],[177,1716,-250,5,2,2],[201,1807,-193,4,1,3]],8,true);
  });
  joint('nozzle');
  blade(dark,[[91,1348,-223,6,4],[104,1507,-282,14,6],[116,1631,-299,21,7],[125,1724,-302,19,6],[131,1754,-287,5,3]],20,true);
  blade(glow,[[91,1362,-240,2,1],[103,1450,-278,6,2],[116,1587,-308,6,2],[121,1640,-312,2,2]],9,true);
  fine(()=>blade(copper,[[94,1350,-236,2,1],[120,1505,-290,3,2],[138,1651,-305,3,1]],8,true));

  // Small shoulder caps, exposed woven flex zones and curved vambraces.
  joint('shoulder');
  shell(dark,[[1403,48,51,430],[1479,69,74,430],[1586,83,94,430,8],[1686,83,84,426],[1760,106,106,418],[1816,75,78,411]],12);
  shell(red,[[1663,86,92,437,0,9],[1702,123,124,435],[1780,134,139,418],[1846,101,119,401],[1871,68,86,391],[1875,40,44,386]],16);
  blade(red,[[513,1629,55,7,1,-8],[484,1708,97,59,21,-34],[419,1795,125,92,19,-9],[393,1858,75,57,12,-3],[391,1873,34,26,4]],22);
  blade(copper,[[517,1638,65,3,1],[469,1709,132,8,3,-4],[410,1737,148,9,2,1],[376,1756,144,8,2,3],[333,1807,108,4,1,4]],14);
  blade(red,[[493,1646,-60,7,2,6],[449,1733,-117,80,22,24],[417,1813,-124,86,19,9],[391,1865,-74,36,5,5]],27,true);
  fine(()=>{
    blade(dark,[[444,1521,83,3,2],[450,1588,100,26,5,-6],[427,1655,96,34,6,1]],21);
    for(let i=0;i<3;i++){
      const y=1564+23*i;
      panel(dark,[[395,y],[476,y+23],[465,y+29],[400,y+9]],-86,9,3);
    }
  });
  joint('elbow');
  shell(dark,[[1092,47,52,430,8],[1171,55,62,430],[1309,72,69,431],[1410,69,67,429],[1468,57,63,430]],12);
  shell(red,[[1130,64,66,431,6],[1242,88,85,444,0],[1335,95,90,448],[1382,81,78,448,1,-12]],12);
  blade(red,[[400,1129,55,9,4],[424,1203,82,44,13,11],[465,1320,92,75,16,-22],[493,1382,48,40,12,-31],[508,1443,2,9,3,-4]],26);
  blade(red,[[447,1120,-61,6,4],[466,1245,-89,50,15,15],[477,1365,-88,60,18,21],[484,1436,-44,16,7,9]],28,true);
  fine(()=>blade(copper,[[396,1152,63,3,1],[442,1227,102,6,1,2],[505,1321,93,5,2,-4],[529,1378,33,3,1,-7]],6));
  shell(copper,[[1091,58,65,430,9],[1100,62,65,430,9],[1111,57,62,430,7]],10);
  joint('hand');
  shell(dark,[[995,64,57,433,15],[1039,70,62,433,13],[1094,51,53,430,8]],10);
  blade(red,[[409,1005,58,18,7,3],[434,1027,69,51,8],[434,1072,63,45,9],[427,1090,59,22,5]],14);
  for(let i=0;i<4;i++){
    const x=386+i*32;
    const y=903+Math.abs(i-1)*9;
    shell(dark,[[y,11,15,x,18],[y+34,15,19,x,40],[984,16,21,x,39],[1019,16,20,x,33]],6);
    fine(()=>shell(red,[[970,15,18,x,38],[991,15,22,x,38],[1009,16,22,x,33]],6));
  }
  shell(dark,[[949,13,14,362,48],[982,19,25,353,39],[1041,25,32,381,24]],7);
  hub(glow,[430,1005,2],down,[[30,0],[26,14]],10);

  // Armour follows the quadriceps, with separated knee cups and ankle fairings.
  joint('thigh');
  shell(dark,[[502,73,76,165],[585,88,90,165],[747,113,109,166,-3],[887,126,115,162,-7],[966,121,115,156,-13],[1031,99,108,155,-15]],14);
  blade(red,[[198,568,74,6,3,-3],[194,654,102,50,13,-11],[181,799,118,76,18,-8],[216,908,112,74,22,-31],[250,1007,45,35,14,-31],[241,1062,19,8,3,-2]],44);
  blade(red,[[155,624,-93,7,3,-5],[196,715,-114,44,15,8],[231,856,-115,57,19,36],[240,961,-98,42,15,31],[232,1007,-64,12,4,9]],31,true);
  blade(red,[[236,629,20,6,2],[258,758,42,30,12,-34],[270,895,49,35,12,-39],[257,980,32,21,8,-19]],76);
  fine(()=>{
    blade(copper,[[157,655,108,2,1],[134,766,134,4,2,1],[169,887,149,5,2,-2],[237,989,85,3,1,-3]],11);
    blade(dark,[[219,668,105,3,1],[224,766,128,5,3,-4],[264,875,110,6,3,-6],[283,927,55,2,1,-5]],14);
  });
  // Flush inner thigh fairing, under the painted outer blade.
  blade(red,[[218,598,55,5,3,-3],[244,719,85,41,13,-32],[256,846,78,42,15,-42],[259,941,65,34,10,-36],[254,980,42,13,4,-11]],38);
  joint('knee');
  shell(dark,[[59,65,72,165],[160,62,72,165],[313,82,96,170,-12],[406,91,99,166,-9],[503,86,101,165],[561,71,76,164]],12);
  blade(red,[[163,421,94,17,6],[157,491,112,69,19],[165,553,103,68,20],[163,589,88,41,9]],30);
  blade(dark,[[166,454,123,7,2],[165,522,137,53,7],[163,565,123,36,4]],14);
  shell(red,[[91,67,78,166],[159,77,84,166],[319,102,120,172,-8],[395,101,115,174,-9,-19],[430,90,104,169,-10,-26]],12);
  blade(red,[[146,71,78,5,3],[169,154,83,40,12,-5],[182,290,107,66,18,-18],[200,373,95,65,20,-26],[226,435,55,27,12,-20]],29);
  blade(red,[[148,110,-86,12,5],[169,239,-115,37,16],[198,352,-126,62,19,21],[205,434,-112,33,9,12]],28,true);
  blade(red,[[301,166,-143,3,2],[272,248,-107,23,10,7],[254,317,-72,19,8,16],[241,342,-47,7,3,4]],23,true);
  fine(()=>{
    blade(copper,[[142,117,88,2,1],[128,251,103,5,2,2],[137,330,113,5,2,1],[179,348,121,3,1,-2]],7);
    blade(dark,[[154,168,-113,2,1],[178,294,-143,15,4],[190,368,-153,12,3]],8,true);
  });
  joint('ankle');
  shell(dark,[[38,64,82,165],[69,83,92,165],[124,61,65,165]],10);
  joint('foot');
  shell(dark,[[0,84,148,165,57],[12,93,163,165,63],[30,97,163,165,64]],14);
  shell(red,[[26,97,159,165,64],[51,96,163,165,60,-6],[80,84,138,165,43,-15],[118,66,89,165,14,-16]],14);
  blade(dark,[[112,25,180,3,1],[158,47,225,39,6,-2],[171,74,185,39,7,-3],[170,113,96,24,3]],20);
  hub(glow,[165,13,30],down,[[52,0],[41,12]],10);
}


// Build a real glTF skin. Preserve rest transforms even across intermediate
// groups such as the shared shoulder-pod carrier.
const model=new T.Group();
model.name='Vanguard_Vector';
const bones=new Map();
for (const [name,node] of Object.entries(targets)) {
  const bone=new T.Bone();
  bone.name=name;
  let ancestor=node.parent;
  while (ancestor!==rig && !bones.has(ancestor)) ancestor=ancestor.parent;
  const local=new T.Matrix4().copy(ancestor.matrixWorld).invert().multiply(node.matrixWorld);
  local.decompose(bone.position,bone.quaternion,bone.scale);
  (bones.get(ancestor)??model).add(bone);
  bones.set(node,bone);
}
model.updateMatrixWorld(true);
const skeleton=new T.Skeleton([...bones.values()]);
for (const name of channels) {
  const {geometry:geo,baseCount}=geometry(name);
  const luminous=name===glow;
  const material=new T.MeshStandardMaterial({
    color:preset.colors[name]??0x101624,
    emissive:luminous?preset.colors.glow:0,
    metalness:luminous ? .08 : name===glass ? .68 : name===dark ? .32 : .83,
    roughness:luminous ? .14 : name===glass ? .12 : name===dark ? .55 : .32,
  });
  material.name=name;
  const mesh=new T.SkinnedMesh(geo,material);
  mesh.name='Vanguard_'+name;
  mesh.userData.baseCount=baseCount;
  mesh.bind(skeleton);
  model.add(mesh);
  console.log(name,baseCount/3,'base triangles,',geo.index.count/3,'full');
}
globalThis.FileReader=class {
  async readAsArrayBuffer(blob) {
    this.result=await blob.arrayBuffer();
    this.onloadend();
  }
};
const result=await new GLTFExporter().parseAsync(model,{binary:true,trs:true});
const packed=await packModel(Buffer.from(result));
writeFileSync('public/models/vanguard.glb',packed);
console.log(names.length,'joints,',packed.length,'bytes');
