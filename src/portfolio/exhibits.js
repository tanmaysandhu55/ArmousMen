// The order follows the three bays on the plaza-facing wall, west to east.
export const exhibits = [
  {
    name: 'Experience', x: -11.1, width: 5.1, accent: '#81e7df',
    title: 'Cybrancee', subtitle: 'January 2026 – present',
    items: [
      {
        label: 'Server operations', title: 'Server administrator',
        text: 'When a game server behaves differently from what its owner expects, I check the active settings, troubleshoot the live server and tune its configuration for performance.',
        tools: ['Game hosting', 'Configuration', 'Performance tuning'],
      },
      {
        label: 'Documentation', title: 'Technical writer',
        text: 'I write knowledge base articles that walk server owners through mod setup and command-line operations. I break the setup into steps that a customer can repeat without a support call.',
        tools: ['Technical writing', 'Mod frameworks', 'Command line'],
      },
    ],
  },
  {
    name: 'Projects', x: 0, width: 12, accent: '#ffcc89',
    title: 'Selected work', subtitle: 'Browser graphics, AI and data',
    items: [
      {
        label: 'Iron Men', title: 'Iron Men',
        text: 'I built the city you’re flying through. Three.js draws the skyline and armour, while Rapier handles collisions. The same streets host two experiences, a quiet portfolio tour and a wave defence game.',
        tools: ['Three.js', 'JavaScript', 'Rapier'],
        link: '?mode=combat', action: 'Play Iron Men',
      },
      {
        label: 'FloorPlan3D', title: 'FloorPlan3D',
        text: 'For the Meta Global AI Hackathon, I’m building a tool that turns a floor plan into a 3D map. An AI draft identifies rooms. I added a 2D editor so people can correct missed doors, windows and scale before exploring the space.',
        tools: ['Python', 'Flask', 'Three.js', 'In development'],
      },
      {
        label: 'IPL prediction', title: 'IPL prediction',
        text: 'Can recent form and venue help predict a cricket match? I prepared historical IPL data, added opposition and head-to-head features, then compared classification and regression models using held-out data and cross-validation.',
        tools: ['Pandas', 'NumPy', 'Scikit-learn'],
      },
    ],
  },
  {
    name: 'Skills', x: 11.1, width: 5.1, accent: '#c1b3ff',
    title: 'Skills gallery', subtitle: 'Explore a skill through a project',
    items: [
      {
        label: 'Systems', title: 'Undo and redo',
        text: 'In my C/C++ state manager, each state links to its previous and next states. That lets the user step back or forward in constant time. I managed the memory for each node myself.',
        tools: ['C/C++', 'Doubly linked lists', 'Memory management'],
      },
      {
        label: 'Databases', title: 'CarePulse',
        text: 'I designed a relational database for hospital management. I defined the relationships between records, wrote SQL queries across tables and tuned joins for faster retrieval.',
        tools: ['SQL', 'Schema design', 'Query optimisation'],
      },
      {
        label: 'Graphics', title: 'Arc City',
        text: 'The illuminated posters on this building start as 2D drawings. I map them to the façade in 3D and move the camera between exhibits while your flight is paused.',
        tools: ['JavaScript', 'Canvas 2D', 'Three.js'],
      },
      {
        label: 'Data analysis', title: 'Spending tracker',
        text: 'I wrote a Python app that imports expenses from CSV files, stores the records and automatically charts spending trends with Matplotlib.',
        tools: ['Python', 'CSV', 'Matplotlib'],
      },
    ],
  },
];

export const PROJECTS = 1;
export const WALL = { y: 10.8, z: -33.55, height: 8 };

export function nearbyExhibit({x, y, z}) {
  if (y < 0 || y > 16 || z < -33.8 || z > -22) return -1;
  return exhibits.findIndex(bay => Math.abs(bay.x - x) <= bay.width / 2 + 1);
}

// The lens stays in front of the podium and behind the reactor at z = -12.
// Place the mural in the uncovered part of the viewport, even in portrait.
export function frameExhibit(bay, width, height, bounds) {
  const visibleWidth = Math.max(1, bounds.width);
  const visibleHeight = Math.max(1, bounds.height);
  const metres = Math.max((bay.width + 1.5) / visibleWidth, (WALL.height + 2.3) / visibleHeight);
  const distance = 12.5;
  return {
    x: bay.x,
    y: WALL.y,
    offsetX: (width - visibleWidth) / 2 - bounds.left,
    offsetY: (height - visibleHeight) / 2 - bounds.top,
    z: WALL.z + distance,
    fov: 360 / Math.PI * Math.atan(height * metres / (2 * distance)),
  };
}
