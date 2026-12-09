import type { Mode, PieceType, Rotation, Settings } from "./types";

export const VISIBLE_ROWS = 20;
export const HIDDEN_ROWS = 4;
export const LINES_PER_LEVEL = 5;
export const LOCK_DELAY = 560;
export const MAX_LOCK_RESETS = 15;
export const CRYSTALLIZE_MS = 280;
export const SYNC_WINDOW = 650;
export const SPRINT_LINES = 40;
export const ULTRA_DURATION = 180_000;

export const SHAPES: Record<PieceType, number[][]> = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
  O: [[1, 1], [1, 1]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]]
};

const rotateCW = (matrix: number[][]) => matrix[0].map((_, x) => matrix.map((row) => row[x]).reverse());

export const ROTATIONS = Object.fromEntries(
  Object.entries(SHAPES).map(([type, matrix]) => {
    const rotations = [matrix];
    for (let index = 0; index < 3; index += 1) rotations.push(rotateCW(rotations[rotations.length - 1]));
    return [type, rotations];
  })
) as Record<PieceType, number[][][]>;

const kicks = (entries: Record<string, [number, number][]>) => entries;

export const JLSTZ_KICKS = kicks({
  "0>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "1>0": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "1>2": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "2>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "2>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "3>2": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "3>0": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "0>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]]
});

export const I_KICKS = kicks({
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]]
});

export const DEFAULT_SETTINGS: Settings = {
  palette: "emerald",
  boardWidth: 10,
  das: 135,
  arr: 32,
  ghost: true,
  guides: true,
  emblems: true,
  recoil: true,
  spaceAction: "left",
  sfxVolume: 0.7,
  muted: false,
  bgm: false
};

export const PALETTES = {
  emerald: {
    name: "MINT / SIGNAL",
    left: "#2EF2A0",
    right: "#FF3B5C",
    leftRgb: [46, 242, 160] as const,
    rightRgb: [255, 59, 92] as const
  },
  lime: {
    name: "VOLT / SOLAR",
    left: "#C6FF2E",
    right: "#FF4924",
    leftRgb: [198, 255, 46] as const,
    rightRgb: [255, 73, 36] as const
  },
  accessible: {
    name: "COBALT / AMBER",
    left: "#28D7FA",
    right: "#FFAE24",
    leftRgb: [40, 215, 250] as const,
    rightRgb: [255, 174, 36] as const
  }
} as const;

export const MODES = ["marathon", "sprint", "ultra", "constant", "simple", "zen"] as const;

export const MODE_LABELS = {
  marathon: "MARATHON",
  sprint: "40L SPRINT",
  ultra: "ULTRA",
  constant: "CONSTANT",
  simple: "SIMPLE",
  zen: "ZEN"
} as const;

export const MODE_OVERVIEWS: Record<Mode, { description: string; rules: [string, string, string] }> = {
  marathon: {
    description: "Endless high-score run. Gravity climbs every 5 lines, and both hands share random spawn lanes from level 3.",
    rules: ["Endless score chase", "Accelerates every 5L", "Random lanes · Lv 3"]
  },
  sprint: {
    description: "Clear 40 lines as fast as both hands can lock. Constant gravity with random spawn lanes from level 3.",
    rules: ["Clear 40 lines", "Fixed gravity", "Random lanes · Lv 3"]
  },
  ultra: {
    description: "Three minutes on the clock. Chain T-Spins, Tetrises, and Duo Syncs for the highest total before time expires.",
    rules: ["3:00 score attack", "Fixed gravity", "Random lanes · Lv 3"]
  },
  constant: {
    description: "Endless endurance at a steady fall speed. Random spawn lanes activate at level 5.",
    rules: ["Endless endurance", "Steady pace", "Random lanes · Lv 5"]
  },
  simple: {
    description: "Clean training run. Fixed fall speed and dedicated left/right spawn lanes for building two-hand muscle memory.",
    rules: ["Pure practice", "Steady pace", "Dedicated lanes"]
  },
  zen: {
    description: "Zero-pressure endless flow. Topping out sweeps the board clean while preserving your score and progress.",
    rules: ["No game over", "Steady pace", "Auto-clear at top"]
  }
};

export const PIECE_EMBLEMS: Record<PieceType, string> = {
  I: "I",
  J: "J",
  L: "L",
  O: "O",
  S: "S",
  T: "T",
  Z: "Z"
};

export function gravityFor(level: number, mode: Mode) {
  if (mode !== "marathon") return 840;
  const progress = Math.min(19, Math.max(0, level - 1)) / 19;
  return 720 * Math.pow(30 / 720, progress);
}

export function matrixFor(type: PieceType, rotation: Rotation) {
  return ROTATIONS[type][rotation];
}
