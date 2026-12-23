import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = ["src", "db", "tests"];
const CODE_EXTS = new Set([".ts", ".tsx", ".mjs", ".js", ".sql", ".css"]);

const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const TODO_REGEX = /\b(?:TODO|FIXME|XXX|HACK)\b/;
const COMMENTED_IGNORE_REGEX = /@ts-(?:ignore|expect-error|nocheck)\b/;

const findings = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (entry.isFile() && CODE_EXTS.has(path.extname(entry.name))) {
      const rel = path.relative(ROOT, fullPath);
      const lines = fs.readFileSync(fullPath, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (EMOJI_REGEX.test(line)) {
          findings.push(`${rel}:${idx + 1}: emoji character found (forbidden)`);
        }
        if (TODO_REGEX.test(line)) {
          findings.push(`${rel}:${idx + 1}: TODO/FIXME/XXX/HACK marker left in code`);
        }
        if (COMMENTED_IGNORE_REGEX.test(line)) {
          findings.push(`${rel}:${idx + 1}: ignored TypeScript error directive found`);
        }
      });
    }
  }
}

for (const dir of SCAN_DIRS) {
  walk(path.join(ROOT, dir));
}

if (findings.length > 0) {
  console.error("Rule check failed:");
  for (const finding of findings) {
    console.error(`  - ${finding}`);
  }
  process.exit(1);
}

console.log("Rule check passed (no emojis, no TODOs, no ignored TS directives).");
