import { deflateRawSync, deflateSync, inflateRawSync } from "node:zlib";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const extensions = join(root, "extensions");
const chromeDir = join(extensions, "chrome");
const safariDir = join(extensions, "safari");
const safariResources = join(safariDir, "TetrisDuoExtension", "Resources");
const chromeZip = join(extensions, "tetris-duo-chrome-extension.zip");
const safariZip = join(extensions, "tetris-duo-safari-extension.zip");

if (!existsSync(join(dist, "index.html"))) throw new Error("Run npm run build before packaging extensions.");
rmSync(chromeDir, { recursive: true, force: true });
rmSync(safariDir, { recursive: true, force: true });
rmSync(chromeZip, { force: true });
rmSync(safariZip, { force: true });
mkdirSync(chromeDir, { recursive: true });
mkdirSync(safariResources, { recursive: true });

const sourceHtml = readFileSync(join(dist, "index.html"), "utf8");
const scriptTag = sourceHtml.match(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/);
const styleTag = sourceHtml.match(/<link\b[^>]*\brel="stylesheet"[^>]*>/);
if (!scriptTag || !styleTag) throw new Error("Could not locate Vite's bundled JS and CSS.");
const styleHref = styleTag[0].match(/href="([^"]+)"/)?.[1];
if (!styleHref) throw new Error("Could not locate the stylesheet path.");
const assetsRoot = scriptTag[1].slice(0, scriptTag[1].lastIndexOf("assets/") + "assets/".length);
const assetsDir = join(dist, "assets");
const readDistAsset = (path) => readFileSync(join(assetsDir, basename(path)));
const gameJs = readDistAsset(scriptTag[1]);
const gameCss = readDistAsset(styleHref).toString().replaceAll(`url(${assetsRoot}`, "url(assets/");
let gameHtml = sourceHtml
  .replace(scriptTag[0], '<script type="module" src="game.js"></script>')
  .replace(styleTag[0], '<link rel="stylesheet" href="game.css" />')
  .replace(/href="[^"]*favicon\.svg"/, 'href="favicon.svg"');
if (/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(gameHtml)) throw new Error("Inline script found in extension HTML.");

const standaloneCss = gameCss.replace(/url\(assets\/([^)]+\.(?:woff2?|ttf))\)/g, (_match, font) => {
  const mime = font.endsWith("woff2") ? "woff2" : font.endsWith("woff") ? "woff" : "truetype";
  return `url(data:font/${mime};base64,${readFileSync(join(assetsDir, font)).toString("base64")})`;
});
const standaloneJs = gameJs.toString().replace(/<\/script/gi, "<\\/script");
const faviconData = readFileSync(join(root, "public", "favicon.svg")).toString("base64");
const standaloneHtml = sourceHtml
  .replace(scriptTag[0], () => `<script type="module">${standaloneJs}</script>`)
  .replace(styleTag[0], () => `<style>${standaloneCss}</style>`)
  .replace(/href="[^"]*favicon\.svg"/, `href="data:image/svg+xml;base64,${faviconData}"`);
writeFileSync(join(root, "tetris-duo.html"), standaloneHtml);

for (const target of [chromeDir, safariResources]) {
  writeFileSync(join(target, "game.js"), gameJs);
  writeFileSync(join(target, "game.css"), gameCss);
  writeFileSync(join(target, "game.html"), gameHtml);
  copyFileSync(join(root, "public", "favicon.svg"), join(target, "favicon.svg"));
  mkdirSync(join(target, "assets"), { recursive: true });
  for (const asset of readdirSync(assetsDir)) {
    if (/\.(woff2?|ttf)$/.test(asset)) copyFileSync(join(assetsDir, asset), join(target, "assets", asset));
  }
  mkdirSync(join(target, "icons"), { recursive: true });
  mkdirSync(join(target, "_locales", "en"), { recursive: true });
  writeFileSync(join(target, "_locales", "en", "messages.json"), JSON.stringify({
    appName: { message: "TETRIS DUO", description: "Application name" },
    appDescription: { message: "Dual-hand monochrome Tetris. Two pieces, one grid, local saves.", description: "Application description" }
  }, null, 2));
  writeFileSync(join(target, "popup.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=264,initial-scale=1"><title>TETRIS DUO</title><link rel="icon" href="favicon.svg"><link rel="stylesheet" href="popup.css"></head>
<body><iframe id="game" src="game.html?view=popup" title="TETRIS DUO" width="264" height="600"></iframe><script src="popup.js"></script></body></html>`);
  writeFileSync(join(target, "popup.css"), "html,body{width:264px;height:600px;margin:0;overflow:hidden;border-radius:14px;background:transparent}iframe{display:block;width:264px;height:600px;margin:0;border:0;border-radius:14px;overflow:hidden;background:#09090b}html.show-sidebars,html.show-sidebars body,html.show-sidebars iframe{width:740px}");
  writeFileSync(join(target, "popup.js"), `const duoApi = globalThis.browser ?? globalThis.chrome;
const duoFrame = document.getElementById("game");
const focusGame = () => duoFrame.focus();
duoFrame.addEventListener("load", focusGame);
setTimeout(focusGame, 80);
window.addEventListener("message", (event) => {
  if (event.source !== duoFrame.contentWindow) return;
  if (event.data?.type === "DUO_SET_SIDEBARS") document.documentElement.classList.toggle("show-sidebars", Boolean(event.data.open));
  if (["DUO_OPEN_TAB", "DUO_OPEN_WINDOW"].includes(event.data?.type)) duoApi.runtime.sendMessage({ type: event.data.type });
});
`);
  writeFileSync(join(target, "background.js"), `const duoApi = globalThis.browser ?? globalThis.chrome;
const gameUrl = () => duoApi.runtime.getURL("game.html");
function openFullArena() { duoApi.tabs.create({ url: gameUrl() }); }
function openArenaWindow() { duoApi.windows.create({ url: gameUrl(), type: "popup", width: 980, height: 780 }); }
duoApi.runtime.onMessage.addListener((message) => {
  if (message?.type === "DUO_OPEN_TAB") openFullArena();
  if (message?.type === "DUO_OPEN_WINDOW") openArenaWindow();
  return false;
});
duoApi.commands.onCommand.addListener((command) => {
  if (command === "open-full-arena") openFullArena();
});
`);
}

const manifest = {
  manifest_version: 3,
  name: "TETRIS DUO",
  short_name: "TETRIS DUO",
  version: JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version,
  description: "Dual-hand monochrome Tetris. Two tetrominoes, one shared arena, local saves.",
  default_locale: "en",
  icons: Object.fromEntries([16, 32, 48, 128].map((size) => [size, `icons/icon${size}.png`])),
  action: { default_title: "Play TETRIS DUO", default_popup: "popup.html", default_icon: { 16: "icons/icon16.png", 32: "icons/icon32.png" } },
  background: { service_worker: "background.js", type: "module" },
  permissions: ["storage"],
  commands: {
    _execute_action: { suggested_key: { default: "Alt+Shift+T", mac: "MacCtrl+Shift+T" }, description: "Open the TETRIS DUO toolbar game" },
    "open-full-arena": { suggested_key: { default: "Alt+Shift+D", mac: "Alt+Shift+D" }, description: "Open TETRIS DUO in a full tab" }
  },
  content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'; style-src 'self' 'unsafe-inline'" },
  offline_enabled: true
};
writeFileSync(join(chromeDir, "manifest.json"), JSON.stringify(manifest, null, 2));
const safariManifest = {
  ...manifest,
  icons: Object.fromEntries([16, 32, 48, 64, 96, 128, 256, 512].map((size) => [size, `icons/icon${size}.png`])),
  browser_specific_settings: { safari: { strict_min_version: "16.4" } }
};
writeFileSync(join(safariResources, "manifest.json"), JSON.stringify(safariManifest, null, 2));

writeFileSync(join(chromeDir, "README.md"), `# TETRIS DUO — Chrome Web Extension\n\n1. Open chrome://extensions.\n2. Enable Developer mode.\n3. Select Load unpacked and choose this chrome folder.\n4. Click the TETRIS DUO toolbar icon to play.\n\nAlt+Shift+T (MacCtrl+Shift+T on macOS) opens the toolbar popup. Alt+Shift+D opens the full arena. Offline play is available, with high scores and active runs saved on this device.\n`);

const handler = `import SafariServices

final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        guard let item = context.inputItems.first as? NSExtensionItem else {
            context.cancelRequest(withError: NSError(domain: "TetrisDuo", code: 1))
            return
        }
        let message = item.userInfo?[SFExtensionMessageKey] as? [String: Any]
        if #available(macOS 14.0, iOS 17.0, *) {
            let profile = message?["profile"] as? String ?? "default"
            NSLog("TETRIS DUO message for profile %@", profile)
        }
        let response = NSExtensionItem()
        response.userInfo = [SFExtensionMessageKey: [
            "status": "ready",
            "received": message ?? [:]
        ]]
        context.completeRequest(returningItems: [response])
    }
}
`;
const info = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>NSExtension</key><dict>
<key>NSExtensionPointIdentifier</key><string>com.apple.Safari.web-extension</string>
<key>NSExtensionPrincipalClass</key><string>$(PRODUCT_MODULE_NAME).SafariWebExtensionHandler</string>
</dict></dict></plist>
`;
const entitlements = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>com.apple.security.app-sandbox</key><true/></dict></plist>
`;
const viewController = `import SafariServices
#if os(macOS)
import Cocoa

final class ViewController: NSViewController {
    @IBOutlet private weak var statusLabel: NSTextField!

    override func viewDidLoad() {
        super.viewDidLoad()
        refreshExtensionState()
    }

    private func refreshExtensionState() {
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: "com.tetrisduo.safari.Extension") { state, error in
            DispatchQueue.main.async {
                if let error {
                    self.statusLabel?.stringValue = error.localizedDescription
                } else {
                    self.statusLabel?.stringValue = state?.isEnabled == true ? "TETRIS DUO is enabled" : "Enable TETRIS DUO in Safari Settings"
                }
            }
        }
    }

    @IBAction private func openSafariExtensionPreferences(_ sender: Any?) {
        SFSafariApplication.showPreferencesForExtension(withIdentifier: "com.tetrisduo.safari.Extension")
    }
}
#else
import UIKit

final class ViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let label = UILabel()
        label.translatesAutoresizingMaskIntoConstraints = false
        label.textColor = .systemGreen
        label.textAlignment = .center
        label.numberOfLines = 0
        label.text = "TETRIS DUO\\nEnable the extension in Settings → Safari → Extensions"
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            label.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 24)
        ])
    }
}
#endif
`;
const nativeDir = join(safariDir, "TetrisDuoExtension");
const companionDir = join(safariDir, "CompanionApp");
mkdirSync(companionDir, { recursive: true });
writeFileSync(join(nativeDir, "SafariWebExtensionHandler.swift"), handler);
writeFileSync(join(nativeDir, "Info.plist"), info);
writeFileSync(join(nativeDir, "Tetris Duo Extension.entitlements"), entitlements);
writeFileSync(join(companionDir, "ViewController.swift"), viewController);
writeFileSync(join(companionDir, "Tetris Duo.entitlements"), entitlements);
const safariBuild = `#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
xcrun safari-web-extension-converter ./TetrisDuoExtension/Resources --project-location ./XcodeProject --app-name "Tetris Duo" --bundle-identifier com.tetrisduo.safari --swift --force --no-prompt
PROJECT="./XcodeProject/Tetris Duo"
cp ./TetrisDuoExtension/SafariWebExtensionHandler.swift "$PROJECT/Shared (Extension)/SafariWebExtensionHandler.swift"
cp ./CompanionApp/ViewController.swift "$PROJECT/Shared (App)/ViewController.swift"
for PLATFORM in macOS iOS; do
  cp ./TetrisDuoExtension/Info.plist "$PROJECT/$PLATFORM (Extension)/Info.plist"
  cp ./TetrisDuoExtension/"Tetris Duo Extension.entitlements" "$PROJECT/$PLATFORM (Extension)/Tetris Duo Extension.entitlements"
  cp ./CompanionApp/"Tetris Duo.entitlements" "$PROJECT/$PLATFORM (App)/Tetris Duo.entitlements"
done
if [[ -f "$PROJECT/Tetris Duo.xcodeproj/project.xcproj" ]]; then
  sed -i '' 's/com.tetrisduo.Tetris-Duo/com.tetrisduo.safari/g' "$PROJECT/Tetris Duo.xcodeproj/project.xcproj"
fi
if [[ -f "$PROJECT/Tetris Duo.xcodeproj/project.pbxproj" ]]; then
  sed -i '' 's/com.tetrisduo.Tetris-Duo/com.tetrisduo.safari/g' "$PROJECT/Tetris Duo.xcodeproj/project.pbxproj"
fi
open "$PROJECT/Tetris Duo.xcodeproj"
`;
const safariBuildPath = join(safariDir, "build-safari-xcode.sh");
writeFileSync(safariBuildPath, safariBuild);
chmodSync(safariBuildPath, 0o755);
writeFileSync(join(safariDir, "README.md"), `# TETRIS DUO — Safari Web Extension\n\nThe TetrisDuoExtension/Resources folder is a complete Safari Web Extension for macOS/iOS (Safari 16.4+).\n\n1. Run ./build-safari-xcode.sh on macOS with Xcode installed.\n2. In the generated Xcode project, select a signing team if requested and press ⌘R.\n3. For local unsigned builds, open Safari Settings → Developer and enable Allow unsigned extensions.\n4. Open Safari Settings → Extensions and enable TETRIS DUO.\n\nThe converter command creates the native macOS/iOS wrapper. The script installs the included SafariWebExtensionHandler, Info.plist, entitlements, and companion ViewController, then opens Xcode.\n`);

function png(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const colors = { green: [46, 242, 160], red: [255, 59, 92], gray: [130, 137, 147] };
  const tiles = [
    [0.10, 0.10, "green"], [0.10, 0.29, "green"], [0.29, 0.29, "green"],
    [0.71, 0.10, "red"], [0.52, 0.29, "red"], [0.71, 0.29, "red"],
    [0.10, 0.67, "gray"], [0.29, 0.67, "gray"], [0.48, 0.67, "gray"], [0.48, 0.48, "gray"]
  ];
  const rounded = (x, y, left, top, right, bottom, radius) => {
    const cx = Math.max(left + radius, Math.min(x, right - radius));
    const cy = Math.max(top + radius, Math.min(y, bottom - radius));
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
  };
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const vignette = Math.round(5 * (1 - Math.hypot(x - size / 2, y - size / 2) / size));
      let color = [8 + vignette, 11 + vignette, 15 + vignette];
      for (const [left, top, name] of tiles) {
        const tileSize = size * 0.17;
        const l = Math.round(size * left);
        const t = Math.round(size * top);
        if (rounded(x + 0.5, y + 0.5, l, t, l + tileSize, t + tileSize, size * 0.025)) {
          const base = colors[name];
          const light = 0.22 * (1 - (x - l) / tileSize) + 0.12 * (1 - (y - t) / tileSize);
          color = base.map((channel) => Math.round(channel + (255 - channel) * light));
          if (name === "gray") {
            const gray = Math.round(color.reduce((sum, channel) => sum + channel, 0) / 3);
            color = [gray, gray, gray];
          }
        }
      }
      pixels[offset] = color[0]; pixels[offset + 1] = color[1]; pixels[offset + 2] = color[2]; pixels[offset + 3] = 255;
    }
  }
  const chunks = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])];
  const chunk = (type, data) => {
    const name = Buffer.from(type);
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
    return Buffer.concat([length, name, data, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4);
  header[8] = 8; header[9] = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  chunks.push(chunk("IHDR", header), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function filesBelow(directory, prefix = "") {
  return readdirSync(directory).flatMap((name) => {
    if (name === "XcodeProject" || name === ".DS_Store") return [];
    const path = join(directory, name);
    const pathName = prefix ? `${prefix}/${name}` : name;
    return statSync(path).isDirectory() ? filesBelow(path, pathName) : [{ path, name: pathName }];
  });
}

function zipDirectory(directory, output) {
  const files = filesBelow(directory).sort((a, b) => a.name.localeCompare(b.name));
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const file of files) {
    const data = readFileSync(file.path);
    const name = Buffer.from(file.name);
    const compressed = deflateRawSync(data, { level: 9 });
    const checksum = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(33, 12); local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE((3 << 8) | 20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10); central.writeUInt16LE(33, 14); central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE((statSync(file.path).mode << 16) >>> 0, 38); central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12); end.writeUInt32LE(offset, 16);
  writeFileSync(output, Buffer.concat([...localParts, centralDirectory, end]));
}

function verifyZip(path) {
  const archive = readFileSync(path);
  let offset = 0;
  let entries = 0;
  while (offset + 30 < archive.length && archive.readUInt32LE(offset) === 0x04034b50) {
    const method = archive.readUInt16LE(offset + 8);
    const checksum = archive.readUInt32LE(offset + 14);
    const compressedSize = archive.readUInt32LE(offset + 18);
    const size = archive.readUInt32LE(offset + 22);
    const nameLength = archive.readUInt16LE(offset + 26);
    const extraLength = archive.readUInt16LE(offset + 28);
    const start = offset + 30 + nameLength + extraLength;
    const compressed = archive.subarray(start, start + compressedSize);
    const data = method === 8 ? inflateRawSync(compressed) : compressed;
    if (data.length !== size || crc32(data) !== checksum) throw new Error(`CRC validation failed in ${basename(path)}`);
    offset = start + compressedSize;
    entries += 1;
  }
  if (!entries) throw new Error(`No entries found in ${path}`);
  console.log(`${basename(path)}: ${entries} entries, CRC integrity OK`);
}

for (const size of [16, 32, 48, 128]) writeFileSync(join(chromeDir, "icons", `icon${size}.png`), png(size));
for (const size of [16, 32, 48, 64, 96, 128, 256, 512]) writeFileSync(join(safariResources, "icons", `icon${size}.png`), png(size));

for (const target of [chromeDir, safariResources]) {
  mkdirSync(join(target, "native"), { recursive: true });
  const nativeDownloads = [
    [join(safariDir, "README.md"), "README.md"],
    [join(safariDir, "build-safari-xcode.sh"), "build-safari-xcode.sh"],
    [join(nativeDir, "SafariWebExtensionHandler.swift"), "SafariWebExtensionHandler.swift"],
    [join(nativeDir, "Info.plist"), "Info.plist"],
    [join(nativeDir, "Tetris Duo Extension.entitlements"), "extension.entitlements"],
    [join(companionDir, "ViewController.swift"), "ViewController.swift"],
    [join(companionDir, "Tetris Duo.entitlements"), "app.entitlements"]
  ];
  for (const [source, name] of nativeDownloads) copyFileSync(source, join(target, "native", name));
}
zipDirectory(chromeDir, chromeZip);
zipDirectory(safariDir, safariZip);
mkdirSync(join(dist, "extensions"), { recursive: true });
copyFileSync(chromeZip, join(dist, "extensions", basename(chromeZip)));
copyFileSync(safariZip, join(dist, "extensions", basename(safariZip)));
cpSync(chromeDir, join(dist, "chrome"), { recursive: true });
verifyZip(chromeZip);
verifyZip(safariZip);
console.log("Chrome and Safari packages generated successfully.");
