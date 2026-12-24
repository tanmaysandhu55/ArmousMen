// Earliest sphere contact during this frame, in seconds from the start.
export function hitTime(start, velocity, dt, center, radius) {
  const x = start.x - center.x;
  const y = start.y - center.y;
  const z = start.z - center.z;
  const c = x * x + y * y + z * z - radius * radius;
  if (c <= 0) return 0;
  const b = x * velocity.x + y * velocity.y + z * velocity.z;
  if (b >= 0) return Infinity;
  const a = velocity.lengthSq();
  const discriminant = b * b - a * c;
  if (discriminant < 0) return Infinity;
  const t = c / (Math.sqrt(discriminant) - b);
  return t <= dt ? t : Infinity;
}
