import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS } from "../src/game/constants";
import { DuoEngine } from "../src/game/engine";
import { InputController } from "../src/game/input";
import type { Settings } from "../src/game/types";

function controller(engine: DuoEngine, settings: Settings = DEFAULT_SETTINGS) {
  return new InputController(engine, () => settings, {
    start: () => engine.start(engine.mode, 0),
    pause: () => engine.phase === "playing" ? engine.pause(0) : engine.resume(0),
    changed: () => {}
  });
}

test("disabled Space action does not drop or score", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("simple", 0);
  const input = controller(engine, { ...DEFAULT_SETTINGS, spaceAction: "off" });
  assert.equal(input.press("Space", 0), true);
  assert.equal(engine.stats.score, 0);
  assert.equal(engine.hands.left.locks, 0);
});

test("duo Space action hard drops both hands", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("simple", 0);
  const input = controller(engine, { ...DEFAULT_SETTINGS, spaceAction: "both" });
  input.press("Space", 0);
  assert.equal(engine.hands.left.locks, 1);
  assert.equal(engine.hands.right.locks, 1);
  assert(engine.stats.score > 0);
});

test("pause and restart shortcuts preserve the selected mode", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  const input = controller(engine);
  input.press("Enter", 0);
  assert.equal(engine.phase, "playing");
  input.press("KeyP", 0);
  assert.equal(engine.phase, "paused");
  input.press("KeyP", 0);
  assert.equal(engine.phase, "playing");
  engine.stats.score = 100;
  input.press("KeyR", 0);
  assert.equal(engine.phase, "playing");
  assert.equal(engine.mode, "marathon");
  assert.equal(engine.stats.score, 0);
});

test("0ms ARR slides the active piece all the way to the wall once DAS triggers", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("simple", 0);
  engine.hands.right.active = null;
  Object.assign(engine.hands.left.active!, { type: "O", rotation: 0, x: 4, y: 4 });
  const input = controller(engine, { ...DEFAULT_SETTINGS, das: 100, arr: 0 });
  input.press("KeyA", 0);
  assert.equal(engine.hands.left.active!.x, 3);
  input.update(100);
  assert.equal(engine.hands.left.active!.x, 0);
});

test("per-hand SOCD prioritizes the newest horizontal key and resumes the prior key on release", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("simple", 0);
  engine.hands.right.active = null;
  Object.assign(engine.hands.left.active!, { type: "O", rotation: 0, x: 4, y: 4 });
  const input = controller(engine, { ...DEFAULT_SETTINGS, das: 80, arr: 20 });
  input.press("KeyA", 0);
  assert.equal(engine.hands.left.active!.x, 3);
  input.press("KeyD", 40);
  assert.equal(engine.hands.left.active!.x, 4);
  input.update(120);
  assert.equal(engine.hands.left.active!.x, 5);
  input.release("KeyD");
  input.update(140);
  assert.equal(engine.hands.left.active!.x, 4);
});

