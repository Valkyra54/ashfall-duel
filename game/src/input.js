// Two-player keyboard input on ONE keyboard. Held keys give a direction; one-shot
// presses (attacks, jump, dash, confirm, pause) are queued as flags the loop
// takes once, so a press between two frames is never lost and never counted twice.
// Space is confirm-only, never an attack: both players' attacks live on letter
// keys, so a start press can never fire a jab by accident.
//
// The clusters sit far apart — P1 on WASD + F/G/H/V, P2 on arrows + J/K/L/M —
// so two players mashing rarely share a keyboard matrix row (ghosting, R1).
// Keys are read by physical position (event.code), so any layout works.
// The match owns the 8-frame input buffer; this module only reports what was
// pressed, so a press during hit-stop is queued and survives the freeze.

export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';

const P1_KEYS = {
  left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS',
  jab: 'KeyF', heavy: 'KeyG', special: 'KeyH', dash: 'KeyV',
};
const P2_KEYS = {
  left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown',
  jab: 'KeyJ', heavy: 'KeyK', special: 'KeyL', dash: 'KeyM',
};
const CONFIRM_KEYS = new Set(['Enter', 'NumpadEnter', 'Space']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const MUTE_KEYS = new Set(['KeyN']);

export function createTwoPlayerInput() {
  const held = new Set();
  const presses = { p1: [], p2: [] };
  let actions = [];

  function codeToPress(code) {
    if (code === P1_KEYS.jab) return { player: 'p1', action: 'jab' };
    if (code === P1_KEYS.heavy) return { player: 'p1', action: 'heavy' };
    if (code === P1_KEYS.special) return { player: 'p1', action: 'special' };
    if (code === P1_KEYS.dash) return { player: 'p1', action: 'dash' };
    if (code === P1_KEYS.up) return { player: 'p1', action: 'jump' };
    if (code === P2_KEYS.jab) return { player: 'p2', action: 'jab' };
    if (code === P2_KEYS.heavy) return { player: 'p2', action: 'heavy' };
    if (code === P2_KEYS.special) return { player: 'p2', action: 'special' };
    if (code === P2_KEYS.dash) return { player: 'p2', action: 'dash' };
    if (code === P2_KEYS.up) return { player: 'p2', action: 'jump' };
    return null;
  }

  window.addEventListener('keydown', (event) => {
    if (CONFIRM_KEYS.has(event.code)) {
      if (!event.repeat) actions.push(ACTION_CONFIRM);
      event.preventDefault();
      return;
    }
    if (PAUSE_KEYS.has(event.code)) {
      if (!event.repeat) actions.push(ACTION_PAUSE);
      event.preventDefault();
      return;
    }
    if (MUTE_KEYS.has(event.code)) {
      if (!event.repeat) actions.push('mute');
      return;
    }
    const press = codeToPress(event.code);
    if (press) {
      held.add(event.code);
      if (!event.repeat) presses[press.player].push(press.action);
      event.preventDefault();
      return;
    }
    // Movement keys are held-state only.
    if (Object.values(P1_KEYS).includes(event.code) || Object.values(P2_KEYS).includes(event.code)) {
      held.add(event.code);
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.clear();
  });

  function heldState(keys) {
    const left = held.has(keys.left);
    const right = held.has(keys.right);
    return {
      direction: (right ? 1 : 0) - (left ? 1 : 0),
      crouch: held.has(keys.down),
      jump: false,
    };
  }

  return {
    /** Held direction/crouch for each player, plus their queued presses. */
    snapshot() {
      const snap = {
        p1: { held: heldState(P1_KEYS), presses: presses.p1.splice(0) },
        p2: { held: heldState(P2_KEYS), presses: presses.p2.splice(0) },
      };
      return snap;
    },
    /** One-shot screen actions (confirm / pause / mute) since the last call. */
    takeActions() {
      const taken = actions;
      actions = [];
      return taken;
    },
  };
}
