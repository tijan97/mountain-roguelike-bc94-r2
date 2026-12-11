// The screenshot scenes behind ?shot=start|play|return|end. Each one plays the real
// rules forward from a fresh world with a scripted autopilot — a breadth-first walk
// to each objective, resolving encounters the way a careful player would — so every
// frame is what a short game really looks like, and the same seed always gives the
// same frame. No DOM here: the browser boot calls stageShot, the Node test calls
// playToWin to prove the win path across seeds.

import { regionOrigin } from './config.js';

const MAX_STEPS = 3000;

/** Resolve an open encounter the careful way: sneak with the cloak, feed a hungry
 * wolf when hurt, fight with a blade (a dagger makes it cheap), and otherwise
 * sneak — a gamble that costs less on average than fighting bare-handed. */
function resolveCarefully(world) {
  const state = world.state;
  const enc = state.encounter;
  if (!enc) return;
  if (enc.kind === 'wolf') {
    if (state.player.gear.has('cloak')) world.resolveEncounter(2);
    else if (state.player.rations > 0 && state.player.hp <= 8) world.resolveEncounter(3);
    else if (state.player.gear.has('dagger')) world.resolveEncounter(1);
    else world.resolveEncounter(2);
  } else if (enc.kind === 'trap') {
    world.resolveEncounter(2);
  } else if (enc.kind === 'beast') {
    if (state.player.gear.has('charm')) world.resolveEncounter(1);
    else if (state.player.hp > 5) world.resolveEncounter(1);
    else world.resolveEncounter(2);
  }
}

/** Eat when hurt and carrying rations: a fed adventurer survives the way home. */
function healIfNeeded(world) {
  const state = world.state;
  if (state.outcome === 'playing' && !state.encounter
    && state.player.hp <= 6 && state.player.rations > 0) {
    world.useRations();
  }
}

/**
 * Walk the player to (tx,ty) along the shortest walkable path, resolving encounters
 * as they open. Returns true on arrival, false when no path exists or the run ends.
 * If the way is blocked — a wolf has settled on the one-tile approach to a gate,
 * say — walk up beside the nearest wolf instead: the encounter opens, the wolf is
 * dealt with, and the way clears.
 */
function walkTo(world, tx, ty, budget) {
  const state = world.state;
  let steps = 0;
  const seen = new Map();
  const limit = budget ?? MAX_STEPS;
  while ((state.player.x !== tx || state.player.y !== ty) && steps < limit) {
    if (state.outcome !== 'playing') return false;
    if (state.encounter) {
      resolveCarefully(world);
      continue;
    }
    healIfNeeded(world);
    // A revisit within a few steps means the walk is cycling (a wolf shadowing
    // a gate, a path that keeps flip-flopping): stop walking at the wolf and
    // deal with it instead of circling forever.
    const here = `${state.player.x},${state.player.y}`;
    if (seen.has(here) && steps - (seen.get(here) ?? 0) <= 6) {
      if (forceEncounter(world)) {
        seen.clear();
        steps += 1;
        continue;
      }
      return false;
    }
    seen.set(here, steps);
    const path = world.findPath(state.player.x, state.player.y, tx, ty, { traps: true, wolves: true });
    if (!path || path.length === 0) {
      if (forceEncounter(world)) {
        seen.clear();
        steps += 1;
        continue;
      }
      return state.player.x === tx && state.player.y === ty;
    }
    const [nx, ny] = path[0];
    world.step(nx - state.player.x, ny - state.player.y);
    steps += 1;
  }
  return state.player.x === tx && state.player.y === ty;
}

/** Step beside the nearest wolf so its encounter opens, and resolve it. */
function forceEncounter(world) {
  const state = world.state;
  const wolf = nearestWolfTile(world);
  if (!wolf) return false;
  for (const [sx, sy] of [[wolf.x + 1, wolf.y], [wolf.x - 1, wolf.y], [wolf.x, wolf.y + 1], [wolf.x, wolf.y - 1]]) {
    if (!world.walkable(sx, sy)) continue;
    const path = world.findPath(state.player.x, state.player.y, sx, sy, { traps: true, wolves: true });
    if (path && path.length > 0) {
      world.step(path[0][0] - state.player.x, path[0][1] - state.player.y);
      if (state.encounter) resolveCarefully(world);
      return true;
    }
  }
  return false;
}

/** Walk toward (tx,ty) for at most `count` turns, then stop where we are. */
function walkSome(world, tx, ty, count) {
  const state = world.state;
  let steps = 0;
  while (steps < count && state.outcome === 'playing') {
    if (state.encounter) {
      resolveCarefully(world);
      continue;
    }
    const path = world.findPath(state.player.x, state.player.y, tx, ty, { traps: true, wolves: true });
    if (!path || path.length === 0) return;
    const [nx, ny] = path[0];
    world.step(nx - state.player.x, ny - state.player.y);
    steps += 1;
  }
}

function itemPos(world, kind) {
  const item = world.state.items.find((i) => i.kind === kind);
  return item ? { x: item.x, y: item.y } : null;
}

function nearestWolfTile(world) {
  const state = world.state;
  let best = null;
  let bestDist = Infinity;
  for (const wolf of state.wolves) {
    const d = Math.abs(wolf.x - state.player.x) + Math.abs(wolf.y - state.player.y);
    if (d < bestDist) {
      bestDist = d;
      best = wolf;
    }
  }
  return best;
}

/** Play the whole run: clue, gear, quest, home. Returns how it ended. */
export function playToWin(world) {
  const state = world.state;
  // The rope first: the Wind Gap chasm is the one hard gate on the pass.
  const rope = itemPos(world, 'rope');
  if (rope) walkTo(world, rope.x, rope.y);
  // Then the lantern: Frostmere is pitch dark without it, and the way home
  // crosses it — a careful climber lights the pass before going in.
  const lantern = itemPos(world, 'lantern');
  if (lantern) walkTo(world, lantern.x, lantern.y);
  const clue = itemPos(world, 'clue');
  if (clue) walkTo(world, clue.x, clue.y);
  const gearKind = state.quest.type === 'curse' ? 'flask' : state.quest.type === 'beast' ? 'charm' : null;
  if (gearKind) {
    const gear = itemPos(world, gearKind);
    if (gear) walkTo(world, gear.x, gear.y);
  }
  // The quest itself.
  if (state.quest.type === 'relic' && state.bellPos) {
    walkTo(world, state.bellPos.x, state.bellPos.y);
  } else if (state.quest.type === 'curse' && state.shrinePos) {
    walkTo(world, state.shrinePos.x, state.shrinePos.y);
  } else if (state.quest.type === 'beast' && state.beast) {
    // Step beside the lair; the encounter opens and the autopilot drives it out.
    const lair = state.beast;
    const spots = [[lair.x + 1, lair.y], [lair.x - 1, lair.y], [lair.x, lair.y + 1], [lair.x, lair.y - 1]];
    for (const [sx, sy] of spots) {
      if (state.outcome !== 'playing') break;
      if (state.beast.driven) break;
      if (world.walkable(sx, sy)) {
        walkTo(world, sx, sy);
        if (state.encounter) resolveCarefully(world);
      }
    }
  }
  // Home to the Trailhead.
  if (state.outcome === 'playing' && state.quest.done) {
    const home = regionOrigin(0);
    walkTo(world, home.x + 10, home.y + 5);
  }
  return { outcome: state.outcome, turns: state.turns, hp: state.player.hp, questDone: state.quest.done };
}

/**
 * Set `world` to the named scene (start, play, return or end; any other name is
 * start) and return the screen to draw over it.
 */
export function stageShot(name, world) {
  const state = world.state;
  world.reset();
  if (name !== 'play' && name !== 'return' && name !== 'end') {
    return { screen: 'title' };
  }
  if (name === 'play') {
    // To the clue, then up beside the nearest wolf until it bars the trail.
    const clue = itemPos(world, 'clue');
    if (clue) walkTo(world, clue.x, clue.y);
    let guard = 0;
    while (!state.encounter && state.outcome === 'playing' && guard < 400) {
      const wolf = nearestWolfTile(world);
      if (!wolf) break;
      const spots = [[wolf.x + 1, wolf.y], [wolf.x - 1, wolf.y], [wolf.x, wolf.y + 1], [wolf.x, wolf.y - 1]];
      let moved = false;
      for (const [sx, sy] of spots) {
        if (state.encounter) break;
        if (world.walkable(sx, sy)) {
          const path = world.findPath(state.player.x, state.player.y, sx, sy, { traps: true, wolves: true });
          if (path && path.length > 0) {
            world.step(path[0][0] - state.player.x, path[0][1] - state.player.y);
            moved = true;
            break;
          }
        }
      }
      if (!moved) break;
      guard += 1;
    }
    return { screen: 'play' };
  }
  if (name === 'return') {
    playToWin(world);
    // Walk part of the way home is already done by playToWin; if it won outright,
    // re-stage: finish the quest, then take only a few steps back under the storm.
    if (state.outcome !== 'playing') {
      world.reset();
      const rope = itemPos(world, 'rope');
      if (rope) walkTo(world, rope.x, rope.y);
      const lantern = itemPos(world, 'lantern');
      if (lantern) walkTo(world, lantern.x, lantern.y);
      const clue = itemPos(world, 'clue');
      if (clue) walkTo(world, clue.x, clue.y);
      const gearKind = state.quest.type === 'curse' ? 'flask' : state.quest.type === 'beast' ? 'charm' : null;
      if (gearKind) {
        const gear = itemPos(world, gearKind);
        if (gear) walkTo(world, gear.x, gear.y);
      }
      if (state.quest.type === 'relic' && state.bellPos) walkTo(world, state.bellPos.x, state.bellPos.y);
      else if (state.quest.type === 'curse' && state.shrinePos) walkTo(world, state.shrinePos.x, state.shrinePos.y);
      else if (state.quest.type === 'beast' && state.beast) {
        const lair = state.beast;
        for (const [sx, sy] of [[lair.x + 1, lair.y], [lair.x - 1, lair.y], [lair.x, lair.y + 1], [lair.x, lair.y - 1]]) {
          if (state.beast.driven) break;
          if (world.walkable(sx, sy)) {
            walkTo(world, sx, sy);
            if (state.encounter) resolveCarefully(world);
          }
        }
      }
      if (state.outcome === 'playing' && state.quest.done) {
        const home = regionOrigin(0);
        walkSome(world, home.x + 10, home.y + 5, 9);
      }
    }
    return { screen: 'play' };
  }
  // end: the whole winning run, then the outcome panel.
  playToWin(world);
  return { screen: 'over' };
}
