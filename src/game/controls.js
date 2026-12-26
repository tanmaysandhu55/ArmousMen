const bindings = {
  forward: ['KeyW', 'ArrowUp'],
  backward: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['Space'],
  down: ['KeyC', 'ControlLeft'],
  boost: ['ShiftLeft', 'ShiftRight'],
};
const byCode = new Map();
for (const [action, codes] of Object.entries(bindings)) {
  for (const code of codes) byCode.set(code, action);
}

export function createControls() {
  const held = new Set();
  const input = { firing: false };

  function reset() {
    held.clear();
    for (const action of Object.keys(bindings)) input[action] = false;
    input.firing = false;
  }

  function key(code, pressed) {
    const action = byCode.get(code);
    if (!action) return false;
    if (pressed) held.add(code);
    else held.delete(code);
    input[action] = bindings[action].some((alias) => held.has(alias));
    return true;
  }

  reset();
  return { input, key, reset };
}

// Advance only while playing, independently of combat slow motion.
export function createHintTimer(hud) {
  let remaining = 0;
  return {
    show() {
      remaining = 10;
      hud.classList.remove('hints-expired');
    },
    advance(seconds) {
      if (remaining <= 0) return;
      remaining -= seconds;
      if (remaining < 1e-8) {
        remaining = 0;
        hud.classList.add('hints-expired');
      }
    },
  };
}
