import "server-only";
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  extractClientIpFromHeaders,
  readBoundedJsonBody,
} from "@/lib/http/request-guard";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function anonymizeReporterIp(rawIp: string): string {
  const salt =
    process.env.CSP_REPORT_IP_SALT?.trim() ||
    process.env.LICENSE_HWID_SALT?.trim() ||
    "hloi-mods-csp-ip-anon-v12";
  return crypto
    .createHash("sha256")
    .update(`${salt}:${rawIp.trim().toLowerCase()}`, "utf8")
    .digest("hex")
    .slice(0, 16);
}

function sanitizeReportedUri(
  rawValue: unknown,
  keepOrigin: boolean
): string | null {
  if (typeof rawValue !== "string") return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  if (
    trimmed === "inline" ||
    trimmed === "eval" ||
    trimmed === "wasm-eval" ||
    trimmed === "data" ||
    trimmed === "blob" ||
    trimmed === "about"
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const safePath = parsed.pathname.replace(/[\u0000-\u001F\u007F]/g, "").slice(0, 160);
    return keepOrigin ? `${parsed.origin}${safePath}` : safePath || "/";
  } catch {
    return trimmed
      .split("?")[0]
      ?.split("#")[0]
      ?.replace(/[\u0000-\u001F\u007F]/g, "")
      .slice(0, 120) ?? null;
  }
}

function sanitizeDirectiveToken(rawValue: unknown): string | null {
  if (typeof rawValue !== "string") return null;
  const cleaned = rawValue
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\- ]/g, "")
    .slice(0, 80);
  return cleaned || null;
}

function extractCspViolationSummary(payload: unknown): {
  effectiveDirective: string | null;
  blockedUri: string | null;
  documentPath: string | null;
  disposition: string | null;
} | null {
  let candidate: Record<string, unknown> | null = null;

  if (Array.isArray(payload)) {
    const first = payload[0];
    if (first && typeof first === "object" && !Array.isArray(first)) {
      const rec = first as Record<string, unknown>;
      if (rec.body && typeof rec.body === "object" && !Array.isArray(rec.body)) {
        candidate = rec.body as Record<string, unknown>;
      } else {
        candidate = rec;
      }
    }
  } else if (payload && typeof payload === "object") {
    const rec = payload as Record<string, unknown>;
    if (
      rec["csp-report"] &&
      typeof rec["csp-report"] === "object" &&
      !Array.isArray(rec["csp-report"])
    ) {
      candidate = rec["csp-report"] as Record<string, unknown>;
    } else if (
      rec.body &&
      typeof rec.body === "object" &&
      !Array.isArray(rec.body)
    ) {
      candidate = rec.body as Record<string, unknown>;
    } else {
      candidate = rec;
    }
  }

  if (!candidate) return null;

  const effectiveDirective =
    sanitizeDirectiveToken(candidate["effective-directive"]) ??
    sanitizeDirectiveToken(candidate.effectiveDirective) ??
    sanitizeDirectiveToken(candidate["violated-directive"]);
  const blockedUri =
    sanitizeReportedUri(candidate["blocked-uri"], true) ??
    sanitizeReportedUri(candidate.blockedURL, true);
  const documentPath =
    sanitizeReportedUri(candidate["document-uri"], false) ??
    sanitizeReportedUri(candidate.documentURL, false);
  const disposition = sanitizeDirectiveToken(candidate.disposition);

  if (!effectiveDirective && !blockedUri) {
    return null;
  }

  return {
    effectiveDirective,
    blockedUri,
    documentPath,
    disposition,
  };
}

export async function POST(request: NextRequest) {
  const rawIp = extractClientIpFromHeaders(request.headers);
  const ipHash = anonymizeReporterIp(rawIp);

  const rl = await checkRateLimit("status", `csp-report:${ipHash}`);
  if (!rl.allowed) {
    // Silent-drop with 204 before body parsing to prevent log/CPU flood without triggering browser 429 console errors
    return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
  }

  const parsed = await readBoundedJsonBody(request, 16_384);
  if (!parsed.ok) {
    return new NextResponse(null, {
      status: parsed.status,
      headers: NO_STORE_HEADERS,
    });
  }

  const summary = extractCspViolationSummary(parsed.data);
  const isBenignEvalProbe = summary?.blockedUri === "eval";
  if (summary && !isBenignEvalProbe && process.env.NODE_ENV !== "test") {
    console.warn(
      JSON.stringify({
        event: "csp_violation",
        ip_hash: ipHash,
        directive: summary.effectiveDirective,
        blocked_uri: summary.blockedUri,
        document_path: summary.documentPath,
        disposition: summary.disposition,
      })
    );
  }

  return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
}
