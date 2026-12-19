import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const electronBinary = require("electron");

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

if (process.argv.includes("--dev")) {
  env.VITE_DEV_SERVER_URL = env.VITE_DEV_SERVER_URL || "http://localhost:1420";
}

const child = spawn(String(electronBinary), ["."], {
  stdio: "inherit",
  env,
});

child.on("close", (code) => {
  process.exit(code ?? 0);
});
