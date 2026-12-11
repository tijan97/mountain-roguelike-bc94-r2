// When the Mountain Calls — the game's rules and state, with no drawing and no
// browser in it: a seeded pass of nine regions, one @ adventurer, one quest per seed,
// gear that gates danger, encounters with real choices, and a pass that changes
// behind you once the quest is done. step() takes one keyboard turn; an encounter
// pauses the game until the player picks a choice.

import { MAP, REGION, PLAYER, WOLF_COUNT, TRAP_COUNT, QUESTS, regionAt, regionOrigin } from './config.js';
import { createRandom, pick, int } from './random.js';

// Tiles. '#' rock and 'T' trees block; '~' water blocks; '=' is the Wind Gap chasm,
// crossed only with the rope; '^' is a rockfall trap; 'S' the Old Shrine; '*' snow,
// laid by the storm on the way back; '.' and ',' are open ground.
const ROCK = '#';
const FLOOR = '.';
const PATH = ',';
const WATER = '~';
const TREE = 'T';
const CHASM = '=';
const TRAP = '^';
const SHRINE = 'S';
const SNOW = '*';

export const EVENT_QUEST = 1;
export const EVENT_DEAD = 2;
export const EVENT_WIN = 4;
export const EVENT_ENCOUNTER = 8;

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function key(x, y) {
  return `${x},${y}`;
}

export function createWorld(seed) {
  // Re-seeded on every generate() so reset() reproduces the identical pass for
  // the same seed: a run restarts the same mountain, and a staged screenshot
  // replays the same world it was built from.
  let random = createRandom(seed);
  const state = {
    seed,
    tiles: [],
    player: { x: 0, y: 0, hp: PLAYER.maxHp, gear: new Set(), rations: PLAYER.startRations },
    quest: { type: 'relic', targetRegion: 8, done: false },
    clueFound: false,
    clueRegion: -1,
    items: [],
    wolves: [],
    beast: null,
    traps: [],
    shrinePos: null,
    bellPos: null,
    log: [],
    turns: 0,
    changed: false,
    outcome: 'playing',
    cause: '',
    encounter: null,
    regionsVisited: new Set([0]),
  };

  function log(message) {
    state.log.push(message);
    if (state.log.length > 40) state.log.shift();
  }

  function inBounds(x, y) {
    return x >= 0 && x < MAP.width && y >= 0 && y < MAP.height;
  }

  function tileAt(x, y) {
    return inBounds(x, y) ? state.tiles[y][x] : ROCK;
  }

  function isFloorTile(ch) {
    return ch === FLOOR || ch === PATH || ch === SNOW || ch === SHRINE || ch === TRAP;
  }

  /** Walkable for the player right now (wolves and the beast block their own tiles). */
  function walkable(x, y) {
    const ch = tileAt(x, y);
    if (isFloorTile(ch)) return true;
    if (ch === CHASM) return state.player.gear.has('rope');
    return false;
  }

  function wolfAt(x, y) {
    return state.wolves.find((w) => w.x === x && w.y === y) ?? null;
  }

  function randomFloorIn(region) {
    const o = regionOrigin(region);
    for (let tries = 0; tries < 200; tries += 1) {
      const x = o.x + int(random, 1, REGION.width - 2);
      const y = o.y + int(random, 1, REGION.height - 2);
      const ch = tileAt(x, y);
      if (ch !== FLOOR && ch !== PATH) continue;
      // Never on a gate's approach: a creature standing in the one-tile doorway
      // would seal the pass, and nothing could ever get through.
      if (state.noWolf && state.noWolf.has(key(x, y))) continue;
      if (state.items.some((i) => i.x === x && i.y === y)) continue;
      if (state.traps.some((t) => t.x === x && t.y === y)) continue;
      return { x, y };
    }
    return null;
  }

  function carveRegion(index) {
    const o = regionOrigin(index);
    for (let y = o.y; y < o.y + REGION.height; y += 1) {
      for (let x = o.x; x < o.x + REGION.width; x += 1) {
        state.tiles[y][x] = random() < 0.12 ? PATH : FLOOR;
      }
    }
  }

  /** Rock pillars for cover — never on a gate or beside one, or a doorway seals.
   * Never on a region's centre plaza either: the Trailhead's centre is where
   * the adventurer starts and where a finished quest comes home, and the Old
   * Shrine stands on its region's centre — a pillar there would make the game
   * unwinnable. */
  function placePillars(index) {
    const o = regionOrigin(index);
    const centre = { x: o.x + 10, y: o.y + 5 };
    const pillars = int(random, 3, 5);
    for (let i = 0; i < pillars; i += 1) {
      const x = o.x + int(random, 2, REGION.width - 3);
      const y = o.y + int(random, 2, REGION.height - 3);
      if (state.noWolf.has(key(x, y))) continue;
      if (x === centre.x && y === centre.y) continue;
      state.tiles[y][x] = ROCK;
      if (random() < 0.5 && !state.noWolf.has(key(x + 1, y)) && !(x + 1 === centre.x && y === centre.y)) state.tiles[y][x + 1] = ROCK;
    }
  }

  function carveGateHorizontal(left, right) {
    // Two regions side by side: carve a doorway through the 2-wide rock separator.
    const a = regionOrigin(left);
    const y = a.y + int(random, 2, REGION.height - 3);
    const x0 = a.x + REGION.width;
    state.tiles[y][x0] = FLOOR;
    state.tiles[y][x0 + 1] = FLOOR;
    return [{ x: x0, y }, { x: x0 + 1, y }];
  }

  function carveGateVertical(top, bottom) {
    const a = regionOrigin(top);
    const x = a.x + int(random, 2, REGION.width - 3);
    const y0 = a.y + REGION.height;
    state.tiles[y0][x] = FLOOR;
    state.tiles[y0 + 1][x] = FLOOR;
    return [{ x, y: y0 }, { x, y: y0 + 1 }];
  }

  function generate() {
    random = createRandom(seed);
    // A fresh pass every time: nothing from a previous run survives, or the
    // second generation would play a different, doubled-up mountain.
    state.tiles = [];
    state.items = [];
    state.wolves = [];
    state.traps = [];
    state.beast = null;
    state.bellPos = null;
    state.shrinePos = null;
    state.clueFound = false;
    state.changed = false;
    state.log = [];
    for (let y = 0; y < MAP.height; y += 1) state.tiles.push(new Array(MAP.width).fill(ROCK));
    for (let index = 0; index < 9; index += 1) carveRegion(index);

    // The pass's gates: every region joins its right and lower neighbour.
    const gates = [];
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const index = row * 3 + col;
        if (col < 2) gates.push(carveGateHorizontal(index, index + 1));
        if (row < 2) gates.push(carveGateVertical(index, index + 3));
      }
    }
    state.gates = gates;
    // No creature may stand on a gate tile or beside one: each doorway is one
    // tile wide, and a wolf in its mouth would seal the pass for good. The same
    // tiles are kept clear of pillars and trees, for the same reason.
    state.noWolf = new Set();
    for (const gate of gates) {
      for (const tile of gate) {
        state.noWolf.add(key(tile.x, tile.y));
        for (const [dx, dy] of DIRS) state.noWolf.add(key(tile.x + dx, tile.y + dy));
      }
    }
    for (let index = 0; index < 9; index += 1) placePillars(index);

    // Foxglove Ford (region 2): a pond with a ford across it.
    const ford = regionOrigin(2);
    for (let y = ford.y + 2; y < ford.y + 8; y += 1) {
      for (let x = ford.x + 6; x < ford.x + 14; x += 1) {
        if (y === ford.y + 4 || y === ford.y + 5) state.tiles[y][x] = PATH;
        else state.tiles[y][x] = WATER;
      }
    }
    // Pine Hollow (region 1): pines, kept off the gate approaches.
    const pines = regionOrigin(1);
    for (let i = 0; i < 8; i += 1) {
      const x = pines.x + int(random, 1, 18);
      const y = pines.y + int(random, 1, 8);
      if (!state.noWolf.has(key(x, y))) state.tiles[y][x] = TREE;
    }
    // Wind Gap (region 4): a chasm band down its middle, crossed only with the rope.
    const gap = regionOrigin(4);
    for (let y = gap.y; y < gap.y + REGION.height; y += 1) {
      state.tiles[y][gap.x + 9] = CHASM;
      state.tiles[y][gap.x + 10] = CHASM;
    }
    // Frostmere (region 5) stays dark without a lantern; Ember Shelf (6) is scorched ground.
    const ember = regionOrigin(6);
    for (let i = 0; i < 10; i += 1) {
      state.tiles[ember.y + int(random, 0, 9)][ember.x + int(random, 0, 19)] = PATH;
    }

    // The quest: one per seed, never in the Trailhead.
    const questType = pick(random, ['relic', 'curse', 'beast']);
    const far = [4, 5, 6, 7, 8];
    const targetRegion = pick(random, far);
    state.quest = { type: questType, targetRegion, done: false };

    // The Old Shrine always stands in region 7; the bell and the beast live in the target.
    const shrine = regionOrigin(7);
    state.shrinePos = { x: shrine.x + 10, y: shrine.y + 5 };
    state.tiles[state.shrinePos.y][state.shrinePos.x] = SHRINE;
    if (questType === 'relic') {
      const spot = randomFloorIn(targetRegion);
      state.bellPos = spot;
      state.items.push({ kind: 'bell', glyph: '!', name: 'Sunken Bell', x: spot.x, y: spot.y });
    }
    if (questType === 'beast') {
      const spot = randomFloorIn(targetRegion);
      state.beast = { x: spot.x, y: spot.y, driven: false };
    }

    // The true clue: a carved stone naming the quest's region, never in the target or Trailhead.
    const clueChoices = [1, 2, 3, 4, 5, 6, 7, 8].filter((r) => r !== targetRegion);
    state.clueRegion = pick(random, clueChoices);
    const clueSpot = randomFloorIn(state.clueRegion);
    state.items.push({ kind: 'clue', glyph: '?', name: 'Carved Stone', x: clueSpot.x, y: clueSpot.y });

    // Gear: the rope where the road to the Gap begins, the rest scattered.
    const ropeSpot = randomFloorIn(pick(random, [1, 3]));
    state.items.push({ kind: 'rope', glyph: '&', name: 'Rope', x: ropeSpot.x, y: ropeSpot.y });
    const lanternSpot = randomFloorIn(pick(random, [2, 5]));
    state.items.push({ kind: 'lantern', glyph: 'o', name: 'Lantern', x: lanternSpot.x, y: lanternSpot.y });
    if (questType === 'curse') {
      const s = randomFloorIn(pick(random, [1, 2, 3, 6]));
      state.items.push({ kind: 'flask', glyph: '%', name: 'Moonwater Flask', x: s.x, y: s.y });
    }
    if (questType === 'beast') {
      const s = randomFloorIn(pick(random, [1, 2, 3, 6]));
      state.items.push({ kind: 'charm', glyph: '*', name: 'Wolfbone Charm', x: s.x, y: s.y });
    }
    for (const kind of ['dagger', 'cloak', 'boots']) {
      const glyph = kind === 'dagger' ? '/' : kind === 'cloak' ? 'C' : 'b';
      const name = kind === 'dagger' ? 'Iron Dagger' : kind === 'cloak' ? 'Cloak of Quiet' : 'Climbing Boots';
      const s = randomFloorIn(pick(random, [1, 2, 3, 4, 5, 6, 7, 8]));
      if (s) state.items.push({ kind, glyph, name, x: s.x, y: s.y });
    }
    for (let i = 0; i < 2; i += 1) {
      const s = randomFloorIn(pick(random, [1, 2, 3, 4, 5, 6, 7, 8]));
      if (s) state.items.push({ kind: 'rations', glyph: '=', name: 'Rations', x: s.x, y: s.y });
    }

    // Wolves prowl the pass, never the Trailhead.
    for (let i = 0; i < WOLF_COUNT; i += 1) {
      const region = pick(random, [1, 2, 3, 4, 5, 6, 7, 8]);
      const s = randomFloorIn(region);
      if (s) state.wolves.push({ x: s.x, y: s.y, bold: false });
    }
    // Rockfall traps, never the Trailhead.
    for (let i = 0; i < TRAP_COUNT; i += 1) {
      const region = pick(random, [1, 2, 3, 4, 5, 6, 7, 8]);
      const s = randomFloorIn(region);
      if (s) {
        state.traps.push({ x: s.x, y: s.y });
        state.tiles[s.y][s.x] = TRAP;
      }
    }

    // The adventurer starts at the Trailhead.
    const start = regionOrigin(0);
    state.player.x = start.x + 10;
    state.player.y = start.y + 5;
    state.player.hp = PLAYER.maxHp;
    state.player.gear = new Set();
    state.player.rations = PLAYER.startRations;
    log(`Seed ${seed}. Quest: ${QUESTS[questType].name}. Find the carved stone — it tells the truth.`);
  }

  /** Shortest walkable path from (sx,sy) to (tx,ty), as steps, or null. */
  function findPath(sx, sy, tx, ty, avoid) {
    if (sx === tx && sy === ty) return [];
    const seen = new Set([key(sx, sy)]);
    const prev = new Map();
    const queue = [[sx, sy]];
    while (queue.length > 0) {
      const [cx, cy] = queue.shift();
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!walkable(nx, ny) || seen.has(key(nx, ny))) continue;
        if (avoid?.traps && tileAt(nx, ny) === TRAP) continue;
        if (avoid?.wolves && wolfAt(nx, ny)) continue;
        if (state.beast && !state.beast.driven && state.beast.x === nx && state.beast.y === ny) continue;
        seen.add(key(nx, ny));
        prev.set(key(nx, ny), [cx, cy]);
        if (nx === tx && ny === ty) {
          const path = [];
          let cur = [nx, ny];
          while (!(cur[0] === sx && cur[1] === sy)) {
            path.unshift(cur);
            cur = prev.get(key(cur[0], cur[1]));
          }
          return path;
        }
        queue.push([nx, ny]);
      }
    }
    return null;
  }

  function adjacentWolf() {
    for (const [dx, dy] of DIRS) {
      const w = wolfAt(state.player.x + dx, state.player.y + dy);
      if (w) return w;
    }
    return null;
  }

  function hurt(amount, cause) {
    state.player.hp -= amount;
    if (state.player.hp <= 0) {
      state.player.hp = 0;
      state.outcome = 'dead';
      state.cause = cause;
      log(`You fall. ${cause}. The mountain keeps you.`);
      return EVENT_DEAD;
    }
    return 0;
  }

  function checkWin() {
    if (state.quest.done && regionAt(state.player.x, state.player.y) === 0) {
      state.outcome = 'won';
      log('You reach the Trailhead alive. The mountain lets you go.');
      return EVENT_WIN;
    }
    return 0;
  }

  function completeQuest(how) {
    state.quest.done = true;
    log(how);
    changePass();
    return EVENT_QUEST;
  }

  /** The return journey: a storm lays snow, a gate collapses, bold wolves come out. */
  function changePass() {
    state.changed = true;
    let snow = 0;
    for (let y = 1; y < MAP.height - 1; y += 1) {
      for (let x = 1; x < MAP.width - 1; x += 1) {
        if ((state.tiles[y][x] === FLOOR || state.tiles[y][x] === PATH) && random() < 0.12) {
          state.tiles[y][x] = SNOW;
          snow += 1;
        }
      }
    }
    // One gate collapses: the pass is still connected (a 3x3 grid loses one edge safely).
    const gate = pick(random, state.gates);
    for (const tile of gate) state.tiles[tile.y][tile.x] = ROCK;
    for (let i = 0; i < 2; i += 1) {
      const region = pick(random, [1, 2, 3, 4, 5, 6, 7, 8]);
      const s = randomFloorIn(region);
      if (s) state.wolves.push({ x: s.x, y: s.y, bold: true });
    }
    log(`THE PASS HAS CHANGED — a storm rolls in. Snow covers the trail (${snow} drifts), a gate has collapsed, and bold wolves are out. Get back to the Trailhead.`);
  }

  function pickUp() {
    const index = state.items.findIndex((i) => i.x === state.player.x && i.y === state.player.y);
    if (index === -1) return;
    const item = state.items[index];
    state.items.splice(index, 1);
    if (item.kind === 'clue') {
      state.clueFound = true;
      log(`The carved stone reads: "${clueText()}".`);
    } else if (item.kind === 'bell') {
      completeQuest('You lift the Sunken Bell. It is heavier than a winter. Quest done — now get home.');
    } else if (item.kind === 'rations') {
      state.player.rations += 1;
      log('You pocket the rations. (U to eat: +4 HP.)');
    } else {
      state.player.gear.add(item.kind);
      log(`You take the ${item.name}.`);
    }
  }

  function clueText() {
    const q = QUESTS[state.quest.type];
    const regionName = ['Trailhead', 'Pine Hollow', 'Foxglove Ford', 'Stone Stair', 'Wind Gap', 'Frostmere', 'Ember Shelf', 'Old Shrine', 'The Summit'][state.quest.targetRegion];
    if (state.quest.type === 'relic') return `The bell sleeps in ${regionName}.`;
    if (state.quest.type === 'curse') return `The curse breaks at the Old Shrine — bring moonwater.`;
    return `The beast lairs in ${regionName}. Bring the Wolfbone Charm.`;
  }

  /** Wolves wander the pass; they do not hunt. A wolf that chased at the
   * player's own speed could never be caught, yet could herd the player away
   * from a one-tile gate forever without ever standing beside them — the pass
   * would seal itself. Wandering wolves are met, not fled from: the player
   * steps beside one, the encounter opens, and the choice is theirs. Bold
   * wolves, out after the storm, wander twice as fast. */
  function moveWolves() {
    for (const wolf of state.wolves) {
      const steps = wolf.bold ? 2 : 1;
      for (let s = 0; s < steps; s += 1) {
        if (random() < 0.4) continue;
        const [dx, dy] = pick(random, DIRS);
        const nx = wolf.x + dx;
        const ny = wolf.y + dy;
        if (!isFloorTile(tileAt(nx, ny)) || wolfAt(nx, ny)) continue;
        if (state.noWolf.has(key(nx, ny))) continue;
        if (nx === state.player.x && ny === state.player.y) continue;
        if (state.beast && !state.beast.driven && state.beast.x === nx && state.beast.y === ny) continue;
        wolf.x = nx;
        wolf.y = ny;
      }
    }
  }

  function openWolfEncounter(wolf) {
    const hasRations = state.player.rations > 0;
    state.encounter = {
      kind: 'wolf',
      wolf,
      title: 'A wolf bars the trail',
      lines: [
        'Grey, hungry, and between you and the way on.',
        state.player.gear.has('dagger') ? 'Your dagger is ready. A fight costs 1 HP.' : 'No blade in hand. A fight costs 2 HP.',
        state.player.gear.has('cloak') ? 'Your cloak hides you — sneaking always works.' : 'Sneak: a gamble. It works half the time.',
        hasRations ? 'Or throw it a ration and walk on.' : 'You carry no rations to throw.',
      ],
      choices: [
        { key: '1', label: 'Fight it', detail: state.player.gear.has('dagger') ? '-1 HP, wolf dies' : '-2 HP, wolf dies' },
        { key: '2', label: 'Sneak past', detail: state.player.gear.has('cloak') ? 'always works' : '50%: safe, or -2 HP' },
        { key: '3', label: 'Throw a ration', detail: hasRations ? '-1 ration, wolf leaves' : 'no rations carried', disabled: !hasRations },
      ],
    };
    return EVENT_ENCOUNTER;
  }

  function openTrapEncounter(trap) {
    state.encounter = {
      kind: 'trap',
      trap,
      title: 'Rockfall! The slope gives way',
      lines: [
        'Stones rain down where you stand. Choose fast.',
        state.player.gear.has('boots') ? 'Your climbing boots hold — leaping is safe.' : 'No boots. Leaping clear costs 2 HP.',
        'Climb around: safe, but costs 2 turns.',
        'Wait it out: 1 turn, and half the time a stone still finds you.',
      ],
      choices: [
        { key: '1', label: 'Leap clear', detail: state.player.gear.has('boots') ? 'safe with boots' : '-2 HP' },
        { key: '2', label: 'Climb around', detail: 'safe, -2 turns' },
        { key: '3', label: 'Wait it out', detail: '1 turn, 50%: -1 HP' },
      ],
    };
    return EVENT_ENCOUNTER;
  }

  function openBeastEncounter() {
    const hasCharm = state.player.gear.has('charm');
    state.encounter = {
      kind: 'beast',
      title: 'The Ridge Beast rises from its lair',
      lines: [
        'Big as a cart, old as the pass, and it does not want you here.',
        hasCharm ? 'The Wolfbone Charm hums — the beast will go quietly.' : 'No charm. Driving it out bare-handed costs 4 HP.',
        'Or back away and come back ready.',
      ],
      choices: [
        { key: '1', label: 'Drive it out', detail: hasCharm ? 'the charm calms it: quest done' : '-4 HP, quest done' },
        { key: '2', label: 'Back away', detail: 'the beast stays — return later' },
      ],
    };
    return EVENT_ENCOUNTER;
  }

  function afterMove() {
    const region = regionAt(state.player.x, state.player.y);
    if (region >= 0) state.regionsVisited.add(region);
    pickUp();
    if (state.outcome !== 'playing') return state.outcome === 'won' ? EVENT_WIN : EVENT_DEAD;
    // The shrine, for the curse quest.
    if (state.quest.type === 'curse' && !state.quest.done && state.shrinePos
      && state.player.x === state.shrinePos.x && state.player.y === state.shrinePos.y) {
      if (state.player.gear.has('flask')) {
        return completeQuest('You pour the moonwater over the shrine. The curse breaks like ice. Quest done — now get home.');
      }
      log('The shrine is sealed by cold. It wants moonwater — the flask.');
    }
    // The beast, for the beast quest.
    if (state.quest.type === 'beast' && !state.quest.done && state.beast && !state.beast.driven) {
      const d = Math.abs(state.beast.x - state.player.x) + Math.abs(state.beast.y - state.player.y);
      if (d === 1) return openBeastEncounter();
    }
    // A trap underfoot.
    const trap = state.traps.find((t) => t.x === state.player.x && t.y === state.player.y);
    if (trap) return openTrapEncounter(trap);
    // A wolf beside you.
    const wolf = adjacentWolf();
    if (wolf) return openWolfEncounter(wolf);
    return checkWin();
  }

  /** One keyboard turn. dx/dy move, or (0,0) waits. Returns event flags. */
  function step(dx, dy) {
    if (state.outcome !== 'playing' || state.encounter) return 0;
    let events = 0;
    if (dx !== 0 || dy !== 0) {
      const nx = state.player.x + dx;
      const ny = state.player.y + dy;
      if (walkable(nx, ny) && !wolfAt(nx, ny)
        && !(state.beast && !state.beast.driven && state.beast.x === nx && state.beast.y === ny)) {
        state.player.x = nx;
        state.player.y = ny;
      } else if (tileAt(nx, ny) === CHASM && !state.player.gear.has('rope')) {
        log('The chasm yawns below. You need a rope to cross the Wind Gap.');
      }
    }
    state.turns += 1;
    events |= afterMove();
    if (state.outcome !== 'playing' || state.encounter) return events;
    moveWolves();
    const wolf = adjacentWolf();
    if (wolf) events |= openWolfEncounter(wolf);
    if (state.outcome !== 'playing') events |= state.outcome === 'won' ? EVENT_WIN : EVENT_DEAD;
    return events;
  }

  /** Eat a ration: +4 HP, one turn. */
  function useRations() {
    if (state.outcome !== 'playing' || state.encounter) return 0;
    if (state.player.rations <= 0) {
      log('No rations left.');
      return 0;
    }
    if (state.player.hp >= PLAYER.maxHp) {
      log('Already at full health.');
      return 0;
    }
    state.player.rations -= 1;
    state.player.hp = Math.min(PLAYER.maxHp, state.player.hp + 4);
    state.turns += 1;
    log(`You eat. HP ${state.player.hp}/${PLAYER.maxHp}.`);
    moveWolves();
    const wolf = adjacentWolf();
    if (wolf) return openWolfEncounter(wolf);
    return 0;
  }

  /** Resolve the open encounter with choice number n (1-based). */
  function resolveEncounter(n) {
    const enc = state.encounter;
    if (!enc) return 0;
    const choice = enc.choices[n - 1];
    if (!choice || choice.disabled) return 0;
    state.encounter = null;
    let events = 0;
    if (enc.kind === 'wolf') {
      const wolf = enc.wolf;
      state.wolves = state.wolves.filter((w) => w !== wolf);
      if (n === 1) {
        const cost = state.player.gear.has('dagger') ? 1 : 2;
        log(`You fight the wolf. It dies; you take ${cost} HP.`);
        events |= hurt(cost, 'torn by a wolf on the trail');
      } else if (n === 2) {
        if (state.player.gear.has('cloak') || random() < 0.5) {
          log('You slip past the wolf like weather. It never sees you.');
        } else {
          log('The wolf spots you — it snaps at your leg as you run. -2 HP.');
          events |= hurt(2, 'torn by a wolf on the trail');
        }
      } else {
        state.player.rations -= 1;
        log('You toss a ration aside. The wolf takes it and trots off, fed.');
      }
    } else if (enc.kind === 'trap') {
      const trap = enc.trap;
      state.traps = state.traps.filter((t) => t !== trap);
      state.tiles[trap.y][trap.x] = FLOOR;
      if (n === 1) {
        if (state.player.gear.has('boots')) log('You leap clear on sure boots. The stones miss you.');
        else {
          log('You leap — a stone catches your shoulder. -2 HP.');
          events |= hurt(2, 'crushed in a rockfall');
        }
      } else if (n === 2) {
        state.turns += 2;
        log('You climb around the fall. Slow, safe. The pass waits.');
        moveWolves();
        moveWolves();
      } else {
        state.turns += 1;
        if (random() < 0.5) {
          log('You wait — a stray stone clips you. -1 HP.');
          events |= hurt(1, 'crushed in a rockfall');
        } else {
          log('You wait out the dust. The slope settles.');
        }
        moveWolves();
      }
    } else if (enc.kind === 'beast') {
      if (n === 1) {
        if (state.player.gear.has('charm')) {
          state.beast.driven = true;
          events |= completeQuest('The charm hums. The beast looks at you, sighs like an old dog, and walks down the far side of the mountain. Quest done — now get home.');
        } else {
          state.beast.driven = true;
          log('You drive the beast out with bare hands and a shout. It costs you 4 HP — but the pass is yours.');
          events |= hurt(4, 'mauled by the Ridge Beast');
          if (state.outcome === 'playing') events |= completeQuest('The beast is gone. Quest done — now get home.');
        }
      } else {
        log('You back away from the lair. The beast watches you go.');
      }
    }
    if (state.outcome === 'playing') events |= checkWin();
    return events;
  }

  function reset() {
    generate();
    state.outcome = 'playing';
    state.cause = '';
    state.encounter = null;
    state.turns = 0;
    state.regionsVisited = new Set([0]);
  }

  generate();
  return {
    state, reset, step, useRations, resolveEncounter, findPath, walkable,
    tileAt, regionAt, clueText,
    questName: () => QUESTS[state.quest.type].name,
    regionName: (i) => ['Trailhead', 'Pine Hollow', 'Foxglove Ford', 'Stone Stair', 'Wind Gap', 'Frostmere', 'Ember Shelf', 'Old Shrine', 'The Summit'][i],
  };
}
