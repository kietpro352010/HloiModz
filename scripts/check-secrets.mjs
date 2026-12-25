import fs from "node:fs";
import path from "node:path";

const requireBuild = process.argv.includes("--require-build");
const staticDir = path.resolve(process.cwd(), ".next", "static");
const serverAppDir = path.resolve(process.cwd(), ".next", "server", "app");

const FORBIDDEN_IDENTIFIERS = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SECRET_KEY",
  "INITIAL_ADMIN_PASSWORD",
  "ADMIN_PASSWORD",
  "BANK_WEBHOOK_SECRET",
  "SEPAY_WEBHOOK_SECRET",
  "SEPAY_WEBHOOK_HMAC_SECRET",
  "SEPAY_API_TOKEN",
  "CASSO_WEBHOOK_SECRET",
  "CRON_SECRET",
  "UPSTASH_REDIS_REST_TOKEN",
  "KV_REST_API_TOKEN",
  "TURNSTILE_SECRET_KEY",
  "TELEGRAM_BOT_TOKEN",
  "DISCORD_WEBHOOK_URL",
  "LICENSE_API_SECRET",
  "LICENSE_HWID_SALT",
  "LICENSE_CANARY_KEYS",
  "CSP_REPORT_IP_SALT",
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
  {
    name: "Discord webhook URL secret",
    regex: /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d{15,22}\/[A-Za-z0-9_-]{40,}/g,
  },
  {
    name: "Telegram Bot API token",
    regex: /\b\d{8,12}:AA[A-Za-z0-9_-]{31,40}\b/g,
  },
];

const STATIC_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".json",
  ".txt",
  ".map",
]);

const SERVER_PAYLOAD_EXTENSIONS = new Set([
  ".html",
  ".rsc",
  ".meta",
]);

function walkFiles(dir, allowedExtensions) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, allowedExtensions));
    } else if (
      entry.isFile() &&
      allowedExtensions.has(path.extname(entry.name))
    ) {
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

const staticFiles = walkFiles(staticDir, STATIC_EXTENSIONS);
const serverPayloadFiles = walkFiles(serverAppDir, SERVER_PAYLOAD_EXTENSIONS);
const findings = [];

const activeSecretValues = FORBIDDEN_IDENTIFIERS.map((envName) => ({
  envName,
  value: process.env[envName] ?? "",
})).filter((item) => item.value.length >= 8);

function scanContent(filePath, checkIdentifierNames) {
  const content = fs.readFileSync(filePath, "utf8");
  const relPath = path.relative(process.cwd(), filePath);

  if (checkIdentifierNames) {
    for (const identifier of FORBIDDEN_IDENTIFIERS) {
      if (content.includes(identifier)) {
        findings.push(`${relPath}: contains forbidden identifier "${identifier}"`);
      }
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

for (const filePath of staticFiles) {
  scanContent(filePath, true);
}

for (const filePath of serverPayloadFiles) {
  scanContent(filePath, true);
}

if (findings.length > 0) {
  console.error("[check-secrets] Secret leakage detected in build output:");
  for (const finding of findings) {
    console.error(`  - ${finding}`);
  }
  process.exit(1);
}

console.log(
  `[check-secrets] Clean (${staticFiles.length} static files + ${serverPayloadFiles.length} RSC/HTML payloads scanned).`
);
