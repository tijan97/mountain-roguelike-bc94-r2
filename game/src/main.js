// Boot and the one loop: the world advances one turn per keypress, never on its
// own, and the renderer paints what is there. The game moves between three
// screens: title, play and over. An open encounter pauses the world until the
// player picks a choice.
//
// ?seed=N fixes the pass. ?shot=start|play|return|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.

import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_EAT, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);

function runShot(name) {
  // Paint synchronously, twice, and flag ready at once: a headless screenshot
  // can land before the next animation frame, and a canvas painted only inside
  // one would come out blank. The scene is fully staged before this runs, so
  // the two paints are identical and deterministic.
  const scene = stageShot(name, world);
  renderer.draw(world.state, scene.screen, world);
  renderer.draw(world.state, scene.screen, world);
  window.__shotReady = true;
}

function runGame() {
  const input = createInput();
  let screen = SCREEN_TITLE;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    screen = SCREEN_PLAY;
    announce(`Playing. Quest: ${world.questName()}. Find the carved stone.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    announce(world.state.outcome === 'won'
      ? `You came home. Quest done in ${world.state.turns} turns.`
      : `The mountain keeps you. ${world.state.cause}.`);
  }

  function frame() {
    requestAnimationFrame(frame);
    const choice = input.takeChoice();
    if (choice !== 0 && world.state.encounter) {
      world.resolveEncounter(choice);
      if (world.state.outcome !== 'playing') endGame();
    }
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && screen === SCREEN_OVER) {
      startGame();
    } else if (actions & ACTION_CONFIRM && screen !== SCREEN_PLAY) {
      startGame();
    } else if (actions & ACTION_EAT && screen === SCREEN_PLAY) {
      world.useRations();
    }
    const move = input.takeMove();
    if (move && screen === SCREEN_PLAY && !world.state.encounter) {
      const before = world.state.log.length;
      world.step(move[0], move[1]);
      if (world.state.log.length > before) announce(world.state.log[world.state.log.length - 1]);
      if (world.state.outcome !== 'playing') endGame();
    }
    renderer.draw(world.state, screen, world);
  }

  announce('When the Mountain Calls. Press Space or Enter to begin.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
