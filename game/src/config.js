// When the Mountain Calls — every tuning number, colour and name in one place.
// The map is a fixed 66x36 grid: nine regions in a 3x3 grid, each 20x10, with 2-tile
// rock separators between them and a 1-tile border. The renderer draws it at 16 px a
// tile, so the map is 1056x576 and the HUD panel sits to its right.

export const MAP = { width: 66, height: 36 };
export const REGION = { width: 20, height: 10, sep: 2 };
export const TILE = 16;

export const REGION_NAMES = [
  'Trailhead', 'Pine Hollow', 'Foxglove Ford',
  'Stone Stair', 'Wind Gap', 'Frostmere',
  'Ember Shelf', 'Old Shrine', 'The Summit',
];

/** Region index (0-8) for a map position, or -1 outside any region. */
export function regionAt(x, y) {
  const col = Math.floor((x - 1) / (REGION.width + REGION.sep));
  const row = Math.floor((y - 1) / (REGION.height + REGION.sep));
  if (col < 0 || col > 2 || row < 0 || row > 2) return -1;
  const ox = 1 + col * (REGION.width + REGION.sep);
  const oy = 1 + row * (REGION.height + REGION.sep);
  if (x < ox || x >= ox + REGION.width || y < oy || y >= oy + REGION.height) return -1;
  return row * 3 + col;
}

/** The top-left corner of a region (0-8) on the map. */
export function regionOrigin(index) {
  const col = index % 3;
  const row = Math.floor(index / 3);
  return { x: 1 + col * (REGION.width + REGION.sep), y: 1 + row * (REGION.height + REGION.sep) };
}

export const QUESTS = {
  relic: { name: 'Recover the Sunken Bell', verb: 'Take the bell', target: 'the bell' },
  curse: { name: 'Break the curse at the Old Shrine', verb: 'Use the flask at the shrine', target: 'the shrine' },
  beast: { name: 'Drive out the Ridge Beast', verb: 'Drive the beast from its lair', target: 'the beast' },
};

export const GEAR = {
  rope: { glyph: '&', name: 'Rope', note: 'crosses the Wind Gap chasm' },
  lantern: { glyph: 'o', name: 'Lantern', note: 'lights the Frostmere dark' },
  flask: { glyph: '%', name: 'Moonwater Flask', note: 'breaks the shrine curse' },
  charm: { glyph: '*', name: 'Wolfbone Charm', note: 'calms the Ridge Beast' },
  dagger: { glyph: '†', name: 'Iron Dagger', note: 'wolves cost 1 HP, not 2' },
  cloak: { glyph: '~', name: 'Cloak of Quiet', note: 'sneaking past wolves always works' },
  boots: { glyph: '=', name: 'Climbing Boots', note: 'rockfalls cannot hurt you' },
  rations: { glyph: '=', name: 'Rations', note: 'press U: heal 4 HP' },
};

export const PLAYER = { maxHp: 12, startRations: 1 };
export const WOLF_COUNT = 6;
export const TRAP_COUNT = 3;
export const STEP = 1 / 60;

export const PALETTE = {
  backdrop: '#0d1420',
  panel: '#131c2c',
  panelLine: '#2a3a52',
  text: '#e8eef7',
  muted: '#8b98ad',
  dim: '#5a6a82',
  gold: '#ffd75e',
  red: '#e5534b',
  green: '#8fce7a',
  blue: '#7fd4ff',
  violet: '#b79cff',
  floor: '#5d6f8f',
  path: '#6b7d9c',
  rock: '#202a3a',
  wall: '#0a0e16',
  water: '#2f6d8f',
  tree: '#3f7d4e',
  snow: '#dfe8f5',
  shrine: '#e8e8e8',
};

export const FONT = '"DejaVu Sans Mono", Menlo, Consolas, monospace';
