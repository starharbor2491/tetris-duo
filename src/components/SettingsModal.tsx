import { Package, RotateCcw, X } from "lucide-react";
import { DEFAULT_SETTINGS, PALETTES } from "../game/constants";
import type { Settings } from "../game/types";
import { useDialogFocus } from "../hooks/useDialogFocus";

export function SettingsModal({
  settings,
  onChange,
  onOpenExtensions,
  onClose
}: {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onOpenExtensions: () => void;
  onClose: () => void;
}) {
  const dialogRef = useDialogFocus();
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value });

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Settings">
      <div ref={dialogRef} className="modal-panel max-w-[540px] p-6">
        <div className="mb-6 flex items-center justify-between border-b border-white/[0.08] pb-4">
          <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-zinc-50">SETTINGS</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
            <X size={16} />
          </button>
        </div>

        <SettingsSection label="PALETTE">
          <div className="grid grid-cols-3 gap-2">
            {(["emerald", "lime", "accessible"] as const).map((palette) => {
              const active = settings.palette === palette;
              return (
                <button
                  key={palette}
                  type="button"
                  onClick={() => update("palette", palette)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    active
                      ? "border-zinc-200 bg-white/[0.08]"
                      : "border-white/[0.08] bg-[#0d0d10] hover:border-white/20"
                  }`}
                >
                  <div className="mb-2.5 flex gap-1.5">
                    <span className="h-3 flex-1 rounded-[3px]" style={{ background: PALETTES[palette].left }} />
                    <span className="h-3 flex-1 rounded-[3px]" style={{ background: PALETTES[palette].right }} />
                  </div>
                  <div className="font-mono text-[10px] font-semibold tracking-[0.05em] text-zinc-200">
                    {PALETTES[palette].name}
                  </div>
                </button>
              );
            })}
          </div>
        </SettingsSection>

        <SettingsSection label="SPACEBAR ACTION">
          <select
            aria-label="Spacebar action"
            className="h-10 w-full rounded-lg border border-white/[0.12] bg-[#0c0c0f] px-3 font-mono text-[12px] text-zinc-100"
            value={settings.spaceAction}
            onChange={(event) => update("spaceAction", event.target.value as Settings["spaceAction"])}
          >
            <option value="left">Left Hand Hard Drop</option>
            <option value="both">Simultaneous Duo Drop (Both Hands)</option>
            <option value="off">Disabled</option>
          </select>
        </SettingsSection>

        <div className="grid gap-5 sm:grid-cols-2">
          <RangeSetting
            label="DAS"
            display={`${settings.das}ms`}
            value={settings.das}
            min={60}
            max={250}
            step={5}
            onChange={(value) => update("das", value)}
          />
          <RangeSetting
            label="ARR"
            display={settings.arr === 0 ? "0ms · INSTANT" : `${settings.arr}ms`}
            value={settings.arr}
            min={0}
            max={100}
            step={1}
            onChange={(value) => update("arr", value)}
          />
        </div>

        <RangeSetting
          label="AUDIO VOLUME"
          display={`${Math.round(settings.sfxVolume * 100)}%`}
          value={Math.round(settings.sfxVolume * 100)}
          min={0}
          max={100}
          step={1}
          onChange={(value) => update("sfxVolume", value / 100)}
        />

        <div className="my-5 grid grid-cols-2 gap-x-6 gap-y-3.5 border-y border-white/[0.08] py-4">
          <Toggle label="Ghost Piece" checked={settings.ghost} onChange={(value) => update("ghost", value)} />
          <Toggle label="Drop Guides" checked={settings.guides} onChange={(value) => update("guides", value)} />
          <Toggle label="Piece Emblems" checked={settings.emblems} onChange={(value) => update("emblems", value)} />
          <Toggle label="Board Physics" checked={settings.recoil} onChange={(value) => update("recoil", value)} />
          <Toggle label="Synth Pulse BGM" checked={settings.bgm} onChange={(value) => update("bgm", value)} />
          <Toggle label="Mute Audio" checked={settings.muted} onChange={(value) => update("muted", value)} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_SETTINGS })}
              className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-100"
            >
              <RotateCcw size={13} />
              RESET
            </button>
            <button
              type="button"
              onClick={onOpenExtensions}
              className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-100"
            >
              <Package size={13} />
              EXTENSIONS
            </button>
          </div>
          <button type="button" onClick={onClose} className="primary-btn h-10 px-6 text-[13px]">
            DONE
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingsSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <div className="section-label mb-2">{label}</div>
      {children}
    </section>
  );
}

function RangeSetting({
  label,
  display,
  value,
  min,
  max,
  step,
  onChange
}: {
  label: string;
  display: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <section className="mb-5">
      <div className="mb-2 flex items-center justify-between">
        <span className="section-label">{label}</span>
        <span className="font-mono text-[11px] font-semibold tabular-nums text-zinc-200">{display}</span>
      </div>
      <input
        aria-label={label}
        className="range-input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </section>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] font-medium text-zinc-200">{label}</span>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        className="switch-btn"
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}
