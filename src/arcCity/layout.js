// Shared Downtown grid coordinates for Arc City (Step 3).
// All blocks, roads, traffic lanes, viaducts, and distant skyline align cleanly to this grid.

export const NS_AVENUES = [
  { x: -168, roadW: 16, pad: 3.5 },
  { x: -110, roadW: 16, pad: 3.5 },
  { x: -52, roadW: 16, pad: 3.5 },
  { x: 52, roadW: 16, pad: 3.5 },
  { x: 110, roadW: 16, pad: 3.5 },
  { x: 168, roadW: 16, pad: 3.5 },
];

export const EW_STREETS = [
  { z: -182, roadW: 16, pad: 3.5 },
  { z: -124, roadW: 16, pad: 3.5 },
  { z: -68, roadW: 16, pad: 3.5, hasViaduct: true },
  { z: 14, roadW: 26, pad: 3.5, interruptedByPlaza: true }, // Grand Stark Blvd (open east for Debug course)
  { z: 72, roadW: 16, pad: 3.5 },
  { z: 126, roadW: 18, pad: 4.0 }, // South Waterfront Esplanade edge
];

// The route planner, signal masts and animated bulbs share the same junctions.
export const DISTRICT_AVENUES = [-328, -214, 226, 342];
export const SIGNAL_AVENUES = [...NS_AVENUES.map(({ x }) => x), ...DISTRICT_AVENUES];
export const SIGNAL_STREETS = [{ z: -334, roadW: 16 }, { z: -270, roadW: 16 }, ...EW_STREETS];

// Central column (-41..+41) around Arc Spire & Plaza (z: -57..+27)
export const PLAZA_BOUNDS = { minX: -36, maxX: 36, minZ: -57, maxZ: 28, topY: 0.35 };

// Downtown buildable city blocks: each subdivided into 2-4 architectural parcels in towers.js
export const DOWNTOWN_BLOCKS = [
  // Row A: Far North Financial Row (z: -171..-135)
  { id: 'A0', minX: -157, maxX: -121, minZ: -171, maxZ: -135, role: 'highrise' },
  { id: 'A1', minX: -99, maxX: -63, minZ: -171, maxZ: -135, role: 'twinBridge' },
  { id: 'A2', minX: -41, maxX: 41, minZ: -171, maxZ: -135, role: 'vistaPortal' }, // Leaves sun canyon opening!
  { id: 'A3', minX: 63, maxX: 99, minZ: -171, maxZ: -135, role: 'highrise' },
  { id: 'A4', minX: 121, maxX: 157, minZ: -171, maxZ: -135, role: 'rotunda' },

  // Row B: Upper Midtown North of Elevated Viaduct (z: -113..-79)
  { id: 'B0', minX: -157, maxX: -121, minZ: -113, maxZ: -79, role: 'loftBrick' },
  { id: 'B1', minX: -99, maxX: -63, minZ: -113, maxZ: -79, role: 'highrise' },
  { id: 'B2L', minX: -41, maxX: -12, minZ: -113, maxZ: -79, role: 'glassBlade' },
  { id: 'B2R', minX: 12, maxX: 41, minZ: -113, maxZ: -79, role: 'decoBrick' },
  { id: 'B3', minX: 63, maxX: 99, minZ: -113, maxZ: -79, role: 'twinBridge' },
  { id: 'B4', minX: 121, maxX: 157, minZ: -113, maxZ: -79, role: 'highrise' },

  // Row C: Midtown Flanking Arc Plaza (z: -57..-3, Plaza occupies -41..+41)
  { id: 'C0', minX: -157, maxX: -121, minZ: -57, maxZ: -3, role: 'highrise' },
  { id: 'C1', minX: -99, maxX: -63, minZ: -57, maxZ: -3, role: 'loftBrick' },
  { id: 'C3', minX: 63, maxX: 99, minZ: -57, maxZ: -3, role: 'glassBlade' },
  { id: 'C4', minX: 121, maxX: 157, minZ: -57, maxZ: -3, role: 'rotunda' },

  // Row D: South Plaza Combat Rooftop District (z: +31..+61)
  { id: 'D0', minX: -157, maxX: -121, minZ: 31, maxZ: 61, role: 'loftBrick' },
  { id: 'D1', minX: -99, maxX: -63, minZ: 31, maxZ: 61, role: 'arenaRoof' },
  { id: 'D2', minX: -41, maxX: 41, minZ: 31, maxZ: 61, role: 'arenaRoof' },
  { id: 'D3', minX: 63, maxX: 99, minZ: 31, maxZ: 61, role: 'arenaRoof' },
  { id: 'D4', minX: 121, maxX: 157, minZ: 31, maxZ: 61, role: 'loftBrick' },

  // Row E: Bayfront Promenade Edge (z: +83..+115)
  { id: 'E0', minX: -157, maxX: -121, minZ: 83, maxZ: 115, role: 'rotunda' },
  { id: 'E1', minX: -99, maxX: -63, minZ: 83, maxZ: 115, role: 'loftBrick' },
  { id: 'E2', minX: -41, maxX: 41, minZ: 83, maxZ: 115, role: 'decoBrick' },
  { id: 'E3', minX: 63, maxX: 99, minZ: 83, maxZ: 115, role: 'loftBrick' },
  { id: 'E4', minX: 121, maxX: 157, minZ: 83, maxZ: 115, role: 'highrise' },
];
