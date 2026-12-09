import test from "node:test";
import assert from "node:assert/strict";
import { DuoEngine } from "../src/game/engine";
import { DEFAULT_SETTINGS, HIDDEN_ROWS, ULTRA_DURATION, VISIBLE_ROWS, gravityFor } from "../src/game/constants";
import type { SavedRun } from "../src/game/types";

function lockBottomSingle(engine: DuoEngine, now: number) {
  engine.hands.right.active = null;
  const left = engine.hands.left.active!;
  Object.assign(left, { type: "O", rotation: 0, x: 0, y: 22, lastAction: "drop" });
  for (let x = 2; x < engine.width; x += 1) engine.board[23][x] = { id: x, hand: "right", lockedAt: 0 };
  engine.hardDrop("left", now);
}

test("playfield is 10 columns wide and 20 rows tall", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  assert.equal(engine.width, 10);
  assert.equal(engine.rows - HIDDEN_ROWS, VISIBLE_ROWS);
  assert.equal(VISIBLE_ROWS, 20);
  assert(engine.board.every((row) => row.length === 10));
});

test("only Marathon increases gravity", () => {
  assert.equal(gravityFor(1, "marathon"), 720);
  assert.equal(gravityFor(20, "marathon"), 30);
  for (const mode of ["sprint", "ultra", "constant", "simple", "zen"] as const) assert.equal(gravityFor(20, mode), 840);
});

test("both hands cross the center without sharing a movement half", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("simple", 0);
  const left = engine.hands.left.active!;
  const right = engine.hands.right.active!;
  Object.assign(right, { type: "O", rotation: 0, x: 6, y: 3 });
  engine.hands.left.active = null;
  for (let index = 0; index < 6; index += 1) engine.move("right", -1, 0);
  assert.equal(right.x, 0);
  engine.hands.right.active = null;
  engine.hands.left.active = left;
  Object.assign(left, { type: "O", rotation: 0, x: 0, y: 3 });
  for (let index = 0; index < 6; index += 1) engine.move("left", 1, 0);
  assert(Math.max(...engine.cells(left).map((cell) => cell.x)) >= 5);
});

test("hard drop onto the other active piece waits, then locks after contact clears", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("simple", 0);
  const left = engine.hands.left.active!;
  const right = engine.hands.right.active!;
  Object.assign(left, { type: "O", rotation: 0, x: 0, y: 3 });
  Object.assign(right, { type: "O", rotation: 0, x: 0, y: 8 });
  assert.equal(engine.hardDrop("left", 1), false);
  assert.equal(left.y, 6);
  assert.equal(engine.hands.left.active, left);
  assert.equal(engine.hardDrop("right", 2), true);
  assert.equal(engine.hardDrop("left", 3), true);
});

test("Zen clears a topped-out board without ending the run or losing score", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("zen", 100);
  engine.stats.score = 4321;
  engine.board[23].fill({ id: 1, hand: "left", lockedAt: 0 });
  engine["finish"]("over", 200);
  assert.equal(engine.phase, "playing");
  assert.equal(engine.stats.score, 4321);
  assert(engine.board.every((row) => row.every((cell) => cell === null)));
});

test("randomized spawning covers left, middle, and right columns", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("marathon", 0);
  engine.randomSides = true;
  const positions = new Set<number>();
  for (let index = 0; index < 80; index += 1) {
    engine.hands.left.canHold = true;
    engine.hold("left", 200);
    positions.add(engine.hands.left.active!.x);
  }
  assert(positions.size > 4);
  assert([...positions].some((x) => x <= 3));
  assert([...positions].some((x) => x >= 5));
});

test("Ultra ends at exactly three minutes and keeps the final score", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("ultra", 1000);
  engine.stats.score = 4321;
  engine.update(1000 + ULTRA_DURATION - 1);
  assert.equal(engine.phase, "playing");
  engine.update(1000 + ULTRA_DURATION);
  assert.equal(engine.phase, "victory");
  assert.equal(engine.stats.elapsed, ULTRA_DURATION);
  assert.equal(engine.stats.score, 4321);
});

test("saved runs restore score, board, mode, and hands in a paused state", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("sprint", 100);
  engine.stats.score = 4321;
  engine.stats.lines = 12;
  engine.board[23][0] = { id: 1, hand: "left", lockedAt: 0 };
  const saved = engine.serializeRun();
  const restored = new DuoEngine(DEFAULT_SETTINGS);
  assert(restored.restoreRun(saved, 1000));
  assert.equal(restored.phase, "paused");
  assert.equal(restored.stats.score, 4321);
  assert.equal(restored.stats.lines, 12);
  assert.equal(restored.mode, "sprint");
  assert.equal(restored.board[23][0]?.hand, "left");
  assert.equal(restored.hands.left.queue.length, engine.hands.left.queue.length);
});

test("legacy saved runs restore as Marathon", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("marathon", 100);
  const saved = { ...engine.serializeRun(), mode: "progressive" } as unknown as SavedRun;
  const restored = new DuoEngine(DEFAULT_SETTINGS);
  assert(restored.restoreRun(saved, 1000));
  assert.equal(restored.mode, "marathon");
});


test("line clears update score, lines, and the board", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("simple", 0);
  lockBottomSingle(engine, 1000);
  assert.equal(engine.stats.lines, 1);
  assert.equal(engine.stats.score, 100);
  assert.equal(engine.hands.left.locks, 1);
  assert.equal(engine.board.flat().filter(Boolean).length, 2);
});

test("Sprint completes when the fortieth line clears", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("sprint", 0);
  engine.stats.lines = 39;
  engine.stats.level = 8;
  lockBottomSingle(engine, 1000);
  assert.equal(engine.phase, "victory");
  assert.equal(engine.stats.lines, 40);
  assert.equal(engine.stats.elapsed, 1000);
  assert.equal(engine.stats.sprintFinishedAt, 1000);
});

test("Ultra excludes paused time from the three-minute limit", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("ultra", 0);
  engine.update(30000);
  engine.pause(30000);
  engine.resume(50000);
  engine.update(60000);
  assert.equal(engine.phase, "playing");
  assert.equal(engine.stats.elapsed, 40000);
  engine.update(200000);
  assert.equal(engine.phase, "victory");
  assert.equal(engine.stats.elapsed, ULTRA_DURATION);
});

test("invalid saved piece rotations are rejected", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("marathon", 0);
  const saved = engine.serializeRun();
  saved.hands.left.active!.rotation = 99 as unknown as 0;
  const restored = new DuoEngine(DEFAULT_SETTINGS);
  assert.equal(restored.restoreRun(saved, 1000), false);
});

test("locking one hand opens the sync window for the opposite hand and simultaneous locks emit sync points", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("simple", 0);
  Object.assign(engine.hands.left.active!, { type: "O", rotation: 0, x: 1, y: 4 });
  Object.assign(engine.hands.right.active!, { type: "O", rotation: 0, x: 7, y: 4 });
  engine.hardDrop("left", 1000);
  const windowState = engine.syncWindowState(1200);
  assert.equal(windowState?.hand, "right");
  assert(windowState && windowState.remaining > 0);
  engine.drainEvents();
  engine.hardDrop("right", 1300);
  const events = engine.drainEvents();
  const syncEvent = events.find((e) => e.type === "sync");
  assert(syncEvent);
  assert.equal(syncEvent.syncPoints?.length, 2);
  assert.equal(engine.teamSyncs, 1);
});

test("midair collision emits clink with exact contact points", () => {
  const engine = new DuoEngine(DEFAULT_SETTINGS);
  engine.start("simple", 0);
  Object.assign(engine.hands.left.active!, { type: "O", rotation: 0, x: 2, y: 6 });
  Object.assign(engine.hands.right.active!, { type: "O", rotation: 0, x: 4, y: 6 });
  engine.drainEvents();
  assert.equal(engine.move("left", 1, 100), false);
  const clink = engine.drainEvents().find((e) => e.type === "clink");
  assert(clink);
  assert(clink.contactPoints && clink.contactPoints.length > 0);
});

