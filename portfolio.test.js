import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { startOpening, INTRO_DURATION, explorationKey } from './src/portfolio/explore.js';
import { IronManPlayer } from './src/game/player.js';

function intro(t) {
  const skip = new EventTarget();
  const panel = { hidden: true };
  globalThis.window = new EventTarget();
  globalThis.document = { getElementById: id => ({ opening: panel, 'skip-opening': skip })[id] };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  const camera = new PerspectiveCamera();
  const events = [];
  const tick = startOpening({
    camera,
    player: { rig: { rotation: {} }, armor: { colors: { glow: 'cyan' } } },
    hall: { launchPoint: new Vector3(15, 2, 37), triggerSwapPulse: color => events.push(color) },
    hangar: { select: assemble => events.push(assemble), update() {} },
    finish: () => events.push('flight'),
  });
  assert.equal(panel.hidden, false);
  return { skip, panel, camera, events, tick };
}

for (const fps of [30, 60]) {
  test(`intro assembles once and hands off to free flight at ${fps} fps`, t => {
    const { tick, panel, events, camera } = intro(t);
    for (let i = 0; i < INTRO_DURATION * fps - 1; i++) {
      tick(1 / fps);
      assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
      assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
    }
    assert.deepEqual(events, [true, 'cyan']);
    tick(2 / fps);
    assert.equal(panel.hidden, true);
    tick(1);
    assert.deepEqual(events, [true, 'cyan', 'flight']);
  });
}

for (const action of ['Enter', 'Escape', 'click']) {
  test(`skipping the opening with ${action} prevents a second launch`, t => {
    const { tick, panel, skip, events } = intro(t);
    tick(1);
    if (action === 'click') skip.dispatchEvent(new Event('click'));
    else window.dispatchEvent(Object.assign(new Event('keydown'), { code: action }));
    assert.equal(panel.hidden, true);
    skip.dispatchEvent(new Event('click'));
    tick(INTRO_DURATION);
    assert.deepEqual(events, ['flight']);
  });
}

test('exploration allows suit and world changes but blocks attack shortcuts and damage', () => {
  for (const key of ['KeyF', 'KeyU', 'KeyT']) assert.ok(explorationKey(key));
  for (const key of ['KeyV', 'KeyK', 'KeyE', 'KeyX', 'KeyZ', 'KeyQ']) assert.ok(!explorationKey(key));
  const visitor = { exploring: true, hp: 125 };
  IronManPlayer.prototype.takeDamage.call(visitor, 30);
  assert.equal(visitor.hp, 125);
});
