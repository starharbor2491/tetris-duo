import type { HandState, Rotation } from "../game/types";
import { Keycap } from "./Keycap";
import { PiecePreview } from "./PiecePreview";

export function PlayerPanel({
  state,
  pressed,
  syncReady,
  nextRotation = 0,
  onPress,
  onRelease
}: {
  state: HandState;
  pressed: Set<string>;
  syncReady: boolean;
  nextRotation?: Rotation;
  onPress: (code: string) => void;
  onRelease: (code: string) => void;
}) {
  const hand = state.hand;
  const isLeft = hand === "left";
  const key = (code: string, label: string, wide = false) => (
    <Keycap
      key={code}
      code={code}
      label={label}
      hand={hand}
      pressed={pressed.has(code)}
      onPress={onPress}
      onRelease={onRelease}
      wide={wide}
    />
  );

  return (
    <aside className={`hand-module hand-module-${hand}`} aria-label={isLeft ? "Left hand deck" : "Right hand deck"}>
      <header className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2.5">
          <span
            className="h-7 w-[3px] rounded-full"
            style={{ background: `var(--${hand})` }}
            aria-hidden="true"
          />
          <div>
            <h2 className="font-display text-[16px] font-bold leading-none tracking-[-0.02em] text-zinc-100">
              {isLeft ? "LEFT" : "RIGHT"}
            </h2>
            <div className="mt-1 font-mono text-[10px] font-medium tracking-[0.06em] text-zinc-400">
              {isLeft ? "WASD" : "ARROWS"}
            </div>
          </div>
        </div>
        {syncReady ? (
          <span
            className="rounded px-2 py-1 font-mono text-[10px] font-bold tracking-[0.06em] text-zinc-950"
            style={{ background: `var(--${hand})` }}
          >
            SYNC
          </span>
        ) : (
          <div className="text-right leading-none">
            <div className="font-mono text-[12px] font-semibold tabular-nums text-zinc-200">
              {state.locks.toString().padStart(2, "0")}
            </div>
            <div className="mt-1 font-mono text-[9px] tracking-[0.08em] text-zinc-400">LOCKS</div>
          </div>
        )}
      </header>

      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="section-label">HOLD</span>
          <span className="font-mono text-[10px] text-zinc-400">{isLeft ? "E" : "\\"}</span>
        </div>
        <div className="recessed-chamber">
          <PiecePreview type={state.hold} hand={hand} size="md" monochrome={!state.canHold} />
        </div>
      </section>

      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="section-label">NEXT</span>
          <span className="font-mono text-[10px] text-zinc-400">×4</span>
        </div>
        <div className="recessed-chamber mb-1.5">
          <PiecePreview type={state.queue[0] ?? null} hand={hand} rotation={nextRotation} size="lg" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {state.queue.slice(1, 4).map((type, idx) => (
            <div key={`${type}-${idx}`} className="recessed-chamber opacity-80">
              <PiecePreview type={type} hand={hand} size="sm" />
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-white/[0.08] pt-3">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="section-label">KEYS</span>
          <span className="font-mono text-[10px] text-zinc-400">
            {isLeft ? "Q ↺ · W ↻" : "/ ↺ · ↑ ↻"}
          </span>
        </div>
        {isLeft ? (
          <div className="flex flex-col gap-2">
            <div className="flex justify-center gap-1.5">
              {key("KeyQ", "Q")}
              {key("KeyW", "W")}
              {key("KeyE", "E")}
            </div>
            <div className="flex justify-center gap-1.5">
              {key("KeyA", "A")}
              {key("KeyS", "S")}
              {key("KeyD", "D")}
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[10px] text-zinc-400">HARD DROP</span>
              {key("Space", "SPACE", true)}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex justify-center gap-1.5">
              {key("Slash", "/")}
              {key("ArrowUp", "↑")}
              {key("Backslash", "\\")}
            </div>
            <div className="flex justify-center gap-1.5">
              {key("ArrowLeft", "←")}
              {key("ArrowDown", "↓")}
              {key("ArrowRight", "→")}
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[10px] text-zinc-400">HARD DROP</span>
              {key("Enter", "ENTER", true)}
            </div>
          </div>
        )}
      </section>
    </aside>
  );
}
