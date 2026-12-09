import {
  HIDDEN_ROWS,
  I_KICKS,
  JLSTZ_KICKS,
  LINES_PER_LEVEL,
  LOCK_DELAY,
  MAX_LOCK_RESETS,
  SPRINT_LINES,
  SYNC_WINDOW,
  ULTRA_DURATION,
  VISIBLE_ROWS,
  gravityFor,
  matrixFor
} from "./constants";
import {
  boardToGrid,
  chooseFavorableOrientation,
  chooseFavorableType,
  findBestPlacement,
  pieceBounds
} from "./favorable";
import type {
  ActivePiece,
  ClearEffect,
  ClearedRowInfo,
  EngineSnapshot,
  GameEvent,
  GridPoint,
  Hand,
  HandState,
  LockedCell,
  Mode,
  Phase,
  PieceType,
  Rotation,
  SavedRun,
  Settings,
  Stats,
  SyncWindowState
} from "./types";

type Collision = "board" | "piece" | null;
type Cell = LockedCell | null;

const otherHand = (hand: Hand): Hand => (hand === "left" ? "right" : "left");
const clampRotation = (rotation: number): Rotation => (((rotation + 4) % 4) as Rotation);

function centroidOf(points: GridPoint[]): GridPoint {
  if (!points.length) return { x: 5, y: 14 };
  let sx = 0;
  let sy = 0;
  for (const point of points) {
    sx += point.x;
    sy += point.y;
  }
  return { x: sx / points.length + 0.5, y: sy / points.length + 0.5 };
}

export class DuoEngine {
  settings: Settings;
  mode: Mode = "marathon";
  phase: Phase = "title";
  board: Cell[][] = [];
  hands: Record<Hand, HandState>;
  stats: Stats = this.freshStats(0);
  events: GameEvent[] = [];
  clearEffects: ClearEffect[] = [];
  randomSides = false;
  teamSyncs = 0;
  pausedAt = 0;
  maxCombo = 0;
  stateVersion = 0;
  lastLockCentroid: Record<Hand, GridPoint | null> = { left: null, right: null };
  nextOrientations: Record<Hand, Rotation> = { left: 0, right: 0 };
  private pieceId = 0;
  private cellId = 0;
  private lastNow = 0;

  constructor(settings: Settings) {
    this.settings = { ...settings };
    this.hands = { left: this.freshHand("left"), right: this.freshHand("right") };
    this.resetModel("title", 0);
  }

  nextOrientation(hand: Hand): Rotation {
    return this.nextOrientations[hand];
  }

  private refreshNextOrientations() {
    for (const hand of ["left", "right"] as Hand[]) {
      const nextType = this.hands[hand].queue[0];
      if (!nextType) {
        this.nextOrientations[hand] = 0;
      } else {
        this.nextOrientations[hand] = chooseFavorableOrientation(
          this.board,
          this.width,
          this.rows,
          nextType,
          this.randomSides ? undefined : hand
        );
      }
    }
  }

  private freshStats(startedAt: number): Stats {
    return {
      score: 0,
      lines: 0,
      level: 1,
      combo: -1,
      backToBack: false,
      startedAt,
      elapsed: 0,
      sprintFinishedAt: null
    };
  }

  private freshHand(hand: Hand): HandState {
    return {
      hand,
      bag: [],
      queue: [],
      active: null,
      hold: null,
      canHold: true,
      locks: 0,
      syncs: 0,
      lastLockAt: -Infinity,
      aiNextAt: 0,
      aiTargetX: 0,
      aiTargetRotation: 0
    };
  }

  get rows() {
    return HIDDEN_ROWS + VISIBLE_ROWS;
  }

  get width() {
    return this.settings.boardWidth;
  }

  dangerLevel(): number {
    let highestVisible = VISIBLE_ROWS;
    for (let y = HIDDEN_ROWS; y < this.rows; y += 1) {
      if (this.board[y].some(Boolean)) {
        highestVisible = y - HIDDEN_ROWS;
        break;
      }
    }
    const dangerRows = 6;
    if (highestVisible >= dangerRows) return 0;
    return Math.min(1, (dangerRows - highestVisible) / dangerRows);
  }

  syncWindowState(now: number): SyncWindowState | null {
    const leftAt = this.hands.left.lastLockAt;
    const rightAt = this.hands.right.lastLockAt;
    const leftAge = now - leftAt;
    const rightAge = now - rightAt;
    if (leftAge >= 0 && leftAge <= SYNC_WINDOW && !(rightAge >= 0 && rightAge <= SYNC_WINDOW)) {
      const remaining = Math.max(0, SYNC_WINDOW - leftAge);
      return { hand: "right", remaining, progress: remaining / SYNC_WINDOW };
    }
    if (rightAge >= 0 && rightAge <= SYNC_WINDOW && !(leftAge >= 0 && leftAge <= SYNC_WINDOW)) {
      const remaining = Math.max(0, SYNC_WINDOW - rightAge);
      return { hand: "left", remaining, progress: remaining / SYNC_WINDOW };
    }
    return null;
  }

  snapshot(now = this.lastNow): EngineSnapshot {
    const totalLocks = this.hands.left.locks + this.hands.right.locks;
    const seconds = this.stats.elapsed / 1000;
    const piecesPerSecond = seconds > 0.4 ? totalLocks / seconds : 0;
    return {
      phase: this.phase,
      mode: this.mode,
      score: this.stats.score,
      lines: this.stats.lines,
      level: this.stats.level,
      elapsed: this.stats.elapsed,
      randomSides: this.randomSides,
      leftLocks: this.hands.left.locks,
      rightLocks: this.hands.right.locks,
      syncs: this.teamSyncs,
      combo: Math.max(0, this.stats.combo),
      backToBack: this.stats.backToBack,
      maxCombo: this.maxCombo,
      danger: this.dangerLevel(),
      piecesPerSecond,
      syncWindow: this.phase === "playing" ? this.syncWindowState(now) : null
    };
  }

  serializeRun(): SavedRun {
    const cloneHand = (hand: HandState): HandState => ({
      ...hand,
      bag: [...hand.bag],
      queue: [...hand.queue],
      active: hand.active ? { ...hand.active } : null
    });
    return {
      version: 1,
      savedAt: Date.now(),
      mode: this.mode,
      boardWidth: this.width,
      stats: { ...this.stats },
      board: this.board.map((row) => row.map((cell) => (cell ? { ...cell } : null))),
      hands: { left: cloneHand(this.hands.left), right: cloneHand(this.hands.right) },
      randomSides: this.randomSides,
      teamSyncs: this.teamSyncs
    };
  }

  restoreRun(run: SavedRun, now: number) {
    const mode = (run.mode as string) === "progressive" ? "marathon" : run.mode;
    const validModes: Mode[] = ["marathon", "sprint", "ultra", "constant", "simple", "zen"];
    if (run.version !== 1 || run.boardWidth !== this.width || !validModes.includes(mode)) return false;
    if (!Array.isArray(run.board) || run.board.length !== this.rows || run.board.some((row) => !Array.isArray(row) || row.length !== this.width)) return false;
    if (!run.stats || ![run.stats.score, run.stats.lines, run.stats.level, run.stats.elapsed].every(Number.isFinite)) return false;
    if (!run.hands?.left || !run.hands?.right) return false;
    const pieceTypes: PieceType[] = ["I", "J", "L", "O", "S", "T", "Z"];
    const validActive = (piece: ActivePiece | null) =>
      !piece ||
      (pieceTypes.includes(piece.type) &&
        [0, 1, 2, 3].includes(piece.rotation) &&
        Number.isFinite(piece.x) &&
        Number.isFinite(piece.y));
    if (!validActive(run.hands.left.active) || !validActive(run.hands.right.active)) return false;
    if (Object.values(run.hands).some((hand) => hand.hold && !pieceTypes.includes(hand.hold))) return false;
    const restoreHand = (saved: HandState, hand: Hand): HandState => ({
      ...saved,
      hand,
      bag: Array.isArray(saved.bag) ? saved.bag.filter((type) => pieceTypes.includes(type)) : [],
      queue: Array.isArray(saved.queue) ? saved.queue.filter((type) => pieceTypes.includes(type)) : [],
      active:
        saved.active && pieceTypes.includes(saved.active.type)
          ? {
              ...saved.active,
              hand,
              lastGravity: now,
              lockStarted: null
            }
          : null,
      lastLockAt: Number.isFinite(saved.lastLockAt) ? saved.lastLockAt : -Infinity
    });
    this.mode = mode;
    this.stats = { ...run.stats, startedAt: now - run.stats.elapsed };
    this.board = run.board.map((row) => row.map((cell) => (cell ? { ...cell, lockedAt: now - 320 } : null)));
    this.hands = { left: restoreHand(run.hands.left, "left"), right: restoreHand(run.hands.right, "right") };
    this.randomSides = Boolean(run.randomSides);
    this.teamSyncs = Number.isFinite(run.teamSyncs) ? run.teamSyncs : 0;
    this.maxCombo = Math.max(0, run.stats.combo ?? 0);
    this.lastLockCentroid = { left: null, right: null };
    this.phase = "paused";
    this.pausedAt = now;
    this.lastNow = now;
    this.clearEffects = [];
    this.events = [];
    this.refreshNextOrientations();
    this.stateVersion += 1;
    return true;
  }

  private resetModel(phase: Phase, now: number) {
    this.phase = phase;
    this.board = Array.from({ length: this.rows }, () => Array<Cell>(this.width).fill(null));
    this.hands = { left: this.freshHand("left"), right: this.freshHand("right") };
    this.stats = this.freshStats(now);
    this.randomSides = false;
    this.teamSyncs = 0;
    this.maxCombo = 0;
    this.lastLockCentroid = { left: null, right: null };
    this.clearEffects = [];
    this.events = [];
    this.pausedAt = 0;
    this.lastNow = now;
    for (const hand of ["left", "right"] as Hand[]) {
      this.fillQueue(this.hands[hand]);
      this.spawnPiece(this.hands[hand], now);
      if (phase === "title" && hand === "right") {
        this.hands[hand].aiNextAt = now + 260;
      }
    }
    this.refreshNextOrientations();
    this.stateVersion += 1;
  }

  start(mode: Mode, now: number) {
    this.mode = mode;
    this.resetModel("playing", now);
  }

  demo(now: number) {
    this.resetModel("title", now);
  }

  setMode(mode: Mode, now: number) {
    this.mode = mode;
    this.demo(now);
  }

  updateSettings(settings: Settings, now: number) {
    const widthChanged = settings.boardWidth !== this.settings.boardWidth;
    this.settings = { ...settings };
    if (widthChanged) this.demo(now);
  }

  pause(now: number) {
    if (this.phase !== "playing") return;
    this.phase = "paused";
    this.pausedAt = now;
    this.stateVersion += 1;
  }

  resume(now: number) {
    if (this.phase !== "paused") return;
    const duration = now - this.pausedAt;
    this.phase = "playing";
    this.stats.startedAt += duration;
    this.lastNow = now;
    for (const hand of Object.values(this.hands)) {
      hand.lastLockAt += duration;
      if (hand.active) {
        hand.active.lastGravity = now;
        if (hand.active.lockStarted !== null) hand.active.lockStarted += duration;
      }
    }
    this.stateVersion += 1;
  }

  private fillQueue(hand: HandState) {
    const allPieces: PieceType[] = ["I", "J", "L", "O", "S", "T", "Z"];
    while (hand.queue.length < 4) {
      if (hand.bag.length <= 3) {
        const missing = allPieces.filter((type) => !hand.bag.includes(type));
        for (let index = missing.length - 1; index > 0; index -= 1) {
          const target = Math.floor(Math.random() * (index + 1));
          [missing[index], missing[target]] = [missing[target], missing[index]];
        }
        hand.bag.push(...missing);
      }
      const preferredHalf = this.randomSides ? undefined : hand.hand;
      const chosen = chooseFavorableType(
        this.board,
        this.width,
        this.rows,
        hand.bag,
        hand.queue,
        preferredHalf
      );
      const chosenIdx = hand.bag.indexOf(chosen);
      if (chosenIdx >= 0) hand.bag.splice(chosenIdx, 1);
      else hand.bag.pop();
      hand.queue.push(chosen);
    }
  }

  private spawnPiece(hand: HandState, now: number, heldType?: PieceType) {
    this.fillQueue(hand);
    const type = heldType ?? hand.queue.shift()!;
    this.fillQueue(hand);
    const side = hand.hand;
    const preferredHalf = this.randomSides ? undefined : side;
    const optimalRotation = chooseFavorableOrientation(
      this.board,
      this.width,
      this.rows,
      type,
      preferredHalf
    );
    const rotationsToTry: Rotation[] = optimalRotation === 0 ? [0] : [optimalRotation, 0];

    let spawned = false;
    for (const rotation of rotationsToTry) {
      const bounds = pieceBounds(type, rotation);
      const half = this.width / 2;
      const halfStart = side === "left" ? 0 : half;
      const fixedCol = halfStart + Math.floor((half - bounds.width) / 2);
      const col = this.randomSides
        ? Math.floor(Math.random() * (this.width - bounds.width + 1))
        : fixedCol;
      const x = col - bounds.minX;
      const startY = HIDDEN_ROWS - bounds.minY;
      const base: ActivePiece = {
        id: ++this.pieceId,
        hand: hand.hand,
        side,
        type,
        rotation,
        x,
        y: startY,
        lastGravity: now,
        lockStarted: null,
        lockResets: 0,
        lastAction: "spawn",
        rotationKick: 0
      };
      for (let offset = 0; offset <= HIDDEN_ROWS; offset += 1) {
        const y = startY - offset;
        if (y + bounds.minY < 0) break;
        const candidate = { ...base, y };
        if (!this.collision(candidate)) {
          hand.active = candidate;
          spawned = true;
          break;
        }
      }
      if (spawned) break;
    }

    if (!spawned) {
      hand.active = null;
      if (this.phase === "playing") this.finish("over", now, hand.hand);
      return false;
    }
    hand.canHold = true;
    hand.aiNextAt = now + 150;
    this.chooseAITarget(hand);
    this.refreshNextOrientations();
    this.stateVersion += 1;
    return true;
  }

  cells(piece: ActivePiece, rotation = piece.rotation) {
    const matrix = matrixFor(piece.type, rotation);
    const result: GridPoint[] = [];
    matrix.forEach((row, y) =>
      row.forEach((value, x) => {
        if (value) result.push({ x: piece.x + x, y: piece.y + y });
      })
    );
    return result;
  }

  private boardBounds() {
    return { min: 0, max: this.width - 1 };
  }

  private findPieceContacts(piece: ActivePiece, dx: number, dy: number): GridPoint[] {
    const other = this.hands[otherHand(piece.hand)].active;
    if (!other) return [];
    const otherSet = new Set(this.cells(other).map((c) => `${c.x},${c.y}`));
    const contacts: GridPoint[] = [];
    for (const cell of this.cells(piece)) {
      const tx = cell.x + dx;
      const ty = cell.y + dy;
      if (otherSet.has(`${tx},${ty}`)) {
        contacts.push({ x: (cell.x + tx) / 2 + 0.5, y: (cell.y + ty) / 2 + 0.5 });
      }
    }
    return contacts;
  }

  collision(piece: ActivePiece, dx = 0, dy = 0, rotation = piece.rotation): Collision {
    const bounds = this.boardBounds();
    const other = this.hands[otherHand(piece.hand)].active;
    const otherCells =
      other && other.id !== piece.id ? new Set(this.cells(other).map((cell) => `${cell.x},${cell.y}`)) : new Set<string>();
    const matrix = matrixFor(piece.type, rotation);
    for (let y = 0; y < matrix.length; y += 1) {
      for (let x = 0; x < matrix[y].length; x += 1) {
        if (!matrix[y][x]) continue;
        const boardX = piece.x + x + dx;
        const boardY = piece.y + y + dy;
        if (boardX < bounds.min || boardX > bounds.max || boardY < 0 || boardY >= this.rows) return "board";
        if (this.board[boardY][boardX]) return "board";
        if (otherCells.has(`${boardX},${boardY}`)) return "piece";
      }
    }
    return null;
  }

  ghostY(hand: Hand) {
    const piece = this.hands[hand].active;
    if (!piece) return 0;
    let y = piece.y;
    while (!this.collision(piece, 0, y - piece.y + 1)) y += 1;
    return y;
  }

  private resetLock(piece: ActivePiece, now: number) {
    if (this.collision(piece, 0, 1) === "board") {
      if (piece.lockStarted !== null && piece.lockResets < MAX_LOCK_RESETS) {
        piece.lockResets += 1;
        piece.lockStarted = now;
      }
    } else {
      piece.lockStarted = null;
    }
  }

  move(hand: Hand, direction: -1 | 1, now: number, quiet = false) {
    if (!this.canControl() || !this.hands[hand].active) return false;
    const piece = this.hands[hand].active!;
    const hit = this.collision(piece, direction, 0);
    if (hit) {
      if (!quiet) {
        if (hit === "piece") {
          this.emitEvent({
            type: "clink",
            hand,
            at: now,
            wallDirection: direction,
            contactPoints: this.findPieceContacts(piece, direction, 0)
          });
        } else {
          this.emitEvent({ type: "bump", hand, at: now, wallDirection: direction });
        }
      }
      return false;
    }
    piece.x += direction;
    piece.lastAction = "move";
    this.resetLock(piece, now);
    if (!quiet) this.emitEvent({ type: "move", hand, at: now });
    return true;
  }

  rotate(hand: Hand, direction: 1 | -1, now: number) {
    if (!this.canControl() || !this.hands[hand].active) return false;
    const piece = this.hands[hand].active!;
    if (piece.type === "O") return true;
    const rotation = clampRotation(piece.rotation + direction);
    const table = piece.type === "I" ? I_KICKS : JLSTZ_KICKS;
    const tests = table[`${piece.rotation}>${rotation}`] ?? [[0, 0]];
    for (let index = 0; index < tests.length; index += 1) {
      const [dx, dy] = tests[index];
      if (!this.collision(piece, dx, dy, rotation)) {
        piece.rotation = rotation;
        piece.x += dx;
        piece.y += dy;
        piece.lastAction = "rotate";
        piece.rotationKick = index;
        this.resetLock(piece, now);
        const tSpinReady = this.isTSpin(piece);
        this.emitEvent({
          type: "rotate",
          hand,
          at: now,
          tSpin: tSpinReady,
          cells: this.cells(piece)
        });
        return true;
      }
    }
    return false;
  }

  softDrop(hand: Hand, now: number) {
    if (!this.canControl() || !this.hands[hand].active) return false;
    const piece = this.hands[hand].active!;
    const hit = this.collision(piece, 0, 1);
    if (hit) {
      if (hit === "board" && piece.lockStarted === null) piece.lockStarted = now;
      return false;
    }
    piece.y += 1;
    piece.lastGravity = now;
    piece.lockStarted = null;
    piece.lastAction = "drop";
    this.stats.score += 1;
    this.emitEvent({ type: "softDrop", hand, at: now });
    return true;
  }

  hardDrop(hand: Hand, now: number) {
    if (!this.canControl() || !this.hands[hand].active) return false;
    const piece = this.hands[hand].active!;
    const fromY = piece.y;
    let distance = 0;
    while (!this.collision(piece, 0, 1)) {
      piece.y += 1;
      distance += 1;
    }
    this.stats.score += distance * 2;
    piece.lastAction = "drop";
    const landedCells = this.cells(piece);
    this.emitEvent({
      type: "hardDrop",
      hand,
      at: now,
      fromY,
      distance,
      cells: landedCells
    });
    if (this.collision(piece, 0, 1) === "piece") {
      piece.lastGravity = now;
      piece.lockStarted = null;
      this.emitEvent({
        type: "clink",
        hand,
        at: now,
        contactPoints: this.findPieceContacts(piece, 0, 1)
      });
      return false;
    }
    this.lockPiece(this.hands[hand], now);
    return true;
  }

  hold(hand: Hand, now: number) {
    if (!this.canControl()) return false;
    const state = this.hands[hand];
    if (!state.active || !state.canHold) return false;
    const current = state.active.type;
    const swapped = state.hold;
    state.hold = current;
    state.active = null;
    const spawned = this.spawnPiece(state, now, swapped ?? undefined);
    state.canHold = false;
    this.emitEvent({ type: "hold", hand, at: now });
    this.stateVersion += 1;
    return spawned;
  }

  private canControl() {
    return this.phase === "playing" || this.phase === "title";
  }

  private isTSpin(piece: ActivePiece) {
    if (piece.type !== "T" || piece.lastAction !== "rotate") return false;
    const centerX = piece.x + 1;
    const centerY = piece.y + 1;
    const corners = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1]
    ];
    let occupied = 0;
    for (const [dx, dy] of corners) {
      const x = centerX + dx;
      const y = centerY + dy;
      const bounds = this.boardBounds();
      if (x < bounds.min || x > bounds.max || y < 0 || y >= this.rows || this.board[y][x]) occupied += 1;
    }
    return occupied >= 3;
  }

  private lockPiece(hand: HandState, now: number) {
    const piece = hand.active;
    if (!piece) return;
    const tSpin = this.isTSpin(piece);
    const cells = this.cells(piece);
    if (cells.some((cell) => cell.y < HIDDEN_ROWS)) {
      this.finish("over", now, hand.hand);
      return;
    }
    for (const cell of cells) this.board[cell.y][cell.x] = { id: ++this.cellId, hand: hand.hand, lockedAt: now };
    hand.active = null;
    hand.locks += 1;
    hand.lastLockAt = now;
    const lockedCentroid = centroidOf(cells);
    this.lastLockCentroid[hand.hand] = lockedCentroid;

    const other = this.hands[otherHand(hand.hand)];
    const synced = now - other.lastLockAt <= SYNC_WINDOW;
    if (synced) {
      this.teamSyncs += 1;
      hand.syncs += 1;
    }
    this.emitEvent({ type: "lock", hand: hand.hand, at: now, cells, tSpin });

    const clearedRows: number[] = [];
    const clearedRowDetails: ClearedRowInfo[] = [];
    this.board.forEach((row, y) => {
      if (row.every(Boolean)) {
        clearedRows.push(y);
        clearedRowDetails.push({
          y,
          cells: row.map((cell, x) => ({ x, hand: cell!.hand }))
        });
      }
    });
    const count = clearedRows.length;
    if (count) {
      this.clearEffects.push({ rows: clearedRows, startedAt: now });
      this.board = this.board.filter((_, y) => !clearedRows.includes(y));
      this.board.unshift(...Array.from({ length: count }, () => Array<Cell>(this.width).fill(null)));
      this.reseatOther(hand.hand, clearedRows, now);
    }

    const normalScores = [0, 100, 300, 500, 800];
    const tSpinScores = [400, 800, 1200, 1600, 1600];
    const difficult = count === 4 || tSpin;
    const wasBackToBack = this.stats.backToBack;
    const isB2B = difficult && wasBackToBack;
    let points = (tSpin ? tSpinScores[count] : normalScores[count]) * this.stats.level;
    if (isB2B) points = Math.floor(points * 1.5);
    if (count) {
      this.stats.combo += 1;
      if (this.stats.combo > this.maxCombo) this.maxCombo = this.stats.combo;
      if (this.stats.combo > 0) points += 50 * this.stats.combo * this.stats.level;
      this.stats.backToBack = difficult;
    } else {
      this.stats.combo = -1;
    }
    const perfectClear = count > 0 && this.board.every((row) => row.every((cell) => cell === null));
    if (perfectClear) {
      points += [0, 1000, 2000, 3000, 4000][count] * this.stats.level;
    }
    if (synced) points += 250 * this.stats.level;
    this.stats.score += points;
    this.stats.lines += count;
    const previousLevel = this.stats.level;
    this.stats.level = Math.floor(this.stats.lines / LINES_PER_LEVEL) + 1;

    const names = ["", "SINGLE", "DOUBLE", "TRIPLE", "TETRIS"];
    const tSpinNames = ["T-SPIN", "T-SPIN SINGLE", "T-SPIN DOUBLE", "T-SPIN TRIPLE", "T-SPIN"];
    let text = tSpin ? tSpinNames[count] : names[count];
    if (isB2B && text) text = `B2B ${text}`;
    if (synced) {
      text = count ? `SYNC ${text}` : "DUO SYNC";
    }
    if (perfectClear) text = "PERFECT CLEAR";

    const detailParts: string[] = [];
    if (this.stats.combo > 0) detailParts.push(`COMBO ×${this.stats.combo + 1}`);
    if (points > 0) detailParts.push(`+${points.toLocaleString()}`);
    const detail = detailParts.join(" · ");

    if (count || synced || tSpin) {
      this.emitEvent({
        type: "clear",
        hand: hand.hand,
        at: now,
        text,
        detail,
        lines: count,
        score: points,
        combo: Math.max(0, this.stats.combo),
        b2b: isB2B,
        tSpin,
        perfectClear,
        synced,
        cells,
        clearedRows: clearedRowDetails
      });
    }
    if (synced) {
      const otherCentroid = this.lastLockCentroid[otherHand(hand.hand)] ?? lockedCentroid;
      const syncPoints: [GridPoint, GridPoint] =
        hand.hand === "left" ? [lockedCentroid, otherCentroid] : [otherCentroid, lockedCentroid];
      this.emitEvent({
        type: "sync",
        hand: hand.hand,
        at: now,
        syncPoints,
        lines: count,
        score: points
      });
    }
    if (this.stats.level > previousLevel) {
      this.emitEvent({
        type: "level",
        hand: hand.hand,
        at: now,
        text: `LEVEL ${this.stats.level}`,
        detail: this.mode === "marathon" ? "SPEED UP" : ""
      });
      const threshold = ["marathon", "sprint", "ultra"].includes(this.mode) ? 3 : this.mode === "constant" ? 5 : Infinity;
      if (!this.randomSides && this.stats.level >= threshold) {
        this.randomSides = true;
        this.emitEvent({
          type: "randomSides",
          hand: hand.hand,
          at: now,
          text: "RANDOM LANES",
          detail: "CROSS-SIDE SPAWNS ACTIVE"
        });
      }
    }

    this.stateVersion += 1;

    if (this.mode === "sprint" && this.stats.lines >= SPRINT_LINES) {
      this.stats.sprintFinishedAt = now;
      this.stats.elapsed = now - this.stats.startedAt;
      this.finish("victory", now);
      return;
    }
    if (!this.spawnPiece(hand, now) && this.phase === "title") this.demo(now);
  }

  private reseatOther(lockingHand: Hand, clearedRows: number[], now: number) {
    const other = this.hands[otherHand(lockingHand)].active;
    if (!other) return;
    const lowest = Math.max(...this.cells(other).map((cell) => cell.y));
    const shift = clearedRows.filter((row) => row > lowest).length;
    other.y = Math.min(this.rows - 1, other.y + shift);
    let attempts = 0;
    while (this.collision(other) && attempts < this.rows) {
      other.y -= 1;
      attempts += 1;
    }
    if (this.collision(other)) {
      this.finish("over", now, other.hand);
      return;
    }
    other.lockStarted = null;
  }

  private finish(phase: "over" | "victory", now: number, _hand?: Hand) {
    if (this.phase === "title") {
      this.demo(now);
      return;
    }
    if (phase === "over" && this.mode === "zen") {
      const stats = this.stats;
      const randomSides = this.randomSides;
      const teamSyncs = this.teamSyncs;
      const maxCombo = this.maxCombo;
      this.resetModel("playing", now);
      this.stats = stats;
      this.teamSyncs = teamSyncs;
      this.maxCombo = maxCombo;
      if (randomSides) {
        this.randomSides = true;
        for (const hand of Object.values(this.hands)) this.spawnPiece(hand, now);
      }
      this.emitEvent({ type: "level", at: now, text: "ZEN RESET", detail: "BOARD SWEPT" });
      this.stateVersion += 1;
      return;
    }
    this.phase = phase;
    this.stats.elapsed = now - this.stats.startedAt;
    this.emitEvent({
      type: phase === "over" ? "gameOver" : "victory",
      at: now,
      text: phase === "over" ? "TOP OUT" : this.mode === "ultra" ? "TIME UP" : "40 LINES",
      detail: ""
    });
    this.stateVersion += 1;
  }

  private updateHand(hand: HandState, now: number) {
    const piece = hand.active;
    if (!piece) return;
    const collision = this.collision(piece, 0, 1);
    if (collision === "piece") {
      piece.lockStarted = null;
      piece.lastGravity = now;
      return;
    }
    if (collision === "board") {
      if (piece.lockStarted === null) piece.lockStarted = now;
      if (now - piece.lockStarted >= LOCK_DELAY) this.lockPiece(hand, now);
      return;
    }
    piece.lockStarted = null;
    if (now - piece.lastGravity >= gravityFor(this.stats.level, this.mode)) {
      piece.y += 1;
      piece.lastGravity = now;
    }
  }

  update(now: number) {
    this.lastNow = now;
    if (this.phase !== "playing" && this.phase !== "title") return;
    if (this.phase === "playing") {
      this.stats.elapsed = now - this.stats.startedAt;
      if (this.mode === "ultra" && this.stats.elapsed >= ULTRA_DURATION) {
        this.finish("victory", this.stats.startedAt + ULTRA_DURATION);
        return;
      }
    }
    this.clearEffects = this.clearEffects.filter((effect) => now - effect.startedAt < 420);
    for (const hand of Object.values(this.hands)) {
      if (this.phase === "title") this.updateAI(hand, now);
      this.updateHand(hand, now);
    }
  }

  private chooseAITarget(hand: HandState) {
    const piece = hand.active;
    if (!piece) return;
    const grid = boardToGrid(this.board, this.width, this.rows);
    const placement = findBestPlacement(grid, this.width, this.rows, piece.type, this.randomSides ? undefined : hand.hand);
    hand.aiTargetX = placement.x;
    hand.aiTargetRotation = placement.rotation;
  }

  private updateAI(hand: HandState, now: number) {
    const piece = hand.active;
    if (!piece || now < hand.aiNextAt) return;
    hand.aiNextAt = now + 78;
    if (piece.rotation !== hand.aiTargetRotation) {
      this.rotate(hand.hand, 1, now);
      return;
    }
    if (piece.x < hand.aiTargetX) {
      if (!this.move(hand.hand, 1, now, true)) this.hardDrop(hand.hand, now);
      return;
    }
    if (piece.x > hand.aiTargetX) {
      if (!this.move(hand.hand, -1, now, true)) this.hardDrop(hand.hand, now);
      return;
    }
    this.hardDrop(hand.hand, now);
  }

  private emitEvent(event: GameEvent) {
    this.events.push(event);
  }

  drainEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }
}
