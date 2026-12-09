export type Hand = "left" | "right";
export type Side = Hand;
export type PieceType = "I" | "J" | "L" | "O" | "S" | "T" | "Z";
export type Rotation = 0 | 1 | 2 | 3;
export type Mode = "marathon" | "sprint" | "ultra" | "constant" | "simple" | "zen";
export type Phase = "title" | "playing" | "paused" | "over" | "victory";
export type PaletteName = "emerald" | "lime" | "accessible";
export type SpaceAction = "left" | "both" | "off";
export type GameEventType =
  | "move"
  | "bump"
  | "rotate"
  | "softDrop"
  | "hardDrop"
  | "clink"
  | "lock"
  | "hold"
  | "clear"
  | "sync"
  | "level"
  | "randomSides"
  | "gameOver"
  | "victory";

export interface GridPoint {
  x: number;
  y: number;
}

export interface ClearedRowInfo {
  y: number;
  cells: { x: number; hand: Hand }[];
}

export interface ActivePiece {
  id: number;
  hand: Hand;
  side: Side;
  type: PieceType;
  rotation: Rotation;
  x: number;
  y: number;
  lastGravity: number;
  lockStarted: number | null;
  lockResets: number;
  lastAction: "spawn" | "move" | "rotate" | "drop";
  rotationKick: number;
}

export interface LockedCell {
  id: number;
  hand: Hand;
  lockedAt: number;
}

export interface HandState {
  hand: Hand;
  bag: PieceType[];
  queue: PieceType[];
  active: ActivePiece | null;
  hold: PieceType | null;
  canHold: boolean;
  locks: number;
  syncs: number;
  lastLockAt: number;
  aiNextAt: number;
  aiTargetX: number;
  aiTargetRotation: Rotation;
}

export interface Settings {
  palette: PaletteName;
  boardWidth: 10;
  das: number;
  arr: number;
  ghost: boolean;
  guides: boolean;
  emblems: boolean;
  recoil: boolean;
  spaceAction: SpaceAction;
  sfxVolume: number;
  muted: boolean;
  bgm: boolean;
}

export interface Stats {
  score: number;
  lines: number;
  level: number;
  combo: number;
  backToBack: boolean;
  startedAt: number;
  elapsed: number;
  sprintFinishedAt: number | null;
}

export interface GameEvent {
  type: GameEventType;
  hand?: Hand;
  text?: string;
  detail?: string;
  lines?: number;
  score?: number;
  at: number;
  cells?: GridPoint[];
  fromY?: number;
  distance?: number;
  clearedRows?: ClearedRowInfo[];
  combo?: number;
  b2b?: boolean;
  tSpin?: boolean;
  perfectClear?: boolean;
  synced?: boolean;
  syncPoints?: [GridPoint, GridPoint];
  wallDirection?: -1 | 1;
  contactPoints?: GridPoint[];
}

export interface SyncWindowState {
  hand: Hand;
  remaining: number;
  progress: number;
}

export interface EngineSnapshot {
  phase: Phase;
  mode: Mode;
  score: number;
  lines: number;
  level: number;
  elapsed: number;
  randomSides: boolean;
  leftLocks: number;
  rightLocks: number;
  syncs: number;
  combo?: number;
  backToBack?: boolean;
  maxCombo?: number;
  danger?: number;
  piecesPerSecond?: number;
  syncWindow?: SyncWindowState | null;
}

export interface ModeRecord {
  bestScore: number;
  bestLines: number;
  sprintBest: number | null;
}

export interface StoredRecords {
  bestScore: number;
  sprintBest: number | null;
  modes: Record<Mode, ModeRecord>;
}

export interface SavedRun {
  version: 1;
  savedAt: number;
  mode: Mode;
  boardWidth: 10 | 12;
  stats: Stats;
  board: (LockedCell | null)[][];
  hands: Record<Hand, HandState>;
  randomSides: boolean;
  teamSyncs: number;
}

export interface ClearEffect {
  rows: number[];
  startedAt: number;
}
