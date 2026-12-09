import { useEffect, useRef } from "react";
import { HIDDEN_ROWS, PALETTES, VISIBLE_ROWS } from "../game/constants";
import type { DuoEngine } from "../game/engine";
import type { GameFX } from "../game/fx";
import type { PaletteName } from "../game/types";

interface Ember {
  x: number;
  y: number;
  vy: number;
  size: number;
  side: "left" | "right";
  alpha: number;
}

export function KineticBackdrop({
  engine,
  fx,
  palette
}: {
  engine: DuoEngine;
  fx: GameFX;
  palette: PaletteName;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let leftLightY = 0.35;
    let rightLightY = 0.35;
    let lastNow = performance.now();

    const embers: Ember[] = Array.from({ length: 42 }, (_, idx) => {
      const side = idx % 2 === 0 ? "left" : "right";
      return {
        x: side === "left" ? Math.random() * 0.36 : 0.64 + Math.random() * 0.36,
        y: Math.random(),
        vy: 0.014 + Math.random() * 0.028,
        size: 1 + Math.random() * 1.8,
        side,
        alpha: 0.14 + Math.random() * 0.34
      };
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      if (!document.hidden && width > 0 && height > 0) {
        const pal = PALETTES[paletteRef.current];
        const [lr, lg, lb] = pal.leftRgb;
        const [rr, rg, rb] = pal.rightRgb;

        const leftPiece = engine.hands.left.active;
        const rightPiece = engine.hands.right.active;
        const targetLeftY = leftPiece
          ? Math.max(0.12, Math.min(0.88, (leftPiece.y - HIDDEN_ROWS) / VISIBLE_ROWS))
          : 0.35;
        const targetRightY = rightPiece
          ? Math.max(0.12, Math.min(0.88, (rightPiece.y - HIDDEN_ROWS) / VISIBLE_ROWS))
          : 0.35;
        leftLightY += (targetLeftY - leftLightY) * 0.08;
        rightLightY += (targetRightY - rightLightY) * 0.08;

        ctx.fillStyle = "#09090B";
        ctx.fillRect(0, 0, width, height);

        const heat = fx.heat;
        const baseAlpha = 0.085 + heat * 0.095;
        const radius = Math.max(width, height) * 0.56;

        // Left hemisphere ambient studio spill
        const leftGlow = ctx.createRadialGradient(
          width * 0.15,
          height * leftLightY,
          0,
          width * 0.15,
          height * leftLightY,
          radius
        );
        leftGlow.addColorStop(0, `rgba(${lr},${lg},${lb},${baseAlpha})`);
        leftGlow.addColorStop(0.55, `rgba(${lr},${lg},${lb},${baseAlpha * 0.25})`);
        leftGlow.addColorStop(1, "rgba(9,9,11,0)");
        ctx.fillStyle = leftGlow;
        ctx.fillRect(0, 0, width, height);

        // Right hemisphere ambient studio spill
        const rightGlow = ctx.createRadialGradient(
          width * 0.85,
          height * rightLightY,
          0,
          width * 0.85,
          height * rightLightY,
          radius
        );
        rightGlow.addColorStop(0, `rgba(${rr},${rg},${rb},${baseAlpha})`);
        rightGlow.addColorStop(0.55, `rgba(${rr},${rg},${rb},${baseAlpha * 0.25})`);
        rightGlow.addColorStop(1, "rgba(9,9,11,0)");
        ctx.fillStyle = rightGlow;
        ctx.fillRect(0, 0, width, height);

        if (!reducedMotion) {
          // Subtle upward-drifting kinetic embers in outer periphery (accelerate with combo heat!)
          const speedBoost = 1 + heat * 4.5;
          for (let i = 0; i < embers.length; i += 1) {
            const e = embers[i];
            e.y -= e.vy * speedBoost * dt;
            if (e.y < -0.02) {
              e.y = 1.02;
              e.x = e.side === "left" ? Math.random() * 0.34 : 0.66 + Math.random() * 0.34;
            }
            const ex = e.x * width;
            const ey = e.y * height;
            const a = e.alpha * (0.45 + heat * 0.9);
            const [r, g, b] = e.side === "left" ? [lr, lg, lb] : [rr, rg, rb];
            ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
            if (heat > 0.25) {
              ctx.fillRect(ex, ey, e.size, e.size + heat * 10);
            } else {
              ctx.fillRect(ex, ey, e.size, e.size);
            }
          }

          // Full-viewport horizontal horizon slashes synced with cleared board rows
          for (const slash of fx.backdropSlashes) {
            const t = (now - slash.startedAt) / slash.duration;
            if (t < 0 || t >= 1) continue;
            const ease = 1 - Math.pow(1 - t, 2.5);
            const alpha = Math.max(0, (1 - ease) * 0.62 * slash.intensity);
            const y = height * (0.14 + slash.rowRatio * 0.76);
            const bandH = Math.max(2, (1 - ease) * 32 * slash.intensity);
            const [r, g, b] = slash.color;

            const grad = ctx.createLinearGradient(0, y - bandH, 0, y + bandH);
            grad.addColorStop(0, `rgba(${r},${g},${b},0)`);
            grad.addColorStop(0.5, `rgba(${r},${g},${b},${alpha})`);
            grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
            ctx.fillStyle = grad;
            ctx.fillRect(0, y - bandH, width, bandH * 2);

            ctx.fillStyle = `rgba(255,255,255,${alpha * 0.75})`;
            ctx.fillRect(0, y - 0.75, width, 1.5);
          }

          // Concentric architectural stage shock rings on hard drops & Duo Syncs
          for (const pulse of fx.backdropPulses) {
            const t = (now - pulse.startedAt) / pulse.duration;
            if (t < 0 || t >= 1) continue;
            const ease = 1 - Math.pow(1 - t, 3);
            const alpha = Math.max(0, (1 - ease) * 0.3 * pulse.intensity);
            const [r, g, b] = pulse.color;
            const cx = width * pulse.xRatio;
            const cy = height * pulse.yRatio;
            const rad = 80 + ease * Math.max(width, height) * 0.55;

            ctx.beginPath();
            ctx.arc(cx, cy, rad, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
            ctx.lineWidth = Math.max(1, (1 - ease) * 3.8);
            ctx.stroke();
          }

          // Danger redline peripheral pulse when stack approaches top
          if (fx.danger > 0.05 && engine.phase === "playing") {
            const heartbeat = 0.5 + 0.5 * Math.sin(now * 0.0085);
            const dAlpha = fx.danger * (0.09 + heartbeat * 0.13);
            const dangerVig = ctx.createRadialGradient(
              width / 2,
              height / 2,
              Math.min(width, height) * 0.25,
              width / 2,
              height / 2,
              Math.max(width, height) * 0.75
            );
            dangerVig.addColorStop(0, "rgba(255,35,68,0)");
            dangerVig.addColorStop(1, `rgba(255,35,68,${dAlpha})`);
            ctx.fillStyle = dangerVig;
            ctx.fillRect(0, 0, width, height);
          }
        }
      }
      if (!reducedMotion) raf = requestAnimationFrame(render);
    };

    if (reducedMotion) render(performance.now());
    else raf = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [engine, fx]);

  return <canvas ref={canvasRef} className="kinetic-backdrop" aria-hidden="true" />;
}
