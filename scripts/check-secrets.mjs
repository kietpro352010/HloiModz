import fs from "node:fs";
import path from "node:path";

const requireBuild = process.argv.includes("--require-build");
const staticDir = path.resolve(process.cwd(), ".next", "static");

const FORBIDDEN_IDENTIFIERS = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "INITIAL_ADMIN_PASSWORD",
  "BANK_WEBHOOK_SECRET",
  "SEPAY_WEBHOOK_SECRET",
  "CASSO_WEBHOOK_SECRET",
  "ZALOPAY_KEY1",
  "ZALOPAY_KEY2",
  "CRON_SECRET",
  "UPSTASH_REDIS_REST_TOKEN",
  "TURNSTILE_SECRET_KEY",
];

const SECRET_PATTERNS = [
  { name: "Supabase secret key prefix", regex: /\bsb_secret_[A-Za-z0-9_-]{12,}/g },
  {
    name: "PEM private key header",
    regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  },
  {
    name: "Upstash REST token pattern",
    regex: /\bAY[A-Za-z0-9]{20,}==/g,
  },
];

const SCANNABLE_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".json",
  ".txt",
  ".map",
]);

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile() && SCANNABLE_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

function isServiceRoleJwt(token) {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    );
    return payload?.role === "service_role";
  } catch {
    return false;
  }
}

if (!fs.existsSync(staticDir)) {
  const msg = `[check-secrets] Missing build directory: ${staticDir}`;
  if (requireBuild) {
    console.error(`${msg} (--require-build specified). Run "npm.cmd run build" first.`);
    process.exit(1);
  }
  console.warn(`${msg} (skipping because --require-build was not set).`);
  process.exit(0);
}

const files = walkFiles(staticDir);
const findings = [];

const activeSecretValues = FORBIDDEN_IDENTIFIERS.map((envName) => ({
  envName,
  value: process.env[envName] ?? "",
})).filter((item) => item.value.length >= 8);

for (const filePath of files) {
  const content = fs.readFileSync(filePath, "utf8");
  const relPath = path.relative(process.cwd(), filePath);

  for (const identifier of FORBIDDEN_IDENTIFIERS) {
    if (content.includes(identifier)) {
      findings.push(`${relPath}: contains forbidden identifier "${identifier}"`);
    }
  }

  for (const { envName, value } of activeSecretValues) {
    if (content.includes(value)) {
      findings.push(`${relPath}: contains runtime value of ${envName}`);
    }
  }

  for (const { name, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    if (regex.test(content)) {
      findings.push(`${relPath}: matches ${name}`);
    }
  }

  const jwtMatches = content.match(
    /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g
  );
  if (jwtMatches) {
    for (const token of jwtMatches) {
      if (isServiceRoleJwt(token)) {
        findings.push(`${relPath}: contains service_role JWT`);
      }
    }
  }
}

if (findings.length > 0) {
  console.error("[check-secrets] Secret leakage detected in .next/static:");
  for (const finding of findings) {
    console.error(`  - ${finding}`);
  }
  process.exit(1);
}

console.log(`[check-secrets] Clean (${files.length} files scanned in .next/static).`);
