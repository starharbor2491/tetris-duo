import { useCallback, useEffect, useRef, useState } from "react";
import { AudioDirector } from "../game/audio";
import { DEFAULT_SETTINGS } from "../game/constants";
import { DuoEngine } from "../game/engine";
import { GameFX } from "../game/fx";
import { InputController } from "../game/input";
import type { EngineSnapshot, GameEvent, Mode, Settings, StoredRecords } from "../game/types";
import { emptyRecords, mergeRecords, updateRecords } from "../lib/records";
import {
  clearAllRuns,
  clearRun,
  loadLastRun,
  loadRecords,
  loadRun,
  loadSettings,
  saveRecords,
  saveRun,
  saveSettings
} from "../lib/storage";

export function useDuoGame(inputEnabled: boolean) {
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [mode, setModeState] = useState<Mode>("marathon");
  const [ready, setReady] = useState(false);
  const [snapshot, setSnapshot] = useState<EngineSnapshot>(() => ({
    phase: "title",
    mode: "marathon",
    score: 0,
    lines: 0,
    level: 1,
    elapsed: 0,
    randomSides: false,
    leftLocks: 0,
    rightLocks: 0,
    syncs: 0,
    combo: 0,
    backToBack: false,
    maxCombo: 0,
    danger: 0,
    piecesPerSecond: 0,
    syncWindow: null
  }));
  const [records, setRecords] = useState<StoredRecords>(emptyRecords);
  const [pressed, setPressed] = useState<Set<string>>(new Set());

  const engineRef = useRef<DuoEngine | null>(null);
  const audioRef = useRef<AudioDirector | null>(null);
  const fxRef = useRef<GameFX | null>(null);
  const inputRef = useRef<InputController | null>(null);
  const settingsRef = useRef(settings);
  const modeRef = useRef(mode);
  const recordsRef = useRef(records);
  const hasUserIntent = useRef(false);
  const runLoadGeneration = useRef(0);

  if (!engineRef.current) engineRef.current = new DuoEngine(DEFAULT_SETTINGS);
  if (!audioRef.current) audioRef.current = new AudioDirector(DEFAULT_SETTINGS);
  if (!fxRef.current) fxRef.current = new GameFX();
  const engine = engineRef.current;
  const fx = fxRef.current;

  const commitRecords = useCallback((next: StoredRecords) => {
    recordsRef.current = next;
    setRecords(next);
    void saveRecords(next);
  }, []);

  const savePlayerData = useCallback(() => {
    const current = engine.snapshot();
    if (current.phase !== "playing" && current.phase !== "paused") return;
    void saveRun(engine.serializeRun());
    if (current.score > recordsRef.current.modes[current.mode].bestScore) {
      commitRecords(updateRecords(recordsRef.current, current));
    }
  }, [commitRecords, engine]);

  const start = useCallback(() => {
    hasUserIntent.current = true;
    runLoadGeneration.current += 1;
    savePlayerData();
    audioRef.current?.unlock();
    inputRef.current?.clear();
    fx.clearTransient();
    void clearRun(modeRef.current);
    const now = performance.now();
    engine.start(modeRef.current, now);
    setSnapshot(engine.snapshot(now));
  }, [engine, fx, savePlayerData]);

  const pause = useCallback(() => {
    const now = performance.now();
    if (engine.phase === "playing") engine.pause(now);
    else if (engine.phase === "paused") engine.resume(now);
    inputRef.current?.clear();
    savePlayerData();
    setSnapshot(engine.snapshot(now));
  }, [engine, savePlayerData]);

  const autoPause = useCallback(() => {
    const now = performance.now();
    if (engine.phase === "playing") engine.pause(now);
    inputRef.current?.clear();
    savePlayerData();
    setSnapshot(engine.snapshot(now));
  }, [engine, savePlayerData]);

  const setMode = useCallback(
    (nextMode: Mode) => {
      if (nextMode === modeRef.current) return;
      hasUserIntent.current = true;
      const generation = ++runLoadGeneration.current;
      savePlayerData();
      modeRef.current = nextMode;
      setModeState(nextMode);
      fx.clearTransient();
      const now = performance.now();
      engine.setMode(nextMode, now);
      setSnapshot(engine.snapshot(now));
      void loadRun(nextMode).then((saved) => {
        if (generation !== runLoadGeneration.current || modeRef.current !== nextMode || !saved) return;
        const restoreNow = performance.now();
        if (engine.restoreRun(saved, restoreNow)) {
          modeRef.current = engine.mode;
          setModeState(engine.mode);
        }
        setSnapshot(engine.snapshot(restoreNow));
      });
    },
    [engine, fx, savePlayerData]
  );

  const setSettings = useCallback(
    (next: Settings) => {
      hasUserIntent.current = true;
      if (next.boardWidth !== settingsRef.current.boardWidth) {
        runLoadGeneration.current += 1;
        void clearAllRuns();
      }
      settingsRef.current = next;
      setSettingsState(next);
      const now = performance.now();
      engine.updateSettings(next, now);
      audioRef.current?.unlock();
      audioRef.current?.setSettings(next);
      void saveSettings(next);
      setSnapshot(engine.snapshot(now));
    },
    [engine]
  );

  useEffect(() => {
    void loadSettings()
      .then(async (loaded) => {
        if (hasUserIntent.current) {
          setReady(true);
          return;
        }
        settingsRef.current = loaded;
        setSettingsState(loaded);
        const now = performance.now();
        engine.updateSettings(loaded, now);
        audioRef.current?.setSettings(loaded);
        const saved = await loadLastRun();
        if (!hasUserIntent.current && saved && engine.restoreRun(saved, performance.now())) {
          modeRef.current = engine.mode;
          setModeState(engine.mode);
        }
        setSnapshot(engine.snapshot(performance.now()));
        setReady(true);
      })
      .catch(() => setReady(true));
  }, [engine]);

  useEffect(() => {
    let active = true;
    void loadRecords().then((loaded) => {
      if (active) commitRecords(mergeRecords(loaded, recordsRef.current));
    });
    return () => {
      active = false;
    };
  }, [commitRecords]);

  useEffect(() => {
    window.addEventListener("pagehide", savePlayerData);
    return () => window.removeEventListener("pagehide", savePlayerData);
  }, [savePlayerData]);

  useEffect(() => {
    const input = new InputController(engine, () => settingsRef.current, {
      start,
      pause,
      changed: setPressed
    });
    inputRef.current = input;
    const keydown = (event: KeyboardEvent) => {
      if (!inputEnabled || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, select, textarea")) return;
      audioRef.current?.unlock();
      if (input.press(event.code, performance.now())) event.preventDefault();
    };
    const keyup = (event: KeyboardEvent) => input.release(event.code);
    const clear = () => input.clear();
    const visibility = () => {
      if (document.hidden) autoPause();
    };
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", visibility);
      input.clear();
    };
  }, [autoPause, engine, inputEnabled, pause, start]);

  useEffect(() => {
    let animation = 0;
    let lastSnapshot = 0;
    let lastVersion = -1;
    let lastSave = 0;
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const processEvent = (event: GameEvent, isTitleDemo: boolean) => {
      const s = settingsRef.current;
      fx.ingest(event, s.palette, s.recoil, reducedMotionQuery.matches, isTitleDemo);
      if (isTitleDemo) return;
      audioRef.current?.play(event);
      if (event.type === "gameOver" || event.type === "victory") {
        void clearRun(engine.mode);
        commitRecords(updateRecords(recordsRef.current, engine.snapshot(event.at)));
        savePlayerData();
      }
    };

    const frame = (now: number) => {
      inputRef.current?.update(now);
      engine.update(now);
      const isTitleDemo = engine.phase === "title";
      const drained = engine.drainEvents();
      for (let i = 0; i < drained.length; i += 1) {
        processEvent(drained[i], isTitleDemo);
      }

      fx.update(now, engine.dangerLevel(), reducedMotionQuery.matches);
      audioRef.current?.setDynamicState(engine.stats.level, fx.heat, engine.phase === "playing");

      const versionChanged = engine.stateVersion !== lastVersion;
      const needsClockTick = engine.phase === "playing" && now - lastSnapshot > 45;
      if (versionChanged || needsClockTick) {
        lastVersion = engine.stateVersion;
        lastSnapshot = now;
        setSnapshot(engine.snapshot(now));
      }

      if (now - lastSave > 500) {
        savePlayerData();
        lastSave = now;
      }
      animation = requestAnimationFrame(frame);
    };

    animation = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animation);
  }, [commitRecords, engine, fx, savePlayerData]);

  const virtualPress = useCallback(
    (code: string) => {
      if (!inputEnabled) return;
      audioRef.current?.unlock();
      inputRef.current?.press(code, performance.now());
    },
    [inputEnabled]
  );
  const virtualRelease = useCallback((code: string) => inputRef.current?.release(code), []);

  return {
    engine,
    fx,
    settings,
    setSettings,
    mode,
    setMode,
    ready,
    snapshot,
    records,
    pressed,
    start,
    pause,
    autoPause,
    virtualPress,
    virtualRelease
  };
}
