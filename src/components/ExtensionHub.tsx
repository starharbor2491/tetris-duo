import { useState } from "react";
import { Check, ChevronDown, Copy, Download, ExternalLink, X } from "lucide-react";
import packageJson from "../../package.json";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { downloadExtension } from "../lib/downloadExtension";

type BrowserTab = "chrome" | "safari";

const manifests = {
  chrome: `{
  "manifest_version": 3,
  "name": "TETRIS DUO",
  "version": "${packageJson.version}",
  "action": { "default_popup": "popup.html" },
  "background": { "service_worker": "background.js", "type": "module" },
  "permissions": ["storage"],
  "offline_enabled": true
}`,
  safari: `xcrun safari-web-extension-converter \\
  ./TetrisDuoExtension/Resources \\
  --project-location ./XcodeProject \\
  --app-name "Tetris Duo" \\
  --bundle-identifier com.tetrisduo.safari \\
  --swift --force --no-prompt`
};

export function ExtensionHub({ onClose }: { onClose: () => void }) {
  const dialogRef = useDialogFocus();
  const [tab, setTab] = useState<BrowserTab>("chrome");
  const [copied, setCopied] = useState(false);
  const [simulator, setSimulator] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const chrome = tab === "chrome";
  const zip = `tetris-duo-${tab}-extension.zip`;
  const simulatorUrl = import.meta.env.DEV
    ? "index.html?view=popup"
    : ["http:", "https:"].includes(window.location.protocol)
      ? "chrome/game.html?view=popup"
      : window.location.protocol === "file:"
        ? "?view=popup"
        : "game.html?view=popup";

  const steps = chrome
    ? [
        "Open chrome://extensions in Chrome.",
        "Enable Developer mode in the top-right corner.",
        "Choose Load unpacked and select the extracted chrome folder.",
        "Click TETRIS DUO in the toolbar. Alt+Shift+D opens the full arena."
      ]
    : [
        "Extract the package and open extensions/safari in Terminal.",
        "Run ./build-safari-xcode.sh, then open the generated Xcode project.",
        "Press ⌘R. For local unsigned builds, allow unsigned extensions in Safari's Developer menu.",
        "Open Safari Settings → Extensions and enable TETRIS DUO."
      ];

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };

  const openArena = (windowed: boolean) => {
    if (new URLSearchParams(window.location.search).get("view") === "popup") {
      window.parent.postMessage({ type: windowed ? "DUO_OPEN_WINDOW" : "DUO_OPEN_TAB" }, "*");
    } else if (windowed) {
      window.open(window.location.href, "_blank", "width=980,height=780");
    } else {
      window.open(window.location.href, "_blank");
    }
  };

  const download = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (["http:", "https:"].includes(window.location.protocol)) return;
    event.preventDefault();
    if (downloading) return;
    setDownloading(true);
    setDownloadError("");
    try {
      await downloadExtension(tab);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "Download failed. Use the web hub instead.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Browser extensions">
      <div ref={dialogRef} className="modal-panel max-w-[620px] p-6">
        <div className="mb-5 flex items-center justify-between border-b border-white/[0.08] pb-4">
          <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-zinc-50">
            BROWSER EXTENSIONS
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close extensions">
            <X size={16} />
          </button>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#0a0a0d] p-1">
          {(["chrome", "safari"] as BrowserTab[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`h-9 rounded-md font-mono text-[11px] font-semibold tracking-[0.06em] transition-colors ${
                tab === item ? "bg-zinc-100 text-zinc-950" : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>

        <a
          href={`extensions/${zip}`}
          download={zip}
          onClick={download}
          aria-busy={downloading}
          className="primary-btn mb-4 w-full no-underline"
        >
          <Download size={15} />
          {downloading ? "PACKAGING…" : `DOWNLOAD ${tab.toUpperCase()} ZIP`}
        </a>
        {downloadError && (
          <p role="alert" className="mb-4 text-[12px] text-rose-400">
            {downloadError}
          </p>
        )}

        <div className="mb-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => openArena(false)} className="secondary-btn w-full">
            <ExternalLink size={12} />
            FULL TAB
          </button>
          <button type="button" onClick={() => openArena(true)} className="secondary-btn w-full">
            <ExternalLink size={12} />
            POPOUT WINDOW
          </button>
        </div>

        <section className="mb-4 rounded-lg border border-white/[0.08] bg-[#0c0c0f] p-4">
          <div className="section-label mb-3">INSTALL ({chrome ? "CHROME" : "SAFARI"})</div>
          <ol className="space-y-2.5">
            {steps.map((step, index) => (
              <li key={step} className="flex gap-3 text-[13px] leading-relaxed text-zinc-300">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded border border-white/15 font-mono text-[10px] font-semibold text-zinc-200">
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <details className="mb-4 rounded-lg border border-white/[0.08] bg-[#0c0c0f] p-3">
          <summary className="flex cursor-pointer list-none items-center justify-between font-mono text-[11px] font-medium text-zinc-300">
            {chrome ? "Manifest JSON" : "Safari Build Script"}
            <ChevronDown size={14} />
          </summary>
          <pre className="mt-3 overflow-auto rounded bg-black/50 p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
            {manifests[tab]}
          </pre>
          <button
            type="button"
            onClick={() => void copy(manifests[tab])}
            className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-zinc-400 hover:text-zinc-100"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? "COPIED" : "COPY"}
          </button>
        </details>

        <button type="button" onClick={() => setSimulator(!simulator)} className="secondary-btn w-full">
          {simulator ? "HIDE POPUP SIMULATOR" : "PREVIEW 740 × 600 POPUP"}
        </button>
        {simulator && (
          <div className="mt-4 max-w-full overflow-auto rounded-lg border border-white/10 bg-black p-2">
            <iframe
              title="TETRIS DUO toolbar popup simulator"
              src={simulatorUrl}
              width="740"
              height="600"
              className="max-w-none border-0"
            />
          </div>
        )}
      </div>
    </div>
  );
}
