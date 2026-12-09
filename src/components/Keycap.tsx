import type { Hand } from "../game/types";

export function Keycap({
  code,
  label,
  hand,
  pressed,
  onPress,
  onRelease,
  wide = false
}: {
  code: string;
  label: string;
  hand: Hand;
  pressed: boolean;
  onPress: (code: string) => void;
  onRelease: (code: string) => void;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      className={`keycap keycap-${hand} ${wide ? "min-w-[68px] text-[10px] tracking-[0.06em]" : ""}`}
      data-active={pressed}
      aria-label={`${hand} hand ${label}`}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        onPress(code);
      }}
      onPointerUp={(event) => {
        event.preventDefault();
        onRelease(code);
      }}
      onPointerCancel={() => onRelease(code)}
      onLostPointerCapture={() => onRelease(code)}
      onContextMenu={(event) => event.preventDefault()}
    >
      {label}
    </button>
  );
}
