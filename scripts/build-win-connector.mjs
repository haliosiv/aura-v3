import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcFile = path.join(root, "windows-connector", "Program.cs");
const manifestFile = path.join(root, "windows-connector", "AppxManifest.xml");
const outDir = path.join(root, "dist-connector");
const msixDir = path.join(outDir, "msix");
const msixAssetsDir = path.join(msixDir, "Assets");
const exeOut = path.join(outDir, "AuraWindowsConnector.exe");
const msixOut = path.join(outDir, "AuraWindowsConnector.msix");

const frameworkDir = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319";
const cscPath = path.join(frameworkDir, "csc.exe");

if (!fs.existsSync(cscPath)) {
  throw new Error(`csc.exe not found at ${cscPath}`);
}

const kitsUnionDir = "C:\\Program Files (x86)\\Windows Kits\\10\\UnionMetadata";
const sdkVersions = fs.existsSync(kitsUnionDir)
  ? fs
      .readdirSync(kitsUnionDir)
      .filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d))
      .sort()
      .reverse()
  : [];

if (sdkVersions.length === 0) {
  throw new Error(`No Windows SDK UnionMetadata found under ${kitsUnionDir}`);
}

const sdkVersion = sdkVersions[0];
const winmdPath = path.join(kitsUnionDir, sdkVersion, "Windows.winmd");

fs.mkdirSync(msixAssetsDir, { recursive: true });

execFileSync(
  cscPath,
  [
    "/nologo",
    "/target:winexe",
    "/platform:x64",
    "/optimize+",
    `/out:${exeOut}`,
    `/reference:${path.join(frameworkDir, "System.Runtime.dll")}`,
    `/reference:${path.join(frameworkDir, "System.Runtime.WindowsRuntime.dll")}`,
    `/reference:${path.join(frameworkDir, "System.Runtime.InteropServices.WindowsRuntime.dll")}`,
    `/reference:${path.join(frameworkDir, "System.Web.Extensions.dll")}`,
    `/reference:${path.join(frameworkDir, "System.Windows.Forms.dll")}`,
    `/reference:${path.join(frameworkDir, "System.Drawing.dll")}`,
    `/reference:${winmdPath}`,
    srcFile,
  ],
  { stdio: "inherit" },
);

console.log(`Compiled ${exeOut} using Windows SDK ${sdkVersion}`);

// Stage MSIX layout
fs.copyFileSync(exeOut, path.join(msixDir, "AuraWindowsConnector.exe"));
fs.copyFileSync(manifestFile, path.join(msixDir, "AppxManifest.xml"));

const iconSrc = path.join(root, "assets", "icon.png");
const smallSrc = path.join(root, "assets", "32x32.png");
fs.copyFileSync(iconSrc, path.join(msixAssetsDir, "Square150x150Logo.png"));
fs.copyFileSync(iconSrc, path.join(msixAssetsDir, "StoreLogo.png"));
fs.copyFileSync(
  fs.existsSync(smallSrc) ? smallSrc : iconSrc,
  path.join(msixAssetsDir, "Square44x44Logo.png"),
);

const makeappxPath = path.join(
  "C:\\Program Files (x86)\\Windows Kits\\10\\bin",
  sdkVersion,
  "x64",
  "makeappx.exe",
);

if (fs.existsSync(makeappxPath)) {
  if (fs.existsSync(msixOut)) {
    fs.unlinkSync(msixOut);
  }
  execFileSync(
    makeappxPath,
    ["pack", "/d", msixDir, "/p", msixOut, "/o"],
    { stdio: "inherit" },
  );
  console.log(`Packaged MSIX at ${msixOut}`);
} else {
  console.warn(`makeappx.exe not found at ${makeappxPath}; skipped .msix creation.`);
}
