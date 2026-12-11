// Drawing only: the world's state and the current screen in, pixels out. The map is
// drawn as ASCII glyphs on a canvas in a fixed 1280x720 logical area, scaled to fit
// the window; the HUD panel on the right names the seed, the region, the quest, the
// clue and the gear, so a screenshot alone tells the whole run.

import { MAP, TILE, PALETTE, FONT, regionAt } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

const VIEW = { width: 1280, height: 720 };
const MAP_X = 8;
const MAP_Y = 8;
const HUD_X = 1072;
const HUD_W = 200;
const LOG_Y = 600;
const LOG_LINES = 3;

const TILE_COLORS = {
  '#': '#202a3a',
  '.': '#5d6f8f',
  ',': '#6b7d9c',
  '~': '#3b7ea6',
  T: '#4f9e5f',
  '=': '#33415c',
  '^': '#e5534b',
  S: '#e8e8e8',
  '*': '#dfe8f5',
};

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, bold) {
    const key = `${size}${bold ? 'b' : ''}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? 'bold ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.fillText(value, x, y);
  }

  function drawTile(ch, x, y, color) {
    context.fillStyle = color ?? TILE_COLORS[ch] ?? PALETTE.text;
    context.fillText(ch, MAP_X + x * TILE + TILE / 2, MAP_Y + y * TILE + TILE - 3);
  }

  function drawMap(state, world) {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, VIEW.width, VIEW.height);
    context.font = `${TILE}px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    const inFrostmere = regionAt(state.player.x, state.player.y) === 5 && !state.player.gear.has('lantern');
    for (let y = 0; y < MAP.height; y += 1) {
      for (let x = 0; x < MAP.width; x += 1) {
        const ch = state.tiles[y][x];
        if (inFrostmere) {
          const d = Math.abs(x - state.player.x) + Math.abs(y - state.player.y);
          if (d > 3) {
            context.fillStyle = '#101725';
            context.fillText('·', MAP_X + x * TILE + TILE / 2, MAP_Y + y * TILE + TILE - 3);
            continue;
          }
        }
        drawTile(ch, x, y);
      }
    }
    // Items on the ground.
    for (const item of state.items) {
      drawTile(item.glyph, item.x, item.y, item.kind === 'clue' ? PALETTE.blue : PALETTE.gold);
    }
    // The shrine.
    if (state.shrinePos) drawTile('S', state.shrinePos.x, state.shrinePos.y, PALETTE.shrine);
    // Wolves and the beast.
    for (const wolf of state.wolves) {
      drawTile(wolf.bold ? 'W' : 'w', wolf.x, wolf.y, wolf.bold ? '#ff8a80' : PALETTE.red);
    }
    if (state.beast && !state.beast.driven) drawTile('B', state.beast.x, state.beast.y, '#ff6b6b');
    // The adventurer.
    drawTile('@', state.player.x, state.player.y, PALETTE.gold);
  }

  function wrap(value, width) {
    const words = value.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      if ((line + ' ' + word).trim().length > width && line !== '') {
        lines.push(line);
        line = word;
      } else {
        line = (line + ' ' + word).trim();
      }
    }
    if (line !== '') lines.push(line);
    return lines;
  }

  function drawHud(state, world) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(HUD_X, 8, HUD_W, 584);
    context.strokeStyle = PALETTE.panelLine;
    context.strokeRect(HUD_X + 0.5, 8.5, HUD_W - 1, 583);
    let y = 34;
    text('WHEN THE', HUD_X + 12, y, 15, PALETTE.gold, 'left', true);
    y += 20;
    text('MOUNTAIN CALLS', HUD_X + 12, y, 15, PALETTE.gold, 'left', true);
    y += 30;
    text(`SEED ${state.seed}`, HUD_X + 12, y, 13, PALETTE.muted, 'left');
    y += 22;
    const region = regionAt(state.player.x, state.player.y);
    const regionLabel = region >= 0 ? `REGION ${region + 1}/9` : 'BETWEEN REGIONS';
    text(regionLabel, HUD_X + 12, y, 13, PALETTE.text, 'left', true);
    y += 18;
    if (region >= 0) {
      for (const line of wrap(world.regionName(region), 22)) {
        text(line, HUD_X + 12, y, 13, PALETTE.text, 'left');
        y += 18;
      }
    }
    y += 12;
    text('QUEST', HUD_X + 12, y, 12, PALETTE.muted, 'left', true);
    y += 18;
    for (const line of wrap(world.questName(), 22)) {
      text(line, HUD_X + 12, y, 13, PALETTE.gold, 'left');
      y += 18;
    }
    y += 6;
    text(state.quest.done ? 'DONE — HEAD HOME' : 'IN PROGRESS', HUD_X + 12, y, 12, state.quest.done ? PALETTE.green : PALETTE.red, 'left', true);
    y += 26;
    text('CLUE', HUD_X + 12, y, 12, PALETTE.muted, 'left', true);
    y += 18;
    const clue = state.clueFound ? world.clueText() : 'Not found yet — seek the carved stone.';
    for (const line of wrap(clue, 22)) {
      text(line, HUD_X + 12, y, 13, state.clueFound ? PALETTE.blue : PALETTE.muted, 'left');
      y += 18;
    }
    y += 12;
    text('GEAR', HUD_X + 12, y, 12, PALETTE.muted, 'left', true);
    y += 18;
    const gearNames = [...state.player.gear].map((g) => ({ rope: 'Rope', lantern: 'Lantern', flask: 'Moonwater Flask', charm: 'Wolfbone Charm', dagger: 'Iron Dagger', cloak: 'Cloak of Quiet', boots: 'Climbing Boots' })[g]);
    if (gearNames.length === 0) {
      text('— none yet', HUD_X + 12, y, 13, PALETTE.muted, 'left');
      y += 18;
    } else {
      for (const name of gearNames) {
        for (const line of wrap(name, 22)) {
          text(line, HUD_X + 12, y, 13, PALETTE.text, 'left');
          y += 18;
        }
      }
    }
    y += 8;
    text(`RATIONS ${state.player.rations} (U: +4 HP)`, HUD_X + 12, y, 12, PALETTE.muted, 'left');
    y += 26;
    text('HEALTH', HUD_X + 12, y, 12, PALETTE.muted, 'left', true);
    y += 18;
    const hpBar = '♥'.repeat(state.player.hp) + '·'.repeat(12 - state.player.hp);
    text(hpBar, HUD_X + 12, y, 13, state.player.hp <= 3 ? PALETTE.red : PALETTE.green, 'left');
    y += 24;
    text(`TURNS ${state.turns}`, HUD_X + 12, y, 12, PALETTE.muted, 'left');
    y += 20;
    text(`REGIONS ${state.regionsVisited.size}/9`, HUD_X + 12, y, 12, PALETTE.muted, 'left');
    if (state.changed) {
      y += 26;
      for (const line of wrap('THE PASS HAS CHANGED — storm behind you.', 22)) {
        text(line, HUD_X + 12, y, 13, PALETTE.red, 'left', true);
        y += 18;
      }
    }
  }

  function drawLog(state) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(8, LOG_Y, 1264, 76);
    context.strokeStyle = PALETTE.panelLine;
    context.strokeRect(8.5, LOG_Y + 0.5, 1263, 75);
    const lines = state.log.slice(-LOG_LINES);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], 20, LOG_Y + 24 + i * 22, 13, i === lines.length - 1 ? PALETTE.text : PALETTE.muted, 'left');
    }
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const height = 120 + lines.length * 26 + 56;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = 'rgba(10, 14, 22, 0.82)';
    context.fillRect(0, 0, VIEW.width, VIEW.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent ?? PALETTE.panelLine;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, width - 2, height - 2);
    context.lineWidth = 1;
    text(title, VIEW.width / 2, y + 52, 30, accent ?? PALETTE.gold, 'center', true);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 96 + i * 26, 15, PALETTE.text, 'center');
    }
    text(prompt, VIEW.width / 2, y + height - 28, 15, PALETTE.gold, 'center');
  }

  function drawEncounter(state) {
    const enc = state.encounter;
    if (!enc) return;
    const lines = [...enc.lines, ''];
    for (const choice of enc.choices) {
      lines.push(`[${choice.key}] ${choice.label} — ${choice.detail}`);
    }
    drawPanel(enc.title, lines, 'Press 1, 2 or 3 to choose.', PALETTE.red);
  }

  function drawTitle(state, world) {
    drawPanel(
      'WHEN THE MOUNTAIN CALLS',
      [
        'An ASCII roguelike. Nine regions. One quest. One way home.',
        `Quest: ${world.questName()}`,
        'Move with arrows or WASD. Wait with .  Eat with U.',
        'Gear opens the way: rope for the chasm, lantern for the dark.',
        'Death ends the run. The pass changes behind you.',
      ],
      'Press Space or Enter to begin',
      PALETTE.gold,
    );
  }

  function drawOver(state, world) {
    if (state.outcome === 'won') {
      drawPanel(
        'THE MOUNTAIN LETS YOU GO',
        [
          `Quest done: ${world.questName()}`,
          `You crossed ${state.regionsVisited.size} of 9 regions in ${state.turns} turns,`,
          `and came home with ${state.player.hp} HP to spare.`,
          'The pass is quiet again.',
        ],
        'Press R to play another seed',
        PALETTE.green,
      );
    } else {
      drawPanel(
        'THE MOUNTAIN KEEPS YOU',
        [
          state.cause ? `You fell: ${state.cause}.` : 'You fell.',
          `Quest: ${world.questName()} — ${state.quest.done ? 'done, but the way home was too far.' : 'unfinished.'}`,
          `You crossed ${state.regionsVisited.size} of 9 regions in ${state.turns} turns.`,
          'The pass forgets no one. Try another seed.',
        ],
        'Press R to try again',
        PALETTE.red,
      );
    }
  }

  function drawCredits() {
    text(
      'Art: original ASCII drawn in code — no external assets. When the Mountain Calls, an original roguelike.',
      VIEW.width / 2, 712, 12, PALETTE.dim, 'center',
    );
  }

  /** Paint one frame: the map, the HUD, the log, then the screen's panel. */
  function draw(state, screen, world) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawMap(state, world);
    drawHud(state, world);
    drawLog(state);
    if (screen === SCREEN_TITLE) drawTitle(state, world);
    else if (state.encounter) drawEncounter(state);
    else if (screen === SCREEN_OVER) drawOver(state, world);
    drawCredits();
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
