import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const ROOT = process.cwd();
const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  "out",
  "build",
  ".local-inbox",
  "coverage",
]);
const IGNORED_FILES = new Set(["package-lock.json", ".env.example"]);

const SECRET_PATTERNS = [
  { name: "AWS access key", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Private key block", regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |)PRIVATE KEY-----/ },
  { name: "GitHub token", regex: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: "Slack token", regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: "Generic bearer token literal", regex: /Authorization["']?\s*[:=]\s*["']Bearer\s+[A-Za-z0-9._-]{20,}/i },
  { name: "Google API key", regex: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
  {
    name: "Postgres URI with non-local password",
    regex: /postgres(?:ql)?:\/\/[^:\s]+:(?!local_dev_)[^@\s]{8,}@(?!127\.0\.0\.1|localhost|postgres)/i,
  },
  {
    name: "Supabase service role JWT",
    regex: /\beyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{20,}\b/,
  },
];

function collectFiles() {
  try {
    const out = execSync("git ls-files --cached --others --exclude-standard", {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((rel) => path.join(ROOT, rel))
      .filter((full) => fs.existsSync(full) && fs.statSync(full).isFile());
  } catch {
    const list = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (IGNORED_DIRS.has(entry.name)) continue;
          walk(path.join(dir, entry.name));
        } else if (entry.isFile()) {
          list.push(path.join(dir, entry.name));
        }
      }
    };
    walk(ROOT);
    return list;
  }
}

const findings = [];

for (const fullPath of collectFiles()) {
  const baseName = path.basename(fullPath);
  const relPath = path.relative(ROOT, fullPath);
  if (IGNORED_FILES.has(baseName)) continue;

  if (baseName.startsWith(".env") && baseName !== ".env.example") {
    findings.push(`${relPath}: unignored env file must not be tracked`);
    continue;
  }

  const ext = path.extname(fullPath).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".gif", ".webp", ".woff", ".woff2", ".ico", ".pdf"].includes(ext)) {
    continue;
  }

  const lines = fs.readFileSync(fullPath, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.regex.test(line)) {
        findings.push(`${relPath}:${index + 1}: possible ${pattern.name}`);
      }
    }
  });
}

if (findings.length > 0) {
  console.error("Secret scan failed:");
  for (const finding of findings) {
    console.error(`  - ${finding}`);
  }
  process.exit(1);
}

console.log("Secret scan passed (0 findings).");
