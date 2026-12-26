// Cohesive Swingverse-inspired painterly twilight palette & material helpers for Arc City.

export function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const matStyle = (color, kind = 'stone', ao = 1, glow = 0) => ({ color, kind, ao, glow });
export const glassStyle = (color = 0xdbeafe, glow = 0.72, ao = 1) => ({ color, kind: 'glass', glow, ao });
export const glowStyle = (color, glow = 1.6) => ({ color, kind: 'light', glow, ao: 1 });

// Negative glow marks dusk-sensitive lenses in the neon batch. Vary lamp
// temperature and output by position without advancing the layout RNG.
export function streetLamp(x, z, cool) {
  const seed = Math.abs(Math.round(x * 31 + z * 17));
  const level = 0.84 + (seed % 11) * 0.022;
  const color = cool ? (seed % 3 ? 0x82dcff : 0xb8edff)
    : (seed % 3 ? 0xffbf77 : 0xffdfa2);
  return glowStyle(color, -2.05 * level);
}

export const BRICK_TONES = [
  0x7c4048, // dusk crimson brick
  0x8c4e4a, // warm terracotta brick
  0x6b3a4a, // plum shadow brick
  0x995a4e, // sunlit rust brick
  0x5e3545, // deep burgundy loft brick
];

export const STONE_TONES = [
  0x8f7c86, // warm dusk limestone
  0x7b7188, // twilight slate stone
  0xa48a86, // peach-lit sandstone
  0x68657d, // cool granite
  0x937e76, // Art Deco travertine
];

export const STEEL_TONES = [
  0x343a54, // dark cobalt steel
  0x464e6c, // slate structural iron
  0x282d44, // deep gunmetal trim
  0x555e7c, // brushed pewter frame
];

export const PATINA_TONES = [
  0x447574, // oxidized copper patina
  0x3d677c, // dusk teal metal
  0x9c7b56, // warm bronze trim
  0x7c5a6c, // mauve metal spandrel
];

export const ROOF_TONES = [
  0x3f3c4e, // tar-gravel membrane
  0x4c4759, // weathered concrete roof
  0x594d58, // warm dusk roof slate
];

export const GLASS_TINTS = [
  0xd6e6ff, // bright cool office glass
  0xffe4c4, // warm amber interior glass
  0xbde6ff, // cyan stark tech glass
  0xe4d6ff, // twilight violet glass
  0xffd6cc, // coral warm interior
];

export const NEON_COLORS = [
  0x38bdf8, // arc cyan
  0xff7a5c, // sunset coral neon
  0xffc857, // warm gold neon
  0xf472b6, // electric magenta
  0x5eead4, // seafoam mint
];

export const AWNING_COLORS = [
  0xa83846, // striped burgundy-coral
  0x2e6f78, // teal cafe canvas
  0xb8683a, // sunset ochre
  0x464a7e, // royal twilight blue
];
