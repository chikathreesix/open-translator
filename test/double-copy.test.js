const test = require('node:test');
const assert = require('node:assert');
const { createDoubleCopyDetector } = require('../double-copy');

// Polls every 30ms and returns the times at which the shortcut fired.
// `changes` are the times of clipboard changes, `holds` the [down, up] times of Cmd.
function run({ changes, holds, until = 2000, polls }) {
  const detect = createDoubleCopyDetector();
  const times = polls || Array.from({ length: until / 30 }, (_, i) => i * 30);
  return times.filter((time) => detect({
    time,
    changeCount: 100 + changes.filter((at) => at <= time).length,
    cmdHeld: holds.some(([down, up]) => time >= down && time < up)
  }));
}

test('fires once on two copies while Cmd is held', () => {
  assert.deepStrictEqual(run({ changes: [300, 500], holds: [[200, 700]] }), [510]);
});

test('fires on a very fast double press', () => {
  assert.strictEqual(run({ changes: [300, 400], holds: [[200, 450]] }).length, 1);
});

test('fires when Cmd is released just before the second change arrives', () => {
  assert.strictEqual(run({ changes: [300, 550], holds: [[200, 480]] }).length, 1);
});

test('does not fire on a single copy', () => {
  assert.deepStrictEqual(run({ changes: [300], holds: [[200, 700]] }), []);
});

test('treats several changes a few ms apart as one copy', () => {
  assert.deepStrictEqual(run({ changes: [299, 301, 304, 331], holds: [[200, 900]] }), []);
});

test('fires when both copies change the count several times', () => {
  assert.strictEqual(run({ changes: [299, 301, 304, 500, 502, 511], holds: [[200, 900]] }).length, 1);
});

test('does not split one copy in two when a poll is late', () => {
  assert.deepStrictEqual(
    run({ changes: [299, 305], holds: [[200, 900]], polls: [210, 240, 270, 300, 450, 480] }), []);
});

test('does not fire on two slow copies', () => {
  assert.deepStrictEqual(run({ changes: [300, 900], holds: [[200, 1200]] }), []);
});

test('a slow second copy still counts as the first of a new pair', () => {
  assert.strictEqual(run({ changes: [300, 900, 1100], holds: [[200, 1500]] }).length, 1);
});

test('does not fire when Cmd is released between the copies', () => {
  assert.deepStrictEqual(run({ changes: [300, 600], holds: [[200, 400], [500, 800]] }), []);
});

test('does not fire on clipboard writes without Cmd', () => {
  assert.deepStrictEqual(run({ changes: [300, 500], holds: [] }), []);
});

test('does not fire when only one of the changes happens with Cmd', () => {
  assert.deepStrictEqual(run({ changes: [300, 600], holds: [[200, 330]] }), []);
  assert.deepStrictEqual(run({ changes: [300, 600], holds: [[500, 700]] }), []);
});

test('does not fire again on more presses until Cmd is released', () => {
  assert.strictEqual(run({ changes: [300, 450, 600, 750, 900], holds: [[200, 1000]] }).length, 1);
  assert.strictEqual(run({ changes: [300, 450, 1100, 1250], holds: [[200, 600], [1000, 1400]] }).length, 2);
});

test('does not treat the first poll as a change', () => {
  assert.deepStrictEqual(run({ changes: [0, 200], holds: [[0, 600]] }), []);
});
