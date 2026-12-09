import {
  CRYSTALLIZE_MS,
  HIDDEN_ROWS,
  LOCK_DELAY,
  PALETTES,
  PIECE_EMBLEMS,
  VISIBLE_ROWS,
  matrixFor
} from "./constants";
import type { DuoEngine } from "./engine";
import type { GameFX, RGB } from "./fx";
import type { ActivePiece, Hand } from "./types";

const CELL = 44;
const WHITE: RGB = [248, 250, 252];
const TITANIUM: RGB = [118, 125, 134];

const mix = (a: RGB, b: RGB, amount: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * amount),
  Math.round(a[1] + (b[1] - a[1]) * amount),
  Math.round(a[2] + (b[2] - a[2]) * amount)
];

const rgba = (color: RGB, alpha = 1) => `rgba(${color[0]},${color[1]},${color[2]},${alpha})`;

interface VisualTrack {
  pieceId: number;
  x: number;
  y: number;
}

export class GameRenderer {
  private context: CanvasRenderingContext2D;
  private tileCache = new Map<string, HTMLCanvasElement>();
  private dpr = 1;
  private lastNow = 0;
  private visual: Record<Hand, VisualTrack> = {
    left: { pieceId: -1, x: 0, y: 0 },
    right: { pieceId: -1, x: 0, y: 0 }
  };

  constructor(private canvas: HTMLCanvasElement, private engine: DuoEngine, private fx: GameFX) {
    this.context = canvas.getContext("2d")!;
  }

  private handRGB(hand: Hand): RGB {
    const palette = PALETTES[this.engine.settings.palette];
    return [...(hand === "left" ? palette.leftRgb : palette.rightRgb)] as RGB;
  }

  private roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  private drawTile(
    x: number,
    y: number,
    color: RGB,
    active: boolean,
    emblem = "",
    rim = 0,
    lockHeat = 0
  ) {
    if (rim > 0.01 || lockHeat > 0.01) {
      this.paintTile(this.context, x, y, color, active, emblem, rim, lockHeat);
      return;
    }
    const key = `${this.dpr}:${color.join(",")}:${active}:${emblem}:${this.engine.settings.emblems}`;
    let sprite = this.tileCache.get(key);
    if (!sprite) {
      if (this.tileCache.size > 160) this.tileCache.clear();
      sprite = document.createElement("canvas");
      sprite.width = Math.round(CELL * this.dpr);
      sprite.height = Math.round(CELL * this.dpr);
      const sctx = sprite.getContext("2d")!;
      sctx.scale(this.dpr, this.dpr);
      this.paintTile(sctx, 0, 0, color, active, emblem, 0, 0);
      this.tileCache.set(key, sprite);
    }
    this.context.drawImage(sprite, x, y, CELL, CELL);
  }

  private paintTile(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: RGB,
    active: boolean,
    emblem = "",
    rim = 0,
    lockHeat = 0
  ) {
    const pad = 1.5;
    const size = CELL - pad * 2;
    const bx = x + pad;
    const by = y + pad;
    const baseColor = lockHeat > 0 ? mix(color, WHITE, lockHeat * 0.44) : color;
    const topLight = active ? mix(baseColor, WHITE, 0.56) : mix(baseColor, WHITE, 0.38);
    const midShade = active ? mix(baseColor, [0, 0, 0], 0.14) : mix(baseColor, [0, 0, 0], 0.24);
    const deepShade = active ? mix(baseColor, [0, 0, 0], 0.48) : mix(baseColor, [0, 0, 0], 0.58);

    ctx.save();

    const bodyGrad = ctx.createLinearGradient(bx, by, bx + size, by + size);
    bodyGrad.addColorStop(0, rgba(topLight));
    bodyGrad.addColorStop(0.16, rgba(baseColor));
    bodyGrad.addColorStop(0.76, rgba(midShade));
    bodyGrad.addColorStop(1, rgba(deepShade));
    this.roundedPath(ctx, bx, by, size, size, 4);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    ctx.save();
    this.roundedPath(ctx, bx, by, size, size, 4);
    ctx.clip();

    ctx.fillStyle = `rgba(255,255,255,${active ? 0.36 : 0.24})`;
    ctx.fillRect(bx, by, size, 3);
    ctx.fillStyle = `rgba(255,255,255,${active ? 0.16 : 0.1})`;
    ctx.fillRect(bx, by, 2.5, size);
    ctx.fillStyle = `rgba(0,0,0,${active ? 0.34 : 0.42})`;
    ctx.fillRect(bx, by + size - 3.5, size, 3.5);
    ctx.fillStyle = `rgba(0,0,0,${active ? 0.2 : 0.28})`;
    ctx.fillRect(bx + size - 2.5, by, 2.5, size);

    const inset = 5.5;
    const innerSize = size - inset * 2;
    const innerGrad = ctx.createLinearGradient(bx + inset, by + inset, bx + inset, by + inset + innerSize);
    if (active) {
      innerGrad.addColorStop(0, rgba(mix(baseColor, WHITE, 0.28), 0.92));
      innerGrad.addColorStop(1, rgba(mix(baseColor, [0, 0, 0], 0.16), 0.92));
    } else {
      innerGrad.addColorStop(0, rgba(mix(baseColor, WHITE, 0.08), 0.9));
      innerGrad.addColorStop(1, rgba(mix(baseColor, [0, 0, 0], 0.22), 0.9));
    }
    this.roundedPath(ctx, bx + inset, by + inset, innerSize, innerSize, 2);
    ctx.fillStyle = innerGrad;
    ctx.fill();

    ctx.strokeStyle = `rgba(255,255,255,${active ? 0.24 : 0.12})`;
    ctx.lineWidth = 0.75;
    ctx.stroke();

    ctx.fillStyle = `rgba(255,255,255,${active ? 0.78 : 0.42})`;
    ctx.fillRect(bx + 3, by + 3, 4.5, 1.5);
    ctx.restore();

    this.roundedPath(ctx, bx + 0.4, by + 0.4, size - 0.8, size - 0.8, 4);
    ctx.strokeStyle = `rgba(255,255,255,${active ? 0.36 : 0.15})`;
    ctx.lineWidth = 0.8;
    ctx.stroke();

    if (rim > 0.01) {
      this.roundedPath(ctx, bx - 0.5, by - 0.5, size + 1, size + 1, 4.5);
      ctx.strokeStyle = rgba(WHITE, Math.min(1, rim * 0.95));
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (emblem && this.engine.settings.emblems) {
      ctx.fillStyle = active ? "rgba(8,10,12,0.52)" : "rgba(0,0,0,0.28)";
      ctx.font = "700 11px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(emblem, x + CELL / 2, y + CELL / 2 + 0.5);
    }

    ctx.restore();
  }

  private drawElasticDotMatrix(now: number, reducedMotion: boolean) {
    const ctx = this.context;
    const waves = reducedMotion ? [] : this.fx.gridWaves;

    for (let gx = 1; gx < this.engine.width; gx += 1) {
      for (let gy = 1; gy < VISIBLE_ROWS; gy += 1) {
        let ox = 0;
        let oy = 0;
        let energy = 0;
        let tint: RGB = WHITE;

        for (let i = 0; i < waves.length; i += 1) {
          const w = waves[i];
          const t = (now - w.startedAt) / w.duration;
          if (t < 0 || t >= 1) continue;
          const dx = gx - w.x;
          const dy = gy - w.y;
          const dist = Math.hypot(dx, dy);
          const waveRadius = t * w.maxRadius;
          const band = 1.85;
          const delta = Math.abs(dist - waveRadius);
          if (delta < band && dist > 0.001) {
            const bell = Math.cos((delta / band) * (Math.PI / 2));
            const power = bell * bell * (1 - t) * w.strength;
            ox += (dx / dist) * power * 5.2;
            oy += (dy / dist) * power * 5.2;
            if (power > energy) {
              energy = power;
              tint = w.color;
            }
          }
        }

        const px = gx * CELL + ox;
        const py = gy * CELL + oy;
        if (energy > 0.04) {
          const dotSize = 1.6 + Math.min(2.6, energy * 2.4);
          ctx.fillStyle = rgba(mix(tint, WHITE, 0.35), Math.min(0.92, 0.14 + energy * 0.85));
          ctx.fillRect(px - dotSize / 2, py - dotSize / 2, dotSize, dotSize);
        } else {
          ctx.fillStyle = "rgba(255,255,255,0.085)";
          ctx.fillRect(px - 0.75, py - 0.75, 1.5, 1.5);
        }
      }
    }
  }

  private drawGuides(piece: ActivePiece, visX: number, visY: number, ghostY: number) {
    const color = this.handRGB(piece.hand);
    const matrix = matrixFor(piece.type, piece.rotation);
    const ctx = this.context;
    const colBottom = new Map<number, number>();
    const colGhostTop = new Map<number, number>();

    matrix.forEach((row, ly) =>
      row.forEach((val, lx) => {
        if (!val) return;
        const gx = piece.x + lx;
        const bottom = visY + ly - HIDDEN_ROWS + 1;
        const gTop = ghostY + ly - HIDDEN_ROWS;
        colBottom.set(gx, Math.max(colBottom.get(gx) ?? -99, bottom));
        colGhostTop.set(gx, Math.min(colGhostTop.get(gx) ?? 99, gTop));
      })
    );

    ctx.save();
    for (const [col, startRow] of colBottom.entries()) {
      const endRow = colGhostTop.get(col) ?? startRow;
      if (endRow <= startRow - 0.15) continue;
      const px = (col + (visX - piece.x)) * CELL;
      const y1 = Math.max(0, startRow * CELL);
      const y2 = Math.min(VISIBLE_ROWS * CELL, endRow * CELL + CELL * 0.25);
      if (y2 <= y1) continue;

      const shaft = ctx.createLinearGradient(0, y1, 0, y2);
      shaft.addColorStop(0, rgba(color, 0.095));
      shaft.addColorStop(1, rgba(color, 0.02));
      ctx.fillStyle = shaft;
      ctx.fillRect(px + 2, y1, CELL - 4, y2 - y1);

      const rail = ctx.createLinearGradient(0, y1, 0, y2);
      rail.addColorStop(0, rgba(color, 0.25));
      rail.addColorStop(1, rgba(color, 0.04));
      ctx.fillStyle = rail;
      ctx.fillRect(px + CELL / 2 - 0.5, y1, 1, y2 - y1);
    }
    ctx.restore();
  }

  private drawGhost(piece: ActivePiece, ghostY: number) {
    const ctx = this.context;
    const color = this.handRGB(piece.hand);
    const matrix = matrixFor(piece.type, piece.rotation);
    ctx.save();
    matrix.forEach((row, ly) =>
      row.forEach((val, lx) => {
        if (!val) return;
        const x = (piece.x + lx) * CELL;
        const y = (ghostY + ly - HIDDEN_ROWS) * CELL;
        if (y < 0) return;

        this.roundedPath(ctx, x + 3, y + 3, CELL - 6, CELL - 6, 3.5);
        ctx.fillStyle = rgba(color, 0.08);
        ctx.fill();

        const len = 8.5;
        const pad = 4;
        ctx.strokeStyle = rgba(color, 0.65);
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        ctx.moveTo(x + pad + len, y + pad);
        ctx.lineTo(x + pad, y + pad);
        ctx.lineTo(x + pad, y + pad + len);

        ctx.moveTo(x + CELL - pad - len, y + pad);
        ctx.lineTo(x + CELL - pad, y + pad);
        ctx.lineTo(x + CELL - pad, y + pad + len);

        ctx.moveTo(x + pad, y + CELL - pad - len);
        ctx.lineTo(x + pad, y + CELL - pad);
        ctx.lineTo(x + pad + len, y + CELL - pad);

        ctx.moveTo(x + CELL - pad - len, y + CELL - pad);
        ctx.lineTo(x + CELL - pad, y + CELL - pad);
        ctx.lineTo(x + CELL - pad, y + CELL - pad - len);
        ctx.stroke();
      })
    );
    ctx.restore();
  }

  private drawLockFuse(piece: ActivePiece, visX: number, visY: number, now: number) {
    if (piece.lockStarted === null) return;
    const progress = Math.min(1, Math.max(0, (now - piece.lockStarted) / LOCK_DELAY));
    const cells = this.engine.cells(piece);
    const dx = visX - piece.x;
    const dy = visY - piece.y;
    const minX = (Math.min(...cells.map((c) => c.x)) + dx) * CELL + 2;
    const maxX = (Math.max(...cells.map((c) => c.x)) + 1 + dx) * CELL - 2;
    const maxY = (Math.max(...cells.map((c) => c.y)) - HIDDEN_ROWS + 1 + dy) * CELL;
    const width = maxX - minX;
    const barY = Math.min(VISIBLE_ROWS * CELL - 4, maxY + 3);
    const color = this.handRGB(piece.hand);

    const ctx = this.context;
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(minX, barY, width, 2.5);
    ctx.fillStyle = rgba(mix(color, WHITE, progress * 0.55), 0.96);
    ctx.fillRect(minX, barY, width * (1 - progress), 2.5);
    ctx.restore();
  }

  private drawSyncEdge(now: number, width: number, height: number) {
    if (this.engine.phase !== "playing") return;
    const sw = this.engine.syncWindowState(now);
    if (!sw) return;
    const color = this.handRGB(sw.hand);
    const ctx = this.context;
    const barH = height * sw.progress;
    const edgeW = 4;
    const edgeX = sw.hand === "left" ? 0 : width - edgeW;

    ctx.save();
    const grad = ctx.createLinearGradient(0, height - barH, 0, height);
    grad.addColorStop(0, rgba(WHITE, 0.98));
    grad.addColorStop(0.2, rgba(color, 0.95));
    grad.addColorStop(1, rgba(color, 0.2));
    ctx.fillStyle = grad;
    ctx.fillRect(edgeX, height - barH, edgeW, barH);

    // Radiant plasma bleed into the well edge
    const glowW = 36;
    const glowX = sw.hand === "left" ? 0 : width - glowW;
    const glow = ctx.createLinearGradient(
      sw.hand === "left" ? 0 : width,
      0,
      sw.hand === "left" ? glowW : width - glowW,
      0
    );
    glow.addColorStop(0, rgba(color, 0.28 * sw.progress));
    glow.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(glowX, height - barH, glowW, barH);
    ctx.restore();
  }

  private drawDropBeams(now: number) {
    const ctx = this.context;
    for (const beam of this.fx.dropBeams) {
      const t = (now - beam.startedAt) / beam.duration;
      if (t < 0 || t >= 1) continue;
      const easeOut = 1 - Math.pow(1 - t, 2.3);
      const alpha = Math.max(0, 1 - easeOut) * beam.intensity;
      const x = beam.x * CELL;
      const y1 = Math.max(0, (beam.fromY + (beam.toY - beam.fromY) * easeOut * 0.52) * CELL);
      const y2 = Math.min(VISIBLE_ROWS * CELL, beam.toY * CELL);
      if (y2 <= y1) continue;

      ctx.save();
      const grad = ctx.createLinearGradient(0, y1, 0, y2);
      grad.addColorStop(0, rgba(beam.color, 0));
      grad.addColorStop(0.55, rgba(beam.color, alpha * 0.34));
      grad.addColorStop(0.92, rgba(WHITE, alpha * 0.58));
      grad.addColorStop(1, rgba(WHITE, alpha * 0.85));
      ctx.fillStyle = grad;
      ctx.fillRect(x + 1.5, y1, CELL - 3, y2 - y1);

      // Sharp twin kinetic speed rails
      ctx.fillStyle = rgba(WHITE, alpha * 0.52);
      ctx.fillRect(x + CELL * 0.5 - 0.75, y1, 1.5, y2 - y1);
      ctx.fillStyle = rgba(beam.color, alpha * 0.5);
      ctx.fillRect(x + 3, y1, 1, y2 - y1);
      ctx.fillRect(x + CELL - 4, y1, 1, y2 - y1);

      // Landing hot-contact horizontal flare
      ctx.fillStyle = rgba(WHITE, alpha * 0.9);
      ctx.fillRect(x - 2, y2 - 2, CELL + 4, 2.5);
      ctx.restore();
    }
  }

  private drawLockPulses(now: number) {
    const ctx = this.context;
    for (const pulse of this.fx.lockPulses) {
      const t = (now - pulse.startedAt) / pulse.duration;
      if (t < 0 || t >= 1) continue;
      const ease = 1 - Math.pow(1 - t, 3);
      const expand = ease * 8;
      const alpha = (1 - ease) * 0.85;
      const x = pulse.x * CELL - expand;
      const y = pulse.y * CELL - expand;
      const size = CELL + expand * 2;
      ctx.save();
      this.roundedPath(ctx, x + 2, y + 2, size - 4, size - 4, 5);
      ctx.strokeStyle = rgba(mix(pulse.color, WHITE, 1 - ease), alpha);
      ctx.lineWidth = 2 * (1 - ease * 0.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawClearWaves(now: number, width: number) {
    const ctx = this.context;
    for (const wave of this.fx.clearWaves) {
      const t = (now - wave.startedAt) / wave.duration;
      if (t < 0 || t >= 1) continue;
      const y = wave.row * CELL;
      const alpha = Math.pow(1 - t, 1.45);
      const thickness = CELL * (t < 0.16 ? 1.25 : Math.max(0.08, 1.25 * (1 - t)));
      const cy = y + CELL / 2;

      ctx.save();
      const grad = ctx.createLinearGradient(0, cy - thickness * 0.7, 0, cy + thickness * 0.7);
      grad.addColorStop(0, rgba(wave.color, 0));
      grad.addColorStop(0.3, rgba(wave.color, alpha * 0.72 * wave.intensity));
      grad.addColorStop(0.5, rgba(WHITE, Math.min(1, alpha * 1.15 * wave.intensity)));
      grad.addColorStop(0.7, rgba(wave.color, alpha * 0.72 * wave.intensity));
      grad.addColorStop(1, rgba(wave.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, cy - thickness * 0.7, width, thickness * 1.4);

      ctx.fillStyle = rgba(WHITE, alpha * 0.96);
      ctx.fillRect(0, cy - 1.5, width, 3);
      ctx.restore();
    }
  }

  private drawSyncArcs(now: number) {
    const ctx = this.context;
    const leftRgb = this.handRGB("left");
    const rightRgb = this.handRGB("right");
    for (const arc of this.fx.syncArcs) {
      const t = (now - arc.startedAt) / arc.duration;
      if (t < 0 || t >= 1) continue;
      const alpha = Math.pow(1 - t, 1.35);
      const x1 = arc.p1.x * CELL;
      const y1 = arc.p1.y * CELL;
      const x2 = arc.p2.x * CELL;
      const y2 = arc.p2.y * CELL;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / dist;
      const ny = dx / dist;

      ctx.save();
      const grad = ctx.createLinearGradient(x1, y1, x2, y2);
      grad.addColorStop(0, rgba(leftRgb, alpha));
      grad.addColorStop(0.5, rgba(WHITE, alpha));
      grad.addColorStop(1, rgba(rightRgb, alpha));

      const segments = 16;
      for (let strand = 0; strand < 2; strand += 1) {
        ctx.beginPath();
        for (let i = 0; i <= segments; i += 1) {
          const ratio = i / segments;
          const envelope = Math.sin(ratio * Math.PI);
          const wave =
            Math.sin(ratio * 13 + now * 0.05 + arc.seed + strand * 2.2) *
            envelope *
            (strand === 0 ? 12 : 21) *
            arc.intensity *
            (1 - t * 0.45);
          const px = x1 + dx * ratio + nx * wave;
          const py = y1 + dy * ratio + ny * wave;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = strand === 0 ? rgba(WHITE, alpha * 0.96) : grad;
        ctx.lineWidth = strand === 0 ? 2.6 : 4.6;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
      }

      for (const [nxPos, nyPos, col] of [
        [x1, y1, leftRgb],
        [x2, y2, rightRgb]
      ] as const) {
        ctx.beginPath();
        ctx.arc(nxPos, nyPos, 6 + (1 - alpha) * 10, 0, Math.PI * 2);
        ctx.fillStyle = rgba(col, alpha * 0.38);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(nxPos, nyPos, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = rgba(WHITE, alpha);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawParticles() {
    const ctx = this.context;
    for (const p of this.fx.particles) {
      const progress = p.age / p.maxLife;
      const alpha = Math.max(0, 1 - progress * progress);
      const px = p.x * CELL;
      const py = p.y * CELL;

      ctx.save();
      if (p.kind === "ring") {
        const radius = (p.size + (p.maxRadius ?? 2) * (1 - Math.pow(1 - progress, 3))) * CELL;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(p.color, alpha * 0.88);
        ctx.lineWidth = Math.max(0.8, 3 * (1 - progress));
        ctx.stroke();
      } else if (p.kind === "spark") {
        const tailScale = 0.025;
        const tx = px - p.vx * CELL * tailScale;
        const ty = py - p.vy * CELL * tailScale;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(px, py);
        ctx.strokeStyle = rgba(p.color, alpha);
        ctx.lineWidth = p.size * (1 - progress * 0.42);
        ctx.lineCap = "round";
        ctx.stroke();
      } else {
        const s = p.size * (1 - progress * 0.42);
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = rgba(p.color, 1);
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.fillStyle = "rgba(255,255,255,0.48)";
        ctx.fillRect(-s / 2, -s / 2, s, Math.max(1, s * 0.3));
      }
      ctx.restore();
    }
  }

  private drawCallouts(now: number, width: number) {
    const ctx = this.context;
    for (const callout of this.fx.callouts) {
      const t = (now - callout.startedAt) / callout.duration;
      if (t < 0 || t >= 1) continue;

      const enter = Math.min(1, t / 0.13);
      const overshoot = 1 + Math.sin(enter * Math.PI) * (callout.tier === "epic" ? 0.2 : 0.11);
      const exit = t > 0.68 ? Math.max(0, 1 - (t - 0.68) / 0.32) : 1;
      const alpha = Math.min(1, enter * 2.3) * exit;
      const floatY = callout.anchorY * CELL - t * 38;
      const cx = width / 2;

      const fontSize = callout.tier === "epic" ? 32 : callout.tier === "major" ? 25 : 19;

      ctx.save();
      ctx.translate(cx, floatY);
      ctx.scale(overshoot, overshoot);
      ctx.globalAlpha = alpha;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 ${fontSize}px 'Bricolage Grotesque Variable', sans-serif`;

      ctx.shadowColor = "rgba(0,0,0,0.92)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 3;

      if (callout.tier !== "normal" && t < 0.38) {
        const split = (1 - t / 0.38) * (callout.tier === "epic" ? 4 : 2.2);
        ctx.fillStyle = rgba(this.handRGB("left"), 0.6);
        ctx.fillText(callout.text, -split, 0);
        ctx.fillStyle = rgba(this.handRGB("right"), 0.6);
        ctx.fillText(callout.text, split, 0);
      }

      ctx.fillStyle = callout.tier === "epic" ? rgba(WHITE, 1) : rgba(mix(callout.color, WHITE, 0.55), 1);
      ctx.fillText(callout.text, 0, 0);

      if (callout.detail) {
        ctx.shadowBlur = 12;
        ctx.font = "700 11px 'IBM Plex Mono', monospace";
        ctx.fillStyle = rgba(callout.color, 0.98);
        ctx.fillText(callout.detail, 0, fontSize * 0.72);
      }
      ctx.restore();
    }
  }

  private updateVisualTrack(hand: Hand, piece: ActivePiece | null, dt: number, reducedMotion: boolean) {
    const track = this.visual[hand];
    if (!piece) {
      track.pieceId = -1;
      return;
    }
    if (reducedMotion || track.pieceId !== piece.id) {
      track.pieceId = piece.id;
      track.x = piece.x;
      track.y = piece.y;
      return;
    }
    const factor = 1 - Math.exp(-44 * dt);
    track.x += (piece.x - track.x) * factor;
    track.y += (piece.y - track.y) * factor;
    if (Math.abs(track.x - piece.x) < 0.01) track.x = piece.x;
    if (Math.abs(track.y - piece.y) < 0.01) track.y = piece.y;
  }

  draw(now: number, reducedMotion = false) {
    const dt = this.lastNow > 0 ? Math.min(0.033, Math.max(0.001, (now - this.lastNow) / 1000)) : 0.016;
    this.lastNow = now;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const width = this.engine.width * CELL;
    const height = VISIBLE_ROWS * CELL;
    const pixelW = Math.round(width * dpr);
    const pixelH = Math.round(height * dpr);
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH || this.dpr !== dpr) {
      this.dpr = dpr;
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
      this.tileCache.clear();
    }

    const ctx = this.context;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Matte obsidian well surface
    const wellGrad = ctx.createLinearGradient(0, 0, 0, height);
    wellGrad.addColorStop(0, "#0C0C0F");
    wellGrad.addColorStop(0.5, "#09090B");
    wellGrad.addColorStop(1, "#0B0B0E");
    ctx.fillStyle = wellGrad;
    ctx.fillRect(0, 0, width, height);

    // Danger redline warmth at ceiling
    if (this.fx.danger > 0.02 && this.engine.phase === "playing") {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.009);
      const dangerAlpha = this.fx.danger * (0.14 + pulse * 0.14);
      const dangerGrad = ctx.createLinearGradient(0, 0, 0, CELL * 5);
      dangerGrad.addColorStop(0, `rgba(255,59,92,${dangerAlpha})`);
      dangerGrad.addColorStop(1, "rgba(255,59,92,0)");
      ctx.fillStyle = dangerGrad;
      ctx.fillRect(0, 0, width, CELL * 5);

      ctx.fillStyle = `rgba(255,59,92,${0.38 + pulse * 0.45})`;
      ctx.fillRect(0, 0, width, 2);
      for (let row = 0; row < 4; row += 1) {
        const tickY = row * CELL + CELL * 0.5;
        ctx.fillRect(0, tickY - 1, 5, 2);
        ctx.fillRect(width - 5, tickY - 1, 5, 2);
      }
    }

    // Track active piece positions & collect dynamic light emitters
    const pieceLights: { x: number; y: number; color: RGB }[] = [];
    for (const hand of ["left", "right"] as Hand[]) {
      const piece = this.engine.hands[hand].active;
      this.updateVisualTrack(hand, piece, dt, reducedMotion);
      if (!piece) continue;
      const track = this.visual[hand];
      const cells = this.engine.cells(piece);
      const avgGridX = cells.reduce((s, c) => s + c.x, 0) / cells.length + (track.x - piece.x) + 0.5;
      const avgGridY = cells.reduce((s, c) => s + c.y, 0) / cells.length + (track.y - piece.y) - HIDDEN_ROWS + 0.5;
      const col = this.handRGB(hand);
      pieceLights.push({ x: avgGridX, y: avgGridY, color: col });

      const glow = ctx.createRadialGradient(
        avgGridX * CELL,
        avgGridY * CELL,
        4,
        avgGridX * CELL,
        avgGridY * CELL,
        CELL * 4.5
      );
      glow.addColorStop(0, rgba(col, 0.135));
      glow.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }

    // Elastic shock-reactive dot matrix
    this.drawElasticDotMatrix(now, reducedMotion);

    // Subtle center lane divider while spawn sides are dedicated
    if (!this.engine.randomSides) {
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(width / 2 + 0.5, 8);
      ctx.lineTo(width / 2 + 0.5, height - 8);
      ctx.stroke();
      ctx.restore();
    } else if (this.fx.laneBanner > 0.01) {
      ctx.fillStyle = `rgba(255,255,255,${this.fx.laneBanner * 0.14})`;
      ctx.fillRect(0, 0, width, CELL * 2.5);
    }

    // Hard drop slam curtains
    this.drawDropBeams(now);

    // Ambient occlusion shadows cast beneath locked overhangs
    ctx.fillStyle = "rgba(0,0,0,0.48)";
    for (let y = HIDDEN_ROWS; y < this.engine.rows - 1; y += 1) {
      for (let x = 0; x < this.engine.width; x += 1) {
        if (this.engine.board[y][x] && !this.engine.board[y + 1][x]) {
          ctx.fillRect(x * CELL + 2, (y + 1 - HIDDEN_ROWS) * CELL, CELL - 4, 4);
        }
      }
    }

    // Quenched monochrome titanium locked stack + dynamic proximity rim-lighting from nearby active pieces
    for (let y = HIDDEN_ROWS; y < this.engine.rows; y += 1) {
      const visY = y - HIDDEN_ROWS;
      for (let x = 0; x < this.engine.width; x += 1) {
        const cell = this.engine.board[y][x];
        if (!cell) continue;
        const age = now - cell.lockedAt;
        const crystallizing = age >= 0 && age < CRYSTALLIZE_MS;
        let color: RGB = TITANIUM;
        let rim = 0;
        if (crystallizing) {
          const drain = age / CRYSTALLIZE_MS;
          const easedDrain = 1 - Math.pow(1 - drain, 2.2);
          const handCol = this.handRGB(cell.hand);
          color = mix(handCol, TITANIUM, easedDrain);
          const snap = Math.max(0, 1 - age / 85) * 0.88;
          color = mix(color, WHITE, snap);
          rim = Math.max(0, 1 - drain * 1.15);
        }
        this.drawTile(x * CELL, visY * CELL, color, false, "", rim, 0);

        // Subtle dynamic light reflection on titanium blocks close to active glowing pieces
        if (!crystallizing && pieceLights.length) {
          for (let i = 0; i < pieceLights.length; i += 1) {
            const light = pieceLights[i];
            const dist = Math.hypot(x + 0.5 - light.x, visY + 0.5 - light.y);
            if (dist < 3.4) {
              const reflect = Math.pow(1 - dist / 3.4, 2) * 0.28;
              ctx.strokeStyle = rgba(light.color, reflect);
              ctx.lineWidth = 1.25;
              this.roundedPath(ctx, x * CELL + 2, visY * CELL + 2, CELL - 4, CELL - 4, 3.5);
              ctx.stroke();
            }
          }
        }
      }
    }

    // Lock crystallization pulses
    this.drawLockPulses(now);

    // Active pieces: drop guides & laser-etched ghost silhouettes
    for (const hand of ["left", "right"] as Hand[]) {
      const piece = this.engine.hands[hand].active;
      if (!piece) continue;
      const track = this.visual[hand];
      const gy = this.engine.ghostY(hand);
      if (this.engine.settings.guides) this.drawGuides(piece, track.x, track.y, gy);
      if (this.engine.settings.ghost) this.drawGhost(piece, gy);
    }

    // Active pieces: luminous machined tiles + grounded lock-delay fuse
    for (const hand of ["left", "right"] as Hand[]) {
      const piece = this.engine.hands[hand].active;
      if (!piece) continue;
      const track = this.visual[hand];
      const dx = track.x - piece.x;
      const dy = track.y - piece.y;
      const color = this.handRGB(hand);
      const lockHeat =
        piece.lockStarted !== null ? Math.min(1, Math.max(0, (now - piece.lockStarted) / LOCK_DELAY)) : 0;

      for (const cell of this.engine.cells(piece)) {
        const visY = cell.y + dy - HIDDEN_ROWS;
        if (visY < -0.9) continue;
        this.drawTile((cell.x + dx) * CELL, visY * CELL, color, true, PIECE_EMBLEMS[piece.type], 0, lockHeat);
      }
      this.drawLockFuse(piece, track.x, track.y, now);
    }

    // Line clear razor cuts, sync plasma arcs, and physical particles
    this.drawClearWaves(now, width);
    this.drawSyncArcs(now);
    this.drawParticles();

    // Live Sync Window border charge indicator
    this.drawSyncEdge(now, width, height);

    // Brief optical flash & chromatic border punch on epic clears
    if (this.fx.flash > 0.01 && !reducedMotion) {
      ctx.fillStyle = rgba(this.fx.flashColor, this.fx.flash * 0.24);
      ctx.fillRect(0, 0, width, height);
    }
    if (this.fx.chromatic > 0.05 && !reducedMotion) {
      const a = Math.min(0.7, this.fx.chromatic * 0.55);
      ctx.strokeStyle = rgba(this.handRGB("left"), a);
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, width - 3, height - 3);
      ctx.strokeStyle = rgba(this.handRGB("right"), a);
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, width - 8, height - 8);
    }

    // Kinetic flow heat rails along bottom edges when chaining combos
    if (this.fx.heat > 0.18 && this.engine.phase === "playing") {
      const railH = Math.min(height, height * this.fx.heat * 0.55);
      const alpha = Math.min(0.55, (this.fx.heat - 0.18) * 0.7);
      const lg = ctx.createLinearGradient(0, height - railH, 0, height);
      lg.addColorStop(0, rgba(this.handRGB("left"), 0));
      lg.addColorStop(1, rgba(this.handRGB("left"), alpha));
      ctx.fillStyle = lg;
      ctx.fillRect(0, height - railH, 2, railH);

      const rg = ctx.createLinearGradient(0, height - railH, 0, height);
      rg.addColorStop(0, rgba(this.handRGB("right"), 0));
      rg.addColorStop(1, rgba(this.handRGB("right"), alpha));
      ctx.fillStyle = rg;
      ctx.fillRect(width - 2, height - railH, 2, railH);
    }

    if (this.engine.phase === "playing") {
      this.drawCallouts(now, width);
    }

    ctx.restore();
  }
}
