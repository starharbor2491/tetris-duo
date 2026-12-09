import { HIDDEN_ROWS, PALETTES, VISIBLE_ROWS } from "./constants";
import type { GameEvent, GridPoint, Hand, PaletteName } from "./types";

export type RGB = [number, number, number];

export interface DropBeam {
  x: number;
  fromY: number;
  toY: number;
  color: RGB;
  startedAt: number;
  duration: number;
  intensity: number;
}

export interface ClearWave {
  row: number;
  startedAt: number;
  duration: number;
  intensity: number;
  color: RGB;
}

export interface GridWave {
  x: number;
  y: number;
  color: RGB;
  startedAt: number;
  duration: number;
  maxRadius: number;
  strength: number;
}

export interface LockPulse {
  x: number;
  y: number;
  color: RGB;
  startedAt: number;
  duration: number;
}

export interface SyncArc {
  p1: GridPoint;
  p2: GridPoint;
  startedAt: number;
  duration: number;
  seed: number;
  intensity: number;
}

export interface Particle {
  kind: "shard" | "spark" | "ring";
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  age: number;
  maxLife: number;
  color: RGB;
  gravity: number;
  drag: number;
  maxRadius?: number;
}

export interface CanvasCallout {
  id: number;
  text: string;
  detail: string;
  startedAt: number;
  duration: number;
  tier: "normal" | "major" | "epic";
  color: RGB;
  anchorY: number;
}

export interface BackdropSlash {
  rowRatio: number;
  startedAt: number;
  duration: number;
  color: RGB;
  intensity: number;
}

export interface BackdropPulse {
  xRatio: number;
  yRatio: number;
  startedAt: number;
  duration: number;
  color: RGB;
  intensity: number;
}

export class BoardSpring {
  x = 0;
  y = 0;
  rot = 0;
  scale = 1;
  vx = 0;
  vy = 0;
  vrot = 0;
  vscale = 0;

  impulse(dx: number, dy: number, drot = 0, dscale = 0) {
    this.vx += dx;
    this.vy += dy;
    this.vrot += drot;
    this.vscale += dscale;
  }

  step(dt: number) {
    const k = 390;
    const d = 23;
    const rk = 420;
    const rd = 23;
    const sk = 460;
    const sd = 25;

    const ax = -k * this.x - d * this.vx;
    const ay = -k * this.y - d * this.vy;
    const arot = -rk * this.rot - rd * this.vrot;
    const ascale = -sk * (this.scale - 1) - sd * this.vscale;

    this.vx += ax * dt;
    this.vy += ay * dt;
    this.vrot += arot * dt;
    this.vscale += ascale * dt;

    this.x = Math.max(-20, Math.min(20, this.x + this.vx * dt));
    this.y = Math.max(-24, Math.min(28, this.y + this.vy * dt));
    this.rot = Math.max(-0.05, Math.min(0.05, this.rot + this.vrot * dt));
    this.scale = Math.max(0.95, Math.min(1.065, this.scale + this.vscale * dt));

    if (Math.abs(this.x) < 0.01 && Math.abs(this.vx) < 0.05) {
      this.x = 0;
      this.vx = 0;
    }
    if (Math.abs(this.y) < 0.01 && Math.abs(this.vy) < 0.05) {
      this.y = 0;
      this.vy = 0;
    }
    if (Math.abs(this.rot) < 0.0001 && Math.abs(this.vrot) < 0.0005) {
      this.rot = 0;
      this.vrot = 0;
    }
    if (Math.abs(this.scale - 1) < 0.0002 && Math.abs(this.vscale) < 0.001) {
      this.scale = 1;
      this.vscale = 0;
    }
  }

  reset() {
    this.x = 0;
    this.y = 0;
    this.rot = 0;
    this.scale = 1;
    this.vx = 0;
    this.vy = 0;
    this.vrot = 0;
    this.vscale = 0;
  }
}

const WHITE: RGB = [248, 250, 252];
const SILVER: RGB = [192, 200, 210];
const GOLD: RGB = [255, 224, 128];

export class GameFX {
  spring = new BoardSpring();
  dropBeams: DropBeam[] = [];
  clearWaves: ClearWave[] = [];
  gridWaves: GridWave[] = [];
  lockPulses: LockPulse[] = [];
  syncArcs: SyncArc[] = [];
  particles: Particle[] = [];
  callouts: CanvasCallout[] = [];
  backdropSlashes: BackdropSlash[] = [];
  backdropPulses: BackdropPulse[] = [];
  heat = 0;
  danger = 0;
  chromatic = 0;
  flash = 0;
  flashColor: RGB = WHITE;
  laneBanner = 0;
  private calloutId = 0;
  private lastTime = 0;

  private handColor(hand: Hand | undefined, paletteName: PaletteName): RGB {
    const palette = PALETTES[paletteName];
    if (hand === "left") return [...palette.leftRgb] as RGB;
    if (hand === "right") return [...palette.rightRgb] as RGB;
    return WHITE;
  }

  clearTransient() {
    this.spring.reset();
    this.dropBeams = [];
    this.clearWaves = [];
    this.gridWaves = [];
    this.lockPulses = [];
    this.syncArcs = [];
    this.particles = [];
    this.callouts = [];
    this.backdropSlashes = [];
    this.backdropPulses = [];
    this.heat = 0;
    this.chromatic = 0;
    this.flash = 0;
    this.laneBanner = 0;
  }

  private pushGridWave(x: number, y: number, color: RGB, now: number, maxRadius: number, strength: number, duration = 420) {
    if (this.gridWaves.length >= 10) this.gridWaves.shift();
    this.gridWaves.push({ x, y, color, startedAt: now, duration, maxRadius, strength });
  }

  ingest(event: GameEvent, paletteName: PaletteName, recoilEnabled: boolean, reducedMotion: boolean, subtle = false) {
    const now = event.at;
    const color = this.handColor(event.hand, paletteName);
    const scale = subtle ? 0.45 : 1;
    const allowSpring = recoilEnabled && !reducedMotion && !subtle;

    switch (event.type) {
      case "bump": {
        if (allowSpring && event.wallDirection) {
          this.spring.impulse(event.wallDirection * 48, 0, event.wallDirection * 0.009, 0);
        }
        break;
      }

      case "rotate": {
        if (event.tSpin && event.cells && !reducedMotion) {
          const cx = event.cells.reduce((s, c) => s + c.x, 0) / event.cells.length + 0.5;
          const cy = event.cells.reduce((s, c) => s + c.y, 0) / event.cells.length - HIDDEN_ROWS + 0.5;
          this.spawnRing(cx, cy, color, 2.2, 0.26);
          this.pushGridWave(cx, cy, color, now, 5.5, 0.75, 380);
          for (let i = 0; i < 10; i += 1) {
            const angle = (i / 10) * Math.PI * 2;
            this.particles.push({
              kind: "spark",
              x: cx + Math.cos(angle) * 0.4,
              y: cy + Math.sin(angle) * 0.4,
              vx: -Math.sin(angle) * 4.8 + Math.cos(angle) * 2.0,
              vy: Math.cos(angle) * 4.8 + Math.sin(angle) * 2.0,
              size: 2.4,
              rot: 0,
              vrot: 0,
              age: 0,
              maxLife: 0.28,
              color,
              gravity: 0,
              drag: 0.92
            });
          }
        }
        break;
      }

      case "hardDrop": {
        const dist = event.distance ?? 0;
        const cells = event.cells ?? [];
        if (cells.length) {
          const avgX = cells.reduce((s, c) => s + c.x, 0) / cells.length;
          const maxY = Math.max(...cells.map((c) => c.y));
          const visLandingY = maxY - HIDDEN_ROWS + 0.85;
          if (allowSpring) {
            const torque = ((avgX - 4.5) / 5) * (0.055 + Math.min(dist, 16) * 0.0035);
            this.spring.impulse(0, 140 + Math.min(dist, 18) * 14, torque, -0.1);
          }
          if (!reducedMotion) {
            this.pushGridWave(
              avgX + 0.5,
              visLandingY,
              color,
              now,
              4.2 + Math.min(dist * 0.22, 3.8),
              (0.55 + Math.min(dist / 20, 0.65)) * scale,
              390
            );
          }
          if (!reducedMotion && dist > 0 && event.fromY !== undefined) {
            const byCol = new Map<number, { minY: number; maxY: number }>();
            for (const c of cells) {
              const prev = byCol.get(c.x);
              const visY = c.y - HIDDEN_ROWS;
              if (!prev) byCol.set(c.x, { minY: visY, maxY: visY });
              else {
                prev.minY = Math.min(prev.minY, visY);
                prev.maxY = Math.max(prev.maxY, visY);
              }
            }
            const startVisY = Math.max(0, event.fromY - HIDDEN_ROWS);
            const beamIntensity = subtle ? 0.55 : 1;
            for (const [col, range] of byCol.entries()) {
              this.dropBeams.push({
                x: col,
                fromY: Math.min(startVisY, range.minY),
                toY: range.maxY + 1,
                color,
                startedAt: now,
                duration: 240 + Math.min(dist * 7, 110),
                intensity: beamIntensity
              });
              const sparkCount = subtle ? 2 : 4;
              for (let i = 0; i < sparkCount; i += 1) {
                const side = Math.random() < 0.5 ? -1 : 1;
                this.particles.push({
                  kind: "spark",
                  x: col + 0.12 + Math.random() * 0.76,
                  y: range.maxY + 0.96,
                  vx: side * (2.2 + Math.random() * 5.6),
                  vy: -(1.4 + Math.random() * 4.4),
                  size: 1.8 + Math.random() * 1.5,
                  rot: 0,
                  vrot: 0,
                  age: 0,
                  maxLife: 0.24 + Math.random() * 0.2,
                  color: Math.random() < 0.45 ? WHITE : color,
                  gravity: 14,
                  drag: 0.94
                });
              }
            }
          }
          if (!subtle && dist >= 4) {
            this.backdropPulses.push({
              xRatio: 0.34 + (avgX / 10) * 0.32,
              yRatio: 0.14 + Math.max(0, (maxY - HIDDEN_ROWS) / VISIBLE_ROWS) * 0.72,
              startedAt: now,
              duration: 540,
              color,
              intensity: 0.26 + Math.min(dist / 18, 0.3)
            });
          }
          this.heat = Math.min(1, this.heat + 0.045 * scale);
        }
        break;
      }

      case "clink": {
        const contacts = event.contactPoints ?? [];
        if (allowSpring) {
          const dir = event.wallDirection ?? (event.hand === "left" ? 1 : -1);
          this.spring.impulse(dir * 62, 38, dir * 0.018, 0.07);
        }
        if (!reducedMotion) {
          for (const pt of contacts.slice(0, 4)) {
            const vx = pt.x;
            const vy = pt.y - HIDDEN_ROWS;
            if (vy < 0) continue;
            this.spawnRing(vx, vy, WHITE, 1.65, 0.24);
            this.pushGridWave(vx, vy, WHITE, now, 4.5, 0.85 * scale, 340);
            const count = subtle ? 4 : 11;
            for (let i = 0; i < count; i += 1) {
              const angle = Math.random() * Math.PI * 2;
              const speed = 4 + Math.random() * 8.5;
              this.particles.push({
                kind: "spark",
                x: vx,
                y: vy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 1.5,
                size: 2 + Math.random() * 1.5,
                rot: 0,
                vrot: 0,
                age: 0,
                maxLife: 0.26 + Math.random() * 0.22,
                color: i % 3 === 0 ? GOLD : WHITE,
                gravity: 16,
                drag: 0.95
              });
            }
          }
        }
        break;
      }

      case "lock": {
        if (!reducedMotion && event.cells) {
          for (const cell of event.cells) {
            const vy = cell.y - HIDDEN_ROWS;
            if (vy < 0) continue;
            this.lockPulses.push({
              x: cell.x,
              y: vy,
              color,
              startedAt: now,
              duration: 260
            });
          }
        }
        break;
      }

      case "sync": {
        const pts = event.syncPoints;
        const lines = event.lines ?? 0;
        const intensity = lines > 0 ? 1.45 : 0.95;
        if (pts && !reducedMotion) {
          const p1 = { x: pts[0].x, y: Math.max(0.5, pts[0].y - HIDDEN_ROWS) };
          const p2 = { x: pts[1].x, y: Math.max(0.5, pts[1].y - HIDDEN_ROWS) };
          const midX = (p1.x + p2.x) * 0.5;
          const midY = (p1.y + p2.y) * 0.5;
          this.syncArcs.push({
            p1,
            p2,
            startedAt: now,
            duration: 640,
            seed: Math.random() * 1000,
            intensity
          });
          this.spawnRing(p1.x, p1.y, this.handColor("left", paletteName), 2.5, 0.36);
          this.spawnRing(p2.x, p2.y, this.handColor("right", paletteName), 2.5, 0.36);
          this.pushGridWave(midX, midY, WHITE, now, 11, 1.2 * scale, 560);
          const count = subtle ? 8 : 28;
          for (let i = 0; i < count; i += 1) {
            const t = Math.random();
            const px = p1.x + (p2.x - p1.x) * t;
            const py = p1.y + (p2.y - p1.y) * t;
            const angle = Math.random() * Math.PI * 2;
            const speed = 3 + Math.random() * 7.5;
            this.particles.push({
              kind: "spark",
              x: px,
              y: py,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              size: 2.3,
              rot: 0,
              vrot: 0,
              age: 0,
              maxLife: 0.38 + Math.random() * 0.26,
              color:
                i % 3 === 0
                  ? WHITE
                  : i % 2 === 0
                    ? this.handColor("left", paletteName)
                    : this.handColor("right", paletteName),
              gravity: 6,
              drag: 0.94
            });
          }
        }
        if (!subtle) {
          this.chromatic = Math.max(this.chromatic, lines > 0 ? 1.0 : 0.5);
          this.flash = Math.max(this.flash, lines > 0 ? 0.36 : 0.16);
          this.flashColor = WHITE;
          this.heat = Math.min(1, this.heat + 0.28);
          this.backdropPulses.push({
            xRatio: 0.5,
            yRatio: 0.5,
            startedAt: now,
            duration: 840,
            color: WHITE,
            intensity: lines > 0 ? 0.95 : 0.52
          });
        }
        break;
      }

      case "clear": {
        const lines = event.lines ?? 0;
        const combo = event.combo ?? 0;
        const isTetris = lines >= 4;
        const isEpic = Boolean(
          event.perfectClear || isTetris || (event.tSpin && lines >= 2) || (event.synced && lines >= 2)
        );
        const isMajor = Boolean(isEpic || lines >= 2 || event.tSpin || event.b2b || event.synced || combo >= 2);
        const rows = event.clearedRows ?? [];

        if (allowSpring && (lines > 0 || event.tSpin || event.synced)) {
          const punch = lines * 72 + (isEpic ? 195 : 0) + Math.min(combo, 8) * 20;
          this.spring.impulse(
            (Math.random() - 0.5) * punch * 0.45,
            punch,
            (Math.random() - 0.5) * (isEpic ? 0.085 : 0.032),
            isEpic ? 0.28 : 0.11
          );
        }

        if (!subtle) {
          this.heat = Math.min(1, this.heat + 0.16 + lines * 0.12 + Math.min(combo, 6) * 0.06);
          if (isEpic) {
            this.chromatic = Math.max(this.chromatic, event.perfectClear ? 1.3 : 0.95);
            this.flash = Math.max(this.flash, event.perfectClear ? 0.58 : 0.34);
            this.flashColor = event.perfectClear ? GOLD : color;
          } else if (lines >= 2 || event.tSpin) {
            this.chromatic = Math.max(this.chromatic, 0.5);
            this.flash = Math.max(this.flash, 0.16);
            this.flashColor = color;
          }
        }

        if (!reducedMotion) {
          if (rows.length) {
            const midRow = rows.reduce((s, r) => s + (r.y - HIDDEN_ROWS), 0) / rows.length + 0.5;
            this.pushGridWave(
              5,
              midRow,
              event.perfectClear ? GOLD : isTetris ? WHITE : color,
              now,
              isEpic ? 15 : 9,
              (isEpic ? 1.45 : 0.85) * scale,
              isEpic ? 620 : 440
            );
          }

          for (const rowInfo of rows) {
            const visRow = rowInfo.y - HIDDEN_ROWS;
            if (visRow < 0) continue;
            const intensity = isEpic ? 1.45 : 0.82 + lines * 0.16;
            this.clearWaves.push({
              row: visRow,
              startedAt: now,
              duration: isEpic ? 480 : 340,
              intensity,
              color: event.perfectClear ? GOLD : isTetris ? WHITE : color
            });
            if (!subtle) {
              this.backdropSlashes.push({
                rowRatio: (visRow + 0.5) / VISIBLE_ROWS,
                startedAt: now,
                duration: isEpic ? 820 : 560,
                color: event.perfectClear ? GOLD : color,
                intensity
              });
            }
            const shardsPerCell = subtle ? 1 : isEpic ? 5 : 3;
            for (const cell of rowInfo.cells) {
              const cellColor = this.handColor(cell.hand, paletteName);
              for (let s = 0; s < shardsPerCell; s += 1) {
                const spread = (cell.x - 4.5) * 0.95 + (Math.random() - 0.5) * 5.5;
                const boost = isEpic ? 1.65 : 1.08;
                this.particles.push({
                  kind: s === shardsPerCell - 1 && !subtle ? "spark" : "shard",
                  x: cell.x + 0.2 + Math.random() * 0.6,
                  y: visRow + 0.2 + Math.random() * 0.6,
                  vx: spread * (1.25 + Math.random() * 1.15) * boost,
                  vy: -(2.8 + Math.random() * 8.2) * boost,
                  size: (2.8 + Math.random() * 4.8) * (isEpic ? 1.18 : 1),
                  rot: Math.random() * Math.PI * 2,
                  vrot: (Math.random() - 0.5) * 18,
                  age: 0,
                  maxLife: 0.48 + Math.random() * 0.38,
                  color: s === 0 ? WHITE : s === 1 ? cellColor : SILVER,
                  gravity: 22,
                  drag: 0.97
                });
              }
            }
          }

          if (event.tSpin && event.cells) {
            const cx = event.cells.reduce((s, c) => s + c.x, 0) / event.cells.length + 0.5;
            const cy = event.cells.reduce((s, c) => s + c.y, 0) / event.cells.length - HIDDEN_ROWS + 0.5;
            this.spawnRing(cx, cy, color, 4.2, 0.45);
            const count = subtle ? 8 : 30;
            for (let i = 0; i < count; i += 1) {
              const angle = (i / count) * Math.PI * 2;
              const speed = 5.5 + Math.random() * 7.5;
              this.particles.push({
                kind: "spark",
                x: cx,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                size: 2.8,
                rot: 0,
                vrot: 0,
                age: 0,
                maxLife: 0.46,
                color: i % 2 === 0 ? WHITE : color,
                gravity: 4,
                drag: 0.93
              });
            }
          }

          if (event.perfectClear) {
            this.spawnRing(5, 10, GOLD, 13, 0.78);
            this.spawnRing(5, 10, WHITE, 9, 0.55);
            const count = subtle ? 18 : 72;
            for (let i = 0; i < count; i += 1) {
              const angle = (i / count) * Math.PI * 2 + Math.random() * 0.1;
              const speed = 5.5 + Math.random() * 15;
              this.particles.push({
                kind: i % 2 === 0 ? "spark" : "shard",
                x: 5,
                y: 10,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 2,
                size: 3.2 + Math.random() * 4.4,
                rot: Math.random() * 6,
                vrot: (Math.random() - 0.5) * 16,
                age: 0,
                maxLife: 0.75 + Math.random() * 0.42,
                color: i % 3 === 0 ? GOLD : i % 3 === 1 ? WHITE : color,
                gravity: 10,
                drag: 0.96
              });
            }
          }
        }

        if (!subtle && event.text) {
          const anchorRow = rows.length
            ? rows.reduce((s, r) => s + (r.y - HIDDEN_ROWS), 0) / rows.length
            : 7.5;
          this.pushCallout(
            event.text,
            event.detail ?? "",
            now,
            isEpic ? "epic" : isMajor ? "major" : "normal",
            event.perfectClear ? GOLD : event.synced ? WHITE : color,
            Math.max(4, Math.min(14, anchorRow))
          );
        }
        break;
      }

      case "randomSides": {
        if (!subtle) {
          this.laneBanner = 1;
          this.flash = Math.max(this.flash, 0.24);
          this.flashColor = WHITE;
          if (!reducedMotion) this.pushGridWave(5, 2, WHITE, now, 12, 1.1, 520);
          if (event.text) this.pushCallout(event.text, event.detail ?? "", now, "major", WHITE, 5.5);
        }
        break;
      }

      case "level": {
        if (!subtle && event.text) {
          this.pushCallout(event.text, event.detail ?? "", now, "normal", SILVER, 5);
        }
        break;
      }

      case "gameOver": {
        if (allowSpring) this.spring.impulse(0, 155, 0.045, -0.11);
        this.chromatic = 0.9;
        this.flash = 0.36;
        this.flashColor = [255, 59, 92];
        break;
      }

      case "victory": {
        if (allowSpring) this.spring.impulse(0, -110, 0, 0.24);
        this.flash = 0.42;
        this.flashColor = GOLD;
        if (!reducedMotion) {
          this.spawnRing(5, 10, GOLD, 12, 0.7);
          this.pushGridWave(5, 10, GOLD, now, 15, 1.4, 650);
        }
        break;
      }
    }

    if (this.particles.length > 420) {
      this.particles.splice(0, this.particles.length - 420);
    }
  }

  private spawnRing(x: number, y: number, color: RGB, maxRadius: number, maxLife: number) {
    this.particles.push({
      kind: "ring",
      x,
      y,
      vx: 0,
      vy: 0,
      size: 0.25,
      rot: 0,
      vrot: 0,
      age: 0,
      maxLife,
      color,
      gravity: 0,
      drag: 1,
      maxRadius
    });
  }

  private pushCallout(
    text: string,
    detail: string,
    now: number,
    tier: "normal" | "major" | "epic",
    color: RGB,
    anchorY: number
  ) {
    if (this.callouts.length >= 2) this.callouts.shift();
    this.callouts.push({
      id: ++this.calloutId,
      text,
      detail,
      startedAt: now,
      duration: tier === "epic" ? 1400 : tier === "major" ? 1150 : 920,
      tier,
      color,
      anchorY
    });
  }

  update(now: number, targetDanger: number, reducedMotion: boolean) {
    const dt = this.lastTime > 0 ? Math.min(0.033, Math.max(0.001, (now - this.lastTime) / 1000)) : 0.016;
    this.lastTime = now;

    if (reducedMotion) {
      this.spring.reset();
    } else {
      this.spring.step(dt);
    }

    this.danger += (targetDanger - this.danger) * Math.min(1, dt * 5);
    this.heat = Math.max(0, this.heat - dt * 0.13);
    this.chromatic = Math.max(0, this.chromatic - dt * 4.0);
    this.flash = Math.max(0, this.flash - dt * 2.9);
    this.laneBanner = Math.max(0, this.laneBanner - dt * 0.72);

    this.dropBeams = this.dropBeams.filter((b) => now - b.startedAt < b.duration);
    this.clearWaves = this.clearWaves.filter((w) => now - w.startedAt < w.duration);
    this.gridWaves = this.gridWaves.filter((g) => now - g.startedAt < g.duration);
    this.lockPulses = this.lockPulses.filter((p) => now - p.startedAt < p.duration);
    this.syncArcs = this.syncArcs.filter((a) => now - a.startedAt < a.duration);
    this.callouts = this.callouts.filter((c) => now - c.startedAt < c.duration);
    this.backdropSlashes = this.backdropSlashes.filter((s) => now - s.startedAt < s.duration);
    this.backdropPulses = this.backdropPulses.filter((p) => now - p.startedAt < p.duration);

    let write = 0;
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxLife) continue;
      if (p.kind !== "ring") {
        p.vy += p.gravity * dt;
        const dragPow = Math.pow(p.drag, dt * 60);
        p.vx *= dragPow;
        p.vy *= dragPow;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
      }
      this.particles[write++] = p;
    }
    this.particles.length = write;
  }
}
