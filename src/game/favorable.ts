import { HIDDEN_ROWS, matrixFor } from "./constants";
import type { GridPoint, Hand, LockedCell, PieceType, Rotation } from "./types";

export interface PieceBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  cells: GridPoint[];
}

export interface PlacementResult {
  type: PieceType;
  rotation: Rotation;
  x: number;
  y: number;
  score: number;
  clears: number;
  newHoles: number;
}

const ALL_PIECES: PieceType[] = ["I", "J", "L", "O", "S", "T", "Z"];

const UNIQUE_ROTATIONS: Record<PieceType, Rotation[]> = {
  O: [0],
  I: [0, 1],
  S: [0, 1],
  Z: [0, 1],
  J: [0, 1, 2, 3],
  L: [0, 1, 2, 3],
  T: [0, 1, 2, 3]
};

const BOUNDS_CACHE: Record<PieceType, PieceBounds[]> = Object.fromEntries(
  ALL_PIECES.map((type) => [
    type,
    ([0, 1, 2, 3] as Rotation[]).map((rotation) => {
      const matrix = matrixFor(type, rotation);
      const cells: GridPoint[] = [];
      let minX = 99;
      let maxX = -99;
      let minY = 99;
      let maxY = -99;
      for (let y = 0; y < matrix.length; y += 1) {
        for (let x = 0; x < matrix[y].length; x += 1) {
          if (!matrix[y][x]) continue;
          cells.push({ x, y });
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      return {
        minX,
        maxX,
        minY,
        maxY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
        cells
      };
    })
  ])
) as Record<PieceType, PieceBounds[]>;

export function pieceBounds(type: PieceType, rotation: Rotation): PieceBounds {
  return BOUNDS_CACHE[type][rotation];
}

export function boardToGrid(board: (LockedCell | null)[][], width: number, rows: number): Uint8Array {
  const grid = new Uint8Array(rows * width);
  for (let y = 0; y < rows; y += 1) {
    const row = board[y];
    const rowOffset = y * width;
    for (let x = 0; x < width; x += 1) {
      if (row[x]) grid[rowOffset + x] = 1;
    }
  }
  return grid;
}

function measureGrid(grid: Uint8Array, width: number, rows: number) {
  let holes = 0;
  let coveredHoles = 0;
  let aggregateHeight = 0;
  let maxHeight = 0;
  const heights = new Int16Array(width);

  for (let x = 0; x < width; x += 1) {
    let seenBlock = false;
    let colHeight = 0;
    let colHoles = 0;
    for (let y = 0; y < rows; y += 1) {
      if (grid[y * width + x]) {
        if (!seenBlock) {
          seenBlock = true;
          colHeight = rows - y;
        }
      } else if (seenBlock) {
        colHoles += 1;
      }
    }
    if (colHoles > 0) {
      // Count blocks burying the highest hole in this column
      let blocksAbove = 0;
      for (let y = rows - colHeight; y < rows; y += 1) {
        if (grid[y * width + x]) blocksAbove += 1;
        else break;
      }
      coveredHoles += blocksAbove;
    }
    heights[x] = colHeight;
    holes += colHoles;
    aggregateHeight += colHeight;
    if (colHeight > maxHeight) maxHeight = colHeight;
  }

  let bumpiness = 0;
  for (let x = 0; x < width - 1; x += 1) {
    bumpiness += Math.abs(heights[x] - heights[x + 1]);
  }

  let awkwardWells = 0;
  let wellCount = 0;
  for (let x = 0; x < width; x += 1) {
    const leftH = x === 0 ? 99 : heights[x - 1];
    const rightH = x === width - 1 ? 99 : heights[x + 1];
    const depth = Math.min(leftH, rightH) - heights[x];
    if (depth >= 3) {
      wellCount += 1;
      const isEdgeWell = x === 0 || x === width - 1;
      // One clean edge well is great for Tetrises; interior or multiple deep wells are awkward
      if (!isEdgeWell || wellCount > 1) {
        awkwardWells += depth - 2;
      }
    }
  }

  return { heights, holes, coveredHoles, aggregateHeight, maxHeight, bumpiness, awkwardWells };
}

function collidesAt(
  grid: Uint8Array,
  width: number,
  rows: number,
  cells: GridPoint[],
  x: number,
  y: number
): boolean {
  for (let i = 0; i < cells.length; i += 1) {
    const cx = x + cells[i].x;
    const cy = y + cells[i].y;
    if (cx < 0 || cx >= width || cy < 0 || cy >= rows) return true;
    if (grid[cy * width + cx]) return true;
  }
  return false;
}

function dropYOnGrid(
  grid: Uint8Array,
  width: number,
  rows: number,
  bounds: PieceBounds,
  x: number
): number | null {
  let y = HIDDEN_ROWS - bounds.minY;
  while (y >= 0 && collidesAt(grid, width, rows, bounds.cells, x, y)) {
    y -= 1;
  }
  if (y < 0) return null;
  while (!collidesAt(grid, width, rows, bounds.cells, x, y + 1)) {
    y += 1;
  }
  // Reject lock-out placements above the visible ceiling
  for (let i = 0; i < bounds.cells.length; i += 1) {
    if (y + bounds.cells[i].y < HIDDEN_ROWS) return null;
  }
  return y;
}

function applyPlacementToGrid(
  grid: Uint8Array,
  width: number,
  rows: number,
  cells: GridPoint[],
  x: number,
  y: number
): { nextGrid: Uint8Array; clears: number; contactEdges: number } {
  let contactEdges = 0;
  for (let i = 0; i < cells.length; i += 1) {
    const cx = x + cells[i].x;
    const cy = y + cells[i].y;
    // Floor & walls count as flush support
    if (cy === rows - 1 || grid[(cy + 1) * width + cx]) contactEdges += 1;
    if (cx === 0 || grid[cy * width + (cx - 1)]) contactEdges += 1;
    if (cx === width - 1 || grid[cy * width + (cx + 1)]) contactEdges += 1;
    if (cy > 0 && grid[(cy - 1) * width + cx]) contactEdges += 1;
  }

  const stamped = new Uint8Array(grid);
  for (let i = 0; i < cells.length; i += 1) {
    stamped[(y + cells[i].y) * width + (x + cells[i].x)] = 1;
  }

  // Collapse cleared rows cleanly
  const nextGrid = new Uint8Array(rows * width);
  let writeRow = rows - 1;
  let clears = 0;
  for (let row = rows - 1; row >= 0; row -= 1) {
    let full = true;
    const offset = row * width;
    for (let col = 0; col < width; col += 1) {
      if (!stamped[offset + col]) {
        full = false;
        break;
      }
    }
    if (full) {
      clears += 1;
    } else {
      nextGrid.set(stamped.subarray(offset, offset + width), writeRow * width);
      writeRow -= 1;
    }
  }

  return { nextGrid, clears, contactEdges };
}

export function findBestPlacement(
  grid: Uint8Array,
  width: number,
  rows: number,
  type: PieceType,
  preferredHalf?: Hand
): PlacementResult {
  const base = measureGrid(grid, width, rows);
  const dangerScale = base.maxHeight >= 11 ? 1 + (base.maxHeight - 10) * 0.22 : 1;
  const clearWeights = [0, 18, 44, 82, 160];

  let best: PlacementResult | null = null;
  const rotations = UNIQUE_ROTATIONS[type];

  for (let rIdx = 0; rIdx < rotations.length; rIdx += 1) {
    const rotation = rotations[rIdx];
    const bounds = pieceBounds(type, rotation);
    const minX = -bounds.minX;
    const maxX = width - 1 - bounds.maxX;

    for (let x = minX; x <= maxX; x += 1) {
      const y = dropYOnGrid(grid, width, rows, bounds, x);
      if (y === null) continue;

      const { nextGrid, clears, contactEdges } = applyPlacementToGrid(grid, width, rows, bounds.cells, x, y);
      const after = measureGrid(nextGrid, width, rows);
      const newHoles = Math.max(0, after.holes - base.holes);
      const holesFixed = Math.max(0, base.holes - after.holes);
      const perfectClear = clears > 0 && after.aggregateHeight === 0;
      const landingHeight = rows - (y + (bounds.minY + bounds.maxY) * 0.5);

      let score =
        clearWeights[Math.min(4, clears)] * dangerScale +
        (perfectClear ? 240 : 0) +
        holesFixed * 14 -
        newHoles * 20 -
        after.holes * 4.5 -
        after.coveredHoles * 2.2 -
        after.bumpiness * 0.72 -
        after.aggregateHeight * (0.24 * dangerScale) -
        after.maxHeight * (0.45 * dangerScale) -
        after.awkwardWells * 1.8 -
        landingHeight * 0.42 +
        contactEdges * 1.85;

      // Keep pieces natural and ergonomic for their hand's lane when dedicated lanes are active
      if (preferredHalf) {
        const centerX = x + (bounds.minX + bounds.maxX) * 0.5;
        const inLane = preferredHalf === "left" ? centerX <= width * 0.52 : centerX >= width * 0.48;
        if (inLane) score += 1.6;
      }

      // Gentle canonical preference so symmetric/empty-board fits prefer standard flat orientation (rot 0)
      score -= rotation * 0.05;

      if (!best || score > best.score) {
        best = { type, rotation, x, y, score, clears, newHoles };
      }
    }
  }

  return (
    best ?? {
      type,
      rotation: 0,
      x: Math.floor((width - pieceBounds(type, 0).width) / 2) - pieceBounds(type, 0).minX,
      y: HIDDEN_ROWS - pieceBounds(type, 0).minY,
      score: -9999,
      clears: 0,
      newHoles: 0
    }
  );
}

export function chooseFavorableOrientation(
  board: (LockedCell | null)[][],
  width: number,
  rows: number,
  type: PieceType,
  preferredHalf?: Hand
): Rotation {
  const grid = boardToGrid(board, width, rows);
  return findBestPlacement(grid, width, rows, type, preferredHalf).rotation;
}

export function chooseFavorableType(
  board: (LockedCell | null)[][],
  width: number,
  rows: number,
  bag: PieceType[],
  queue: PieceType[],
  preferredHalf?: Hand
): PieceType {
  // Forward-simulate existing queued pieces so the next drawn block harmonizes with upcoming drops
  let simGrid = boardToGrid(board, width, rows);
  for (let i = 0; i < queue.length; i += 1) {
    const qType = queue[i];
    const placement = findBestPlacement(simGrid, width, rows, qType, preferredHalf);
    if (placement.score > -9000) {
      const bounds = pieceBounds(qType, placement.rotation);
      simGrid = applyPlacementToGrid(simGrid, width, rows, bounds.cells, placement.x, placement.y).nextGrid;
    }
  }

  const candidates = [...new Set(bag)];
  const lastQueued = queue.length > 0 ? queue[queue.length - 1] : null;
  const secondLast = queue.length > 1 ? queue[queue.length - 2] : null;

  let bestType = candidates[0] ?? "I";
  let bestScore = -Infinity;

  for (let i = 0; i < candidates.length; i += 1) {
    const type = candidates[i];
    const result = findBestPlacement(simGrid, width, rows, type, preferredHalf);
    let score = result.score;

    // Preserve natural Tetris rhythm: avoid consecutive duplicates unless clearing 2+ lines
    if (type === lastQueued && result.clears < 2) score -= 5.2;
    if (type === lastQueued && type === secondLast && result.clears < 3) score -= 12;

    // Slight natural tie-breaker among equally clean options on an open board
    score += Math.random() * 0.35;

    if (score > bestScore) {
      bestScore = score;
      bestType = type;
    }
  }

  return bestType;
}
