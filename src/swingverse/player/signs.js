import { Vector4, MathUtils } from 'three';

const { clamp } = MathUtils;

// Retained solely for glowing billboard/sign light registration used by world/blocks/afterhours.js.
export function registerPanel(ctx, x, z, yaw, u, bottom, w, h, thickness, cast) {
  if (w < 0.98 || h < 0.95 || thickness < 0.05) return;
  const nx = Math.sin(yaw);
  const nz = Math.cos(yaw);
  const panels = (ctx.panels ??= []);
  const throwM = clamp(1.91 * Math.sqrt(w * h), 4.6, 48);
  panels.push({ x: x + u * nz, z: z - u * nx, nx, nz, bottom, top: bottom + h, w: w * 0.5, thickness, cast, throwM });
  ctx.u.panelCast ??= { value: Array.from({ length: 3 }, () => new Vector4(0, 0, 0, 0)) };
}
