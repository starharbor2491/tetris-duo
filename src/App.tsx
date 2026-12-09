import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  SlidersHorizontal,
  Volume2,
  VolumeX
} from "lucide-react";
import { ExtensionHub } from "./components/ExtensionHub";
import { GameCanvas } from "./components/GameCanvas";
import { KineticBackdrop } from "./components/KineticBackdrop";
import { PauseOverlay, ResultOverlay, TitleOverlay, formatShortTime } from "./components/Overlays";
import { PlayerPanel } from "./components/PlayerPanel";
import { SettingsModal } from "./components/SettingsModal";
import { LINES_PER_LEVEL, MODE_LABELS, PALETTES, SPRINT_LINES, ULTRA_DURATION } from "./game/constants";
import type { Mode } from "./game/types";
import { useDuoGame } from "./hooks/useDuoGame";

function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" rx="2" fill="var(--left)" />
      <rect x="2" y="18" width="12" height="12" rx="2" fill="#7c838d" />
      <rect x="18" y="2" width="12" height="12" rx="2" fill="var(--right)" />
      <rect x="18" y="18" width="12" height="12" rx="2" fill="#4f555e" />
      <rect x="2" y="2" width="12" height="2" rx="1" fill="rgba(255,255,255,0.45)" />
      <rect x="18" y="2" width="12" height="2" rx="1" fill="rgba(255,255,255,0.45)" />
    </svg>
  );
}

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hubOpen, setHubOpen] = useState(false);
  const [sidebarsOpen, setSidebarsOpen] = useState(false);
  const chassisRef = useRef<HTMLDivElement>(null);

  const game = useDuoGame(!settingsOpen && !hubOpen);
  const isPopup = new URLSearchParams(window.location.search).get("view") === "popup";
  const palette = PALETTES[game.settings.palette];
  const modeRecord = game.records.modes[game.mode];

  const style = {
    "--left": palette.left,
    "--right": palette.right,
    "--left-rgb": palette.leftRgb.join(","),
    "--right-rgb": palette.rightRgb.join(",")
  } as CSSProperties;

  const openSettings = () => {
    game.autoPause();
    setSettingsOpen(true);
  };

  const openExtensions = () => {
    setSettingsOpen(false);
    setHubOpen(true);
  };

  useEffect(() => {
    if (!settingsOpen && !hubOpen) return;
    const handleModalKey = (event: KeyboardEvent) => {
      const editing = (event.target as HTMLElement | null)?.matches("input, select, textarea");
      if (event.code === "Escape" || (["KeyP", "KeyR"].includes(event.code) && !editing)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.code === "Escape") {
          setSettingsOpen(false);
          setHubOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleModalKey, true);
    return () => window.removeEventListener("keydown", handleModalKey, true);
  }, [hubOpen, settingsOpen]);

  const levelProgress = ((game.snapshot.lines % LINES_PER_LEVEL) / LINES_PER_LEVEL) * 100;
  const bestValue =
    game.snapshot.phase === "title"
      ? modeRecord.bestScore
      : Math.max(modeRecord.bestScore, game.snapshot.score);

  const fourthLabel =
    game.mode === "sprint" ? "TIME" : game.mode === "ultra" ? "LEFT" : "BEST";
  const fourthValue =
    game.mode === "sprint"
      ? formatShortTime(game.snapshot.elapsed)
      : game.mode === "ultra"
        ? formatShortTime(Math.max(0, ULTRA_DURATION - game.snapshot.elapsed))
        : bestValue.toLocaleString();

  const combo = game.snapshot.combo ?? 0;
  const pps = game.snapshot.piecesPerSecond ?? 0;
  const syncWindow = game.snapshot.syncWindow;
  const hasLiveStatus = Boolean(
    game.snapshot.phase === "playing" &&
      (syncWindow || combo > 0 || game.snapshot.backToBack || game.snapshot.randomSides)
  );

  return (
    <div
      className={`app-shell ${isPopup ? "is-popup" : ""} ${isPopup && sidebarsOpen ? "show-sidebars" : ""}`}
      style={style}
    >
      <KineticBackdrop engine={game.engine} fx={game.fx} palette={game.settings.palette} />
      <div className="stage-grain" aria-hidden="true" />

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-lockup flex items-center gap-2.5">
            <BrandMark />
            <span className="font-display text-[19px] font-extrabold leading-none tracking-[-0.03em] text-zinc-50">
              TETRIS{" "}
              <span style={{ color: "var(--right)" }}>DUO</span>
            </span>
          </div>

          <div className="mode-nav-wrap">
            <nav aria-label="Game mode" className="mode-strip">
              {(Object.keys(MODE_LABELS) as Mode[]).map((mode) => (
                <button
                  key={mode}
                  id={`mode-${mode}`}
                  type="button"
                  disabled={!game.ready}
                  aria-pressed={game.mode === mode}
                  onClick={() => game.setMode(mode)}
                  className="mode-tab"
                >
                  {MODE_LABELS[mode]}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1.5">
            {isPopup && (
              <button
                type="button"
                className="sidebar-toggle"
                onClick={() => {
                  const open = !sidebarsOpen;
                  setSidebarsOpen(open);
                  window.parent.postMessage({ type: "DUO_SET_SIDEBARS", open }, "*");
                }}
                aria-expanded={sidebarsOpen}
              >
                {sidebarsOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
                <span>{sidebarsOpen ? "Hide" : "Show"}</span>
              </button>
            )}
            <button
              id="toggle-bgm-btn"
              type="button"
              className="icon-btn"
              data-active={game.settings.bgm && !game.settings.muted}
              onClick={() => game.setSettings({ ...game.settings, bgm: !game.settings.bgm, muted: false })}
              aria-label={game.settings.bgm ? "Disable synth pulse music" : "Enable synth pulse music"}
              title={game.settings.bgm ? "Synth Pulse BGM: On" : "Synth Pulse BGM: Off"}
            >
              <Music size={15} />
            </button>
            <button
              id="toggle-mute-btn"
              type="button"
              className="icon-btn"
              onClick={() => game.setSettings({ ...game.settings, muted: !game.settings.muted })}
              aria-label={game.settings.muted ? "Unmute audio" : "Mute audio"}
              title={game.settings.muted ? "Unmute" : "Mute"}
            >
              {game.settings.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
            <button
              id="open-settings-btn"
              type="button"
              className="icon-btn"
              onClick={openSettings}
              aria-label="Open settings"
              title="Settings"
            >
              <SlidersHorizontal size={15} />
            </button>
            <button
              id="pause-game-btn"
              type="button"
              className="icon-btn"
              onClick={game.pause}
              disabled={!["playing", "paused"].includes(game.snapshot.phase)}
              aria-label={game.snapshot.phase === "paused" ? "Resume game" : "Pause game"}
              title={game.snapshot.phase === "paused" ? "Resume (P)" : "Pause (P)"}
            >
              {game.snapshot.phase === "paused" ? <Play size={14} /> : <Pause size={14} />}
            </button>
          </div>
        </div>
      </header>

      <main className="arena-main">
        <h1 className="sr-only">TETRIS DUO — Dual-Hand Kinetic Tetris</h1>

        <div className="arena-grid">
          <PlayerPanel
            state={game.engine.hands.left}
            pressed={game.pressed}
            syncReady={syncWindow?.hand === "left"}
            nextRotation={game.engine.nextOrientation("left")}
            onPress={game.virtualPress}
            onRelease={game.virtualRelease}
          />

          <section className="board-column" aria-label="Playfield">
            <div className="telemetry-bar">
              <div className="telemetry-cell">
                <span className="telemetry-label">SCORE</span>
                <strong className="telemetry-value" style={{ color: "var(--left)" }}>
                  {(game.snapshot.phase === "title" ? 0 : game.snapshot.score).toLocaleString()}
                </strong>
              </div>
              <div className="telemetry-cell">
                <span className="telemetry-label">{game.mode === "sprint" ? "40L" : "LINES"}</span>
                <strong className="telemetry-value">
                  {game.mode === "sprint"
                    ? `${Math.min(SPRINT_LINES, game.snapshot.phase === "title" ? 0 : game.snapshot.lines)}/${SPRINT_LINES}`
                    : game.snapshot.phase === "title"
                      ? 0
                      : game.snapshot.lines}
                </strong>
              </div>
              <div className="telemetry-cell">
                <span className="telemetry-label">LVL</span>
                <strong className="telemetry-value">
                  {(game.snapshot.phase === "title" ? 1 : game.snapshot.level).toString().padStart(2, "0")}
                </strong>
                <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.06]" aria-hidden="true">
                  <div
                    className="h-full transition-[width] duration-150"
                    style={{
                      width: `${game.snapshot.phase === "title" ? 0 : levelProgress}%`,
                      background: "var(--left)"
                    }}
                  />
                </div>
              </div>
              <div className="telemetry-cell">
                <span className="telemetry-label">{fourthLabel}</span>
                <strong className="telemetry-value text-zinc-100">
                  {game.snapshot.phase === "title" && game.mode === "sprint"
                    ? modeRecord.sprintBest !== null
                      ? formatShortTime(modeRecord.sprintBest)
                      : "00:00.0"
                    : game.snapshot.phase === "title" && game.mode === "ultra"
                      ? "03:00.0"
                      : fourthValue}
                </strong>
              </div>
            </div>

            <div ref={chassisRef} className="board-chassis">
              <div className="board-viewport">
                <GameCanvas engine={game.engine} fx={game.fx} chassisRef={chassisRef} />
                {game.snapshot.phase === "title" && <TitleOverlay mode={game.mode} start={game.start} />}
                {game.snapshot.phase === "paused" && <PauseOverlay resume={game.pause} restart={game.start} />}
                {(game.snapshot.phase === "over" || game.snapshot.phase === "victory") && (
                  <ResultOverlay snapshot={game.snapshot} records={game.records} start={game.start} />
                )}
              </div>
            </div>

            <div className="status-strip">
              <div className="flex flex-wrap items-center gap-1.5">
                {hasLiveStatus ? (
                  <>
                    {syncWindow && (
                      <span
                        className="status-badge"
                        style={{
                          borderColor: `var(--${syncWindow.hand})`,
                          color: `var(--${syncWindow.hand})`
                        }}
                      >
                        SYNC {syncWindow.hand.toUpperCase()}
                      </span>
                    )}
                    {combo > 0 && (
                      <span className="status-badge" style={{ color: "var(--left)" }}>
                        COMBO ×{combo + 1}
                      </span>
                    )}
                    {game.snapshot.backToBack && <span className="status-badge">B2B</span>}
                    {game.snapshot.randomSides && <span className="status-badge">RANDOM LANES</span>}
                  </>
                ) : (
                  <span className="shortcut-footer">P PAUSE · R RESTART</span>
                )}
              </div>

              <div className="shrink-0 tabular-nums text-zinc-400">
                {game.snapshot.phase === "playing" ? (
                  <span>
                    {pps > 0 ? `${pps.toFixed(1)} PPS` : "READY"}
                    {game.snapshot.syncs > 0 ? ` · ${game.snapshot.syncs} SYNC` : ""}
                  </span>
                ) : (
                  <span>SYNC 650MS</span>
                )}
              </div>
            </div>
          </section>

          <PlayerPanel
            state={game.engine.hands.right}
            pressed={game.pressed}
            syncReady={syncWindow?.hand === "right"}
            nextRotation={game.engine.nextOrientation("right")}
            onPress={game.virtualPress}
            onRelease={game.virtualRelease}
          />
        </div>
      </main>

      {settingsOpen && (
        <SettingsModal
          settings={game.settings}
          onChange={game.setSettings}
          onOpenExtensions={openExtensions}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {hubOpen && <ExtensionHub onClose={() => setHubOpen(false)} />}
    </div>
  );
}
