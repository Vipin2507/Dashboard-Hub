/**
 * Resize upgraded Buildesk launcher art into Android mipmap densities.
 * Usage: node scripts/generate-android-icons.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const assetsDir = path.join(
  process.env.USERPROFILE || "",
  ".cursor",
  "projects",
  "d-buildesk-sales-hub-main",
  "assets",
);

const fullSrcCandidates = [
  path.join(assetsDir, "buildesk-app-icon-1024.jpg"),
  path.join(root, "resources", "icon-source.jpg"),
  path.join(root, "resources", "icon-source.png"),
];
const fgSrcCandidates = [
  path.join(assetsDir, "buildesk-app-icon-foreground-1024.jpg"),
  path.join(assetsDir, "buildesk-app-icon-1024.jpg"),
];

function pickExisting(paths) {
  for (const p of paths) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Missing source icon. Tried:\n${paths.join("\n")}`);
}

const fullSrc = pickExisting(fullSrcCandidates);
const fgSrc = pickExisting(fgSrcCandidates);

const densities = {
  mdpi: { launcher: 48, foreground: 108 },
  hdpi: { launcher: 72, foreground: 162 },
  xhdpi: { launcher: 96, foreground: 216 },
  xxhdpi: { launcher: 144, foreground: 324 },
  xxxhdpi: { launcher: 192, foreground: 432 },
};

const resRoot = path.join(root, "android", "app", "src", "main", "res");
const resourcesOut = path.join(root, "resources");
fs.mkdirSync(resourcesOut, { recursive: true });

async function writePng(src, size, dest) {
  await sharp(src)
    .resize(size, size, { fit: "cover", position: "centre" })
    .png({ compressionLevel: 9 })
    .toFile(dest);
  console.log(`wrote ${path.relative(root, dest)} (${size}x${size})`);
}

async function main() {
  // Keep masters in-repo for future regenerations
  await sharp(fullSrc).png().toFile(path.join(resourcesOut, "icon.png"));
  await sharp(fgSrc).png().toFile(path.join(resourcesOut, "icon-foreground.png"));
  console.log("saved resources/icon.png + icon-foreground.png");

  for (const [density, sizes] of Object.entries(densities)) {
    const dir = path.join(resRoot, `mipmap-${density}`);
    fs.mkdirSync(dir, { recursive: true });
    await writePng(fullSrc, sizes.launcher, path.join(dir, "ic_launcher.png"));
    await writePng(fullSrc, sizes.launcher, path.join(dir, "ic_launcher_round.png"));
    await writePng(fgSrc, sizes.foreground, path.join(dir, "ic_launcher_foreground.png"));
  }

  // Adaptive background color → navy matching brand
  const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0B1F3A</color>
</resources>
`;
  fs.writeFileSync(path.join(resRoot, "values", "ic_launcher_background.xml"), bgXml);
  console.log("updated ic_launcher_background → #0B1F3A");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
