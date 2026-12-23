import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function run(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
    shell: isWin,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const envLocalPath = path.join(process.cwd(), ".env.local");
const envExamplePath = path.join(process.cwd(), ".env.example");

if (!fs.existsSync(envLocalPath)) {
  fs.copyFileSync(envExamplePath, envLocalPath);
  console.log("Created .env.local from .env.example.");
}

loadEnvFile(envLocalPath);

if (!fs.existsSync(path.join(process.cwd(), "node_modules"))) {
  run(npmCmd, ["ci"]);
}

run("git", ["config", "core.hooksPath", ".githooks"]);
run(npmCmd, ["run", "db:migrate"]);
run(npmCmd, ["run", "db:check-rls"]);
if (process.env.NODE_ENV !== "production") {
  run(npmCmd, ["run", "db:seed"]);
}

console.log("Setup complete. Starting AIC Workspace development server...");
run(npmCmd, ["run", "dev"]);
