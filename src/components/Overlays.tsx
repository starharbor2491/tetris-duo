import { Play, RotateCcw } from "lucide-react";
import { MODE_LABELS, MODE_OVERVIEWS } from "../game/constants";
import type { EngineSnapshot, Mode, StoredRecords } from "../game/types";

export function TitleOverlay({
  mode,
  start
}: {
  mode: Mode;
  start: () => void;
}) {
  const overview = MODE_OVERVIEWS[mode];
  return (
    <div className="board-overlay">
      <div className="overlay-card">
        <div className="mb-2 font-mono text-[11px] font-semibold tracking-[0.14em] text-zinc-400">
          DUAL-HAND TETRIS
        </div>
        <h2 className="font-display text-[36px] font-extrabold leading-[0.98] tracking-[-0.03em] text-zinc-50">
          {MODE_LABELS[mode]}
        </h2>
        <p className="mx-auto mt-3 max-w-[290px] text-[13px] leading-[1.5] text-zinc-300">
          {overview.description}
        </p>

        <div className="my-5 grid grid-cols-3 divide-x divide-white/10 border-y border-white/10 py-3">
          {overview.rules.map((rule, index) => (
            <div key={rule} className="px-2">
              <div className="mb-1 font-mono text-[10px] font-semibold tracking-[0.08em] text-zinc-500">
                {["GOAL", "PACE", "LANES"][index]}
              </div>
              <div className="text-[11px] font-medium leading-[1.3] text-zinc-200">{rule}</div>
            </div>
          ))}
        </div>

        <button
          id="start-game-btn"
          type="button"
          className="primary-btn w-full"
          onClick={start}
        >
          <Play size={15} fill="currentColor" />
          PLAY {MODE_LABELS[mode]}
        </button>

        <div className="mt-4 flex items-center justify-center gap-3 font-mono text-[11px] font-medium">
          <span className="flex items-center gap-1.5 text-zinc-300">
            <span className="h-2 w-2 rounded-[2px]" style={{ background: "var(--left)" }} />
            WASD
          </span>
          <span className="text-zinc-600">+</span>
          <span className="flex items-center gap-1.5 text-zinc-300">
            <span className="h-2 w-2 rounded-[2px]" style={{ background: "var(--right)" }} />
            ARROWS
          </span>
        </div>
        <div className="mt-1.5 font-mono text-[10px] tracking-[0.08em] text-zinc-400">
          PRESS ENTER OR SPACE
        </div>
      </div>
    </div>
  );
}

export function PauseOverlay({ resume, restart }: { resume: () => void; restart: () => void }) {
  return (
    <div className="board-overlay">
      <div className="overlay-card">
        <div className="mb-1.5 font-mono text-[11px] font-semibold tracking-[0.14em] text-zinc-400">
          RUN SAVED
        </div>
        <h2 className="font-display text-[36px] font-extrabold leading-none tracking-[-0.03em] text-zinc-50">
          PAUSED
        </h2>
        <div className="mt-6 flex flex-col gap-2.5">
          <button id="resume-game-btn" type="button" className="primary-btn w-full" onClick={resume}>
            <Play size={15} fill="currentColor" />
            RESUME
          </button>
          <button id="restart-paused-btn" type="button" className="secondary-btn w-full" onClick={restart}>
            <RotateCcw size={13} />
            RESTART
          </button>
        </div>
        <div className="mt-4 font-mono text-[10px] tracking-[0.08em] text-zinc-400">
          P / ESC RESUME · R RESTART
        </div>
      </div>
    </div>
  );
}

export function ResultOverlay({
  snapshot,
  records,
  start
}: {
  snapshot: EngineSnapshot;
  records: StoredRecords;
  start: () => void;
}) {
  const victory = snapshot.phase === "victory";
  const sprint = snapshot.mode === "sprint";
  const ultra = snapshot.mode === "ultra";
  const modeRecord = records.modes[snapshot.mode];
  const isNewRecord =
    sprint && victory
      ? modeRecord.sprintBest !== null && snapshot.elapsed <= modeRecord.sprintBest
      : snapshot.score > 0 && snapshot.score >= modeRecord.bestScore;

  const pps = snapshot.piecesPerSecond ? snapshot.piecesPerSecond.toFixed(2) : "0.00";
  const maxCombo = snapshot.maxCombo ?? 0;

  return (
    <div className="board-overlay">
      <div className="overlay-card">
        <div className="mb-1.5 flex items-center justify-center gap-2 font-mono text-[11px] font-semibold tracking-[0.14em] text-zinc-400">
          <span>{MODE_LABELS[snapshot.mode]}</span>
          {isNewRecord && (
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-bold text-zinc-950"
              style={{ background: "var(--left)" }}
            >
              NEW BEST
            </span>
          )}
        </div>
        <h2 className="font-display text-[34px] font-extrabold leading-none tracking-[-0.03em] text-zinc-50">
          {victory ? (ultra ? "TIME UP" : "40L CLEARED") : "GAME OVER"}
        </h2>

        <div className="mt-4 font-mono text-[32px] font-bold tabular-nums leading-none tracking-[-0.03em] text-zinc-50">
          {victory && sprint ? formatTime(snapshot.elapsed) : snapshot.score.toLocaleString()}
        </div>
        <div className="mt-1.5 font-mono text-[11px] text-zinc-400">
          {victory && sprint
            ? `BEST ${modeRecord.sprintBest !== null ? formatTime(modeRecord.sprintBest) : "—"} · ${snapshot.score.toLocaleString()} PTS`
            : `${snapshot.lines} LINES · LVL ${snapshot.level}`}
        </div>

        <div className="my-5 grid grid-cols-3 gap-1.5 font-mono">
          <ResultStat label="LEFT" value={snapshot.leftLocks.toString()} color="var(--left)" />
          <ResultStat label="SYNCS" value={snapshot.syncs.toString()} />
          <ResultStat label="RIGHT" value={snapshot.rightLocks.toString()} color="var(--right)" />
          <ResultStat label="MAX COMBO" value={maxCombo > 0 ? `×${maxCombo + 1}` : "—"} />
          <ResultStat label="PPS" value={pps} />
          <ResultStat label="TIME" value={formatShortTime(snapshot.elapsed)} />
        </div>

        <button id="play-again-btn" type="button" className="primary-btn w-full" onClick={start}>
          <RotateCcw size={15} />
          PLAY AGAIN
        </button>
      </div>
    </div>
  );
}

function ResultStat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded-md border border-white/[0.08] bg-[#0d0d10] px-2 py-2">
      <div className="text-[15px] font-bold tabular-nums leading-tight text-zinc-100" style={color ? { color } : undefined}>
        {value}
      </div>
      <div className="mt-1 text-[10px] font-medium tracking-[0.06em] text-zinc-500">{label}</div>
    </div>
  );
}

export function formatTime(milliseconds: number) {
  const safe = Math.max(0, milliseconds);
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor(safe / 1000) % 60;
  const millis = Math.floor(safe % 1000);
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}.${millis.toString().padStart(3, "0")}`;
}

export function formatShortTime(milliseconds: number) {
  const safe = Math.max(0, milliseconds);
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor(safe / 1000) % 60;
  const tenths = Math.floor((safe % 1000) / 100);
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}.${tenths}`;
}
