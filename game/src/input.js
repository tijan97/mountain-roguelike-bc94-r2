// Keyboard input, roguelike style: every move is one turn. Held keys do nothing
// on their own — each press is one turn — and one-shot presses (confirm, eat,
// encounter choices, restart) are queued as flags and taken once by the loop, so
// a press between two frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_EAT = 2;
export const ACTION_RESTART = 4;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const WAIT = new Set(['Period', 'NumpadDecimal']);
const CONFIRM = new Set(['Space', 'Enter']);
const EAT = new Set(['KeyU']);
const RESTART = new Set(['KeyR']);
const CHOICES = new Set(['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3']);

export function createInput() {
  let moves = [];
  let actions = 0;
  let choice = 0;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (LEFT.has(event.code)) moves.push([-1, 0]);
    else if (RIGHT.has(event.code)) moves.push([1, 0]);
    else if (UP.has(event.code)) moves.push([0, -1]);
    else if (DOWN.has(event.code)) moves.push([0, 1]);
    else if (WAIT.has(event.code)) moves.push([0, 0]);
    else if (CONFIRM.has(event.code)) actions |= ACTION_CONFIRM;
    else if (EAT.has(event.code)) actions |= ACTION_EAT;
    else if (RESTART.has(event.code)) actions |= ACTION_RESTART;
    else if (CHOICES.has(event.code)) {
      choice = Number(event.code.replace('Digit', '').replace('Numpad', ''));
    } else return;
    event.preventDefault();
  });
  window.addEventListener('blur', () => {
    moves = [];
  });

  return {
    /** The next queued move, or null. One move is one turn. */
    takeMove() {
      return moves.shift() ?? null;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The encounter choice pressed since the last call (1-3), or 0. */
    takeChoice() {
      const taken = choice;
      choice = 0;
      return taken;
    },
  };
}
