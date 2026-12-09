import { useEffect, useRef, type RefObject } from "react";
import type { DuoEngine } from "../game/engine";
import type { GameFX } from "../game/fx";
import { GameRenderer } from "../game/renderer";

export function GameCanvas({
  engine,
  fx,
  chassisRef
}: {
  engine: DuoEngine;
  fx: GameFX;
  chassisRef?: RefObject<HTMLDivElement | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const renderer = new GameRenderer(canvasRef.current, engine, fx);
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let animation = 0;

    const draw = (now: number) => {
      const reduced = reducedMotionQuery.matches;
      renderer.draw(now, reduced);

      const chassis = chassisRef?.current;
      if (chassis) {
        const s = fx.spring;
        if (
          reduced ||
          (s.x === 0 && s.y === 0 && s.rot === 0 && s.scale === 1)
        ) {
          chassis.style.transform = "";
        } else {
          chassis.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, 0) rotate(${(
            s.rot * 57.2958
          ).toFixed(3)}deg) scale(${s.scale.toFixed(4)})`;
        }
      }
      animation = requestAnimationFrame(draw);
    };

    animation = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animation);
      if (chassisRef?.current) chassisRef.current.style.transform = "";
    };
  }, [chassisRef, engine, fx]);

  return (
    <canvas
      ref={canvasRef}
      className="board-canvas block h-full w-full"
      aria-label="TETRIS DUO shared 10 by 20 playfield"
    />
  );
}
