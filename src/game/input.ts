import type { DuoEngine } from "./engine";
import type { Hand, Settings } from "./types";

type Action = "left" | "right" | "cw" | "ccw" | "soft" | "hard" | "hold";
type Binding = { hand: Hand; action: Action };
type Repeat = { code: string; binding: Binding; startedAt: number; repeatedAt: number; dasActive: boolean };

type Callbacks = {
  start: () => void;
  pause: () => void;
  changed: (pressed: Set<string>) => void;
};

const bindings: Record<string, Binding> = {
  KeyA: { hand: "left", action: "left" },
  KeyD: { hand: "left", action: "right" },
  KeyW: { hand: "left", action: "cw" },
  KeyX: { hand: "left", action: "cw" },
  KeyQ: { hand: "left", action: "ccw" },
  KeyZ: { hand: "left", action: "ccw" },
  KeyS: { hand: "left", action: "soft" },
  KeyF: { hand: "left", action: "hard" },
  ShiftLeft: { hand: "left", action: "hard" },
  KeyE: { hand: "left", action: "hold" },
  KeyC: { hand: "left", action: "hold" },
  ArrowLeft: { hand: "right", action: "left" },
  ArrowRight: { hand: "right", action: "right" },
  ArrowUp: { hand: "right", action: "cw" },
  Slash: { hand: "right", action: "ccw" },
  Period: { hand: "right", action: "ccw" },
  ArrowDown: { hand: "right", action: "soft" },
  Enter: { hand: "right", action: "hard" },
  ShiftRight: { hand: "right", action: "hard" },
  Backslash: { hand: "right", action: "hold" },
  KeyM: { hand: "right", action: "hold" }
};

export class InputController {
  private pressed = new Set<string>();
  private repeats = new Map<string, Repeat>();
  private horizontalStack: Record<Hand, string[]> = { left: [], right: [] };

  constructor(private engine: DuoEngine, private settings: () => Settings, private callbacks: Callbacks) {}

  press(code: string, now: number) {
    if (code === "KeyR") {
      this.callbacks.start();
      return true;
    }
    if (code === "KeyP" || code === "Escape") {
      this.callbacks.pause();
      return true;
    }
    if (
      (this.engine.phase === "title" || this.engine.phase === "over" || this.engine.phase === "victory") &&
      (code === "Enter" || code === "Space")
    ) {
      this.callbacks.start();
      return true;
    }
    if (this.engine.phase !== "playing") return false;
    let binding = bindings[code];
    if (code === "Space") {
      const action = this.settings().spaceAction;
      if (action === "off") return true;
      if (action === "both") {
        this.engine.hardDrop("left", now);
        this.engine.hardDrop("right", now);
        this.mark(code);
        return true;
      }
      binding = { hand: "left", action: "hard" };
    }
    if (!binding) return false;
    this.perform(binding, now);
    if (binding.action === "left" || binding.action === "right") {
      const stack = this.horizontalStack[binding.hand].filter((item) => item !== code);
      stack.push(code);
      this.horizontalStack[binding.hand] = stack;
      this.repeats.set(code, { code, binding, startedAt: now, repeatedAt: now, dasActive: false });
    } else if (binding.action === "soft") {
      this.repeats.set(code, { code, binding, startedAt: now, repeatedAt: now, dasActive: false });
    }
    this.mark(code);
    return true;
  }

  release(code: string) {
    const released = this.repeats.get(code);
    this.pressed.delete(code);
    this.repeats.delete(code);
    this.horizontalStack.left = this.horizontalStack.left.filter((item) => item !== code);
    this.horizontalStack.right = this.horizontalStack.right.filter((item) => item !== code);

    // If an opposite horizontal key was still held, reset its DAS gate cleanly so it doesn't burst
    if (released && (released.binding.action === "left" || released.binding.action === "right")) {
      const remaining = this.horizontalStack[released.binding.hand];
      const topCode = remaining[remaining.length - 1];
      const prior = topCode ? this.repeats.get(topCode) : undefined;
      if (prior) {
        prior.dasActive = false;
      }
    }
    this.callbacks.changed(new Set(this.pressed));
  }

  update(now: number) {
    if (this.engine.phase !== "playing") return;
    const settings = this.settings();

    for (const repeat of this.repeats.values()) {
      const { binding, code } = repeat;
      const horizontal = binding.action === "left" || binding.action === "right";
      if (horizontal) {
        const stack = this.horizontalStack[binding.hand];
        if (stack[stack.length - 1] !== code) continue;
        if (now - repeat.startedAt < settings.das) continue;
        const dir = binding.action === "left" ? -1 : 1;

        if (settings.arr <= 0) {
          let steps = 0;
          while (steps < this.engine.width && this.engine.move(binding.hand, dir, now, steps > 0)) {
            steps += 1;
          }
          repeat.dasActive = true;
          repeat.repeatedAt = now;
        } else {
          if (!repeat.dasActive) {
            repeat.dasActive = true;
            repeat.repeatedAt = Math.max(repeat.startedAt + settings.das, now - settings.arr + 0.001);
            this.engine.move(binding.hand, dir, now, false);
          } else {
            const elapsed = now - repeat.repeatedAt;
            if (elapsed >= settings.arr) {
              const count = Math.min(this.engine.width, Math.floor(elapsed / settings.arr));
              for (let index = 0; index < count; index += 1) {
                if (!this.engine.move(binding.hand, dir, now, index > 0)) break;
              }
              repeat.repeatedAt += count * settings.arr;
            }
          }
        }
      } else {
        const delay = 40;
        const interval = Math.max(18, settings.arr);
        if (now - repeat.startedAt < delay) continue;
        if (!repeat.dasActive) {
          repeat.dasActive = true;
          repeat.repeatedAt = now;
          this.perform(binding, now);
        } else if (now - repeat.repeatedAt >= interval) {
          this.perform(binding, now);
          repeat.repeatedAt = now;
        }
      }
    }
  }

  clear() {
    this.pressed.clear();
    this.repeats.clear();
    this.horizontalStack = { left: [], right: [] };
    this.callbacks.changed(new Set());
  }

  private mark(code: string) {
    this.pressed.add(code);
    this.callbacks.changed(new Set(this.pressed));
  }

  private perform(binding: Binding, now: number) {
    switch (binding.action) {
      case "left":
        this.engine.move(binding.hand, -1, now);
        break;
      case "right":
        this.engine.move(binding.hand, 1, now);
        break;
      case "cw":
        this.engine.rotate(binding.hand, 1, now);
        break;
      case "ccw":
        this.engine.rotate(binding.hand, -1, now);
        break;
      case "soft":
        this.engine.softDrop(binding.hand, now);
        break;
      case "hard":
        this.engine.hardDrop(binding.hand, now);
        break;
      case "hold":
        this.engine.hold(binding.hand, now);
        break;
    }
  }
}
