import "server-only";
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  ZALOPAY_QUERY_THROTTLE_MS,
  reconcilePendingDeposits,
} from "@/lib/payments/zalopay";

function verifyCronAuthorization(authHeader: string | null): {
  ok: boolean;
  status: 200 | 401 | 503;
  error?: string;
} {
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (!cronSecret) {
    return {
      ok: false,
      status: 503,
      error: "CRON_SECRET is not configured.",
    };
  }

  if (!authHeader) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized.",
    };
  }

  const expectedHeader = `Bearer ${cronSecret}`;
  const expectedBuf = Buffer.from(expectedHeader, "utf8");
  const actualBuf = Buffer.from(authHeader, "utf8");

  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized.",
    };
  }

  return { ok: true, status: 200 };
}

async function handleReconcile(request: NextRequest) {
  const auth = verifyCronAuthorization(request.headers.get("authorization"));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const summary = await reconcilePendingDeposits({
    throttleMs: ZALOPAY_QUERY_THROTTLE_MS,
    limit: 50,
    providerFilter: "zalopay",
  });

  return NextResponse.json({
    ok: true,
    ...summary,
  });
}

export async function GET(request: NextRequest) {
  return handleReconcile(request);
}

export async function POST(request: NextRequest) {
  return handleReconcile(request);
}
