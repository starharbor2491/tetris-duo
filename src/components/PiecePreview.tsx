import { matrixFor } from "../game/constants";
import type { Hand, PieceType, Rotation } from "../game/types";

export function PiecePreview({
  type,
  hand,
  rotation = 0,
  size = "md",
  monochrome = false
}: {
  type: PieceType | null;
  hand: Hand;
  rotation?: Rotation;
  size?: "lg" | "md" | "sm";
  monochrome?: boolean;
}) {
  const heightClass = size === "lg" ? "h-[58px]" : size === "md" ? "h-[44px]" : "h-[34px]";
  const maxBoxHeight = size === "lg" ? 48 : size === "md" ? 36 : 26;
  if (!type) {
    return (
      <div className={`grid ${heightClass} place-items-center font-mono text-[10px] font-medium tracking-[0.14em] text-zinc-600`}>
        EMPTY
      </div>
    );
  }

  const matrix = matrixFor(type, rotation);
  const cells: { x: number; y: number }[] = [];
  matrix.forEach((row, y) =>
    row.forEach((value, x) => {
      if (value) cells.push({ x, y });
    })
  );
  const minX = Math.min(...cells.map((cell) => cell.x));
  const maxX = Math.max(...cells.map((cell) => cell.x));
  const minY = Math.min(...cells.map((cell) => cell.y));
  const maxY = Math.max(...cells.map((cell) => cell.y));
  const cols = maxX - minX + 1;
  const rows = maxY - minY + 1;
  const baseCellPx = size === "lg" ? 14 : size === "md" ? 11 : 9;
  const cellPx = Math.max(6, Math.min(baseCellPx, Math.floor((maxBoxHeight - (rows - 1) * 2) / rows)));

  return (
    <div className={`grid ${heightClass} place-items-center`} aria-label={`${type} tetromino`}>
      <div
        className="grid gap-[2px]"
        style={{
          gridTemplateColumns: `repeat(${cols}, ${cellPx}px)`,
          gridTemplateRows: `repeat(${rows}, ${cellPx}px)`
        }}
      >
        {Array.from({ length: cols * rows }, (_, index) => {
          const x = (index % cols) + minX;
          const y = Math.floor(index / cols) + minY;
          const filled = cells.some((cell) => cell.x === x && cell.y === y);
          return (
            <span
              key={index}
              className="rounded-[2px]"
              style={
                filled
                  ? {
                      background: monochrome
                        ? "linear-gradient(155deg, #8b919a 0%, #565c64 60%, #3a3f46 100%)"
                        : `linear-gradient(155deg, color-mix(in srgb, var(--${hand}) 58%, #ffffff) 0%, var(--${hand}) 42%, color-mix(in srgb, var(--${hand}) 55%, #000000) 100%)`,
                      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.42), inset 0 -1px 0 rgba(0,0,0,0.45)"
                    }
                  : undefined
              }
            />
          );
        })}
      </div>
    </div>
  );
}
