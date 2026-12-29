// The same names drive the GLB bind pose and the live animation targets.
// Mesh pivots (eyes, nozzles, bay doors) remain valid while their old skins are hidden.
export function vanguardJoints(p) {
  const targets = {
    pelvis: p.pelvisPivot,
    spine: p.spinePivot,
    chest: p.chest,
    helmet: p.head,
    visor: p.faceplatePivot,
  };
  for (const [i, side] of ['L', 'R'].entries()) {
    const arm = p['arm' + side], leg = p['leg' + side];
    for (const [name, node] of Object.entries({
      eye: p['eye' + side], shoulder: arm.shoulder, elbow: arm.elbow, hand: arm.hand,
      thigh: leg.leg, knee: leg.knee, ankle: leg.ankle, foot: leg.foot,
      flap: p.flaps[i].pivot, nozzle: p.nozzles[i].nozzle,
      pod: p.missilePods[i].pod, lid: p.missilePods[i].lid, hip: p.hipFlaps[i].mesh,
    })) targets[name + side] = node;
  }
  return targets;
}
