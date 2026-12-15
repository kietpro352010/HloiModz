import "server-only";
import { readBoundedResponseJson } from "@/lib/http/request-guard";
import {
  isSePayApiReconcileConfigured,
  isSePaySandboxMode,
  resolveTransferCodes,
  type NormalizedBankTransferEvent,
} from "@/lib/payments/bank-webhook";

export interface SePayApiV2TransactionRow {
  id: string;
  transaction_date?: string | null;
  account_number?: string | null;
  va?: string | null;
  transfer_type?: string | null;
  amount_in?: number | string | null;
  amount_out?: number | string | null;
  accumulated?: number | string | null;
  transaction_content?: string | null;
  reference_number?: string | null;
  code?: string | null;
  bank_brand_name?: string | null;
  bank_account_id?: string | null;
  va_id?: string | null;
  webhook_success?: number | null;
}

export interface SePayApiV2ListResponse {
  status?: string;
  data?: SePayApiV2TransactionRow[];
  meta?: {
    pagination?: {
      total?: number;
      per_page?: number;
      current_page?: number;
      last_page?: number;
      has_more?: boolean;
    };
  };
}

const SEPAY_API_PROD_BASE_URL = "https://userapi.sepay.vn/v2";
const SEPAY_API_SANDBOX_BASE_URL = "https://userapi-sandbox.sepay.vn/v2";
const SEPAY_API_TIMEOUT_MS = 10_000;
const SEPAY_API_MAX_RESPONSE_BYTES = 262_144;
const SEPAY_API_PAGE_DELAY_MS = 380; // Respects SePay's 3 requests/sec IP rate limit
const SEPAY_API_MAX_RETRIES_ON_429 = 2;

export function getSePayApiBaseUrl(): string {
  return isSePaySandboxMode()
    ? SEPAY_API_SANDBOX_BASE_URL
    : SEPAY_API_PROD_BASE_URL;
}

function toTrimmedStr(val: unknown): string {
  if (typeof val === "string") return val.trim();
  if (typeof val === "number" && Number.isFinite(val)) return String(val);
  return "";
}

function parsePositiveInt(val: unknown): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) && Number.isInteger(val) && val > 0 ? val : null;
  }
  if (typeof val === "string") {
    const cleaned = val.trim();
    if (!/^[0-9]+$/.test(cleaned)) return null;
    const parsed = Number.parseInt(cleaned, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Converts a SePay API v2 transaction row (`GET /v2/transactions`) into the shared
 * `NormalizedBankTransferEvent` contract.
 * Note: API v2 `id` is a UUID (distinct from webhook integer `id`), so callers must
 * deduplicate API rows in `sepay_api_transactions`, never against webhook event IDs.
 */
export function convertSePayApiRowToNormalizedEvent(
  row: SePayApiV2TransactionRow
): NormalizedBankTransferEvent | null {
  const apiId = toTrimmedStr(row.id);
  if (!apiId) return null;

  const transferType = toTrimmedStr(row.transfer_type).toLowerCase();
  if (transferType !== "in") return null;

  const amount = parsePositiveInt(row.amount_in);
  if (!amount) return null;

  const content = toTrimmedStr(row.transaction_content);
  const referenceCode = toTrimmedStr(row.reference_number);
  const bankRef = referenceCode || `sepay-api-${apiId}`;
  const rawCode = toTrimmedStr(row.code);

  const { codes, sepayCode, ambiguousCodes, codeSource } = resolveTransferCodes(
    rawCode,
    content
  );

  return {
    provider: "sepay",
    eventId: apiId,
    bankRef,
    referenceCode: referenceCode || null,
    gateway: toTrimmedStr(row.bank_brand_name) || null,
    accountNumber: toTrimmedStr(row.account_number) || null,
    subAccount: toTrimmedStr(row.va) || null,
    transactionDate: toTrimmedStr(row.transaction_date) || null,
    sepayCode,
    amount,
    content,
    codes,
    ambiguousCodes,
    codeSource,
    raw: row as unknown as Record<string, unknown>,
  };
}

async function fetchSePayApiJson<T>(
  pathWithQuery: string
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  if (!isSePayApiReconcileConfigured()) {
    return {
      ok: false,
      status: 503,
      error: "SEPAY_API_TOKEN chưa được cấu hình.",
    };
  }

  const token = process.env.SEPAY_API_TOKEN!.trim();
  const url = `${getSePayApiBaseUrl()}${pathWithQuery}`;

  for (let attempt = 0; attempt <= SEPAY_API_MAX_RETRIES_ON_429; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(SEPAY_API_TIMEOUT_MS),
      });

      if (response.status === 429 && attempt < SEPAY_API_MAX_RETRIES_ON_429) {
        const retryAfterSec = Number.parseInt(
          response.headers.get("retry-after") ?? "",
          10
        );
        const waitMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 3_000)
            : 500 * (attempt + 1);
        await sleep(waitMs);
        continue;
      }

      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          error: `SePay API trả HTTP ${response.status}.`,
        };
      }

      const parsed = await readBoundedResponseJson<T>(
        response,
        SEPAY_API_MAX_RESPONSE_BYTES
      );
      if (!parsed.ok) {
        return {
          ok: false,
          status: parsed.status,
          error: "Phản hồi từ SePay API không hợp lệ hoặc vượt giới hạn kích thước.",
        };
      }

      return { ok: true, data: parsed.data };
    } catch {
      if (attempt < SEPAY_API_MAX_RETRIES_ON_429) {
        await sleep(400 * (attempt + 1));
        continue;
      }
      return {
        ok: false,
        status: 504,
        error: "Không thể kết nối tới SePay API v2 lúc này.",
      };
    }
  }

  return {
    ok: false,
    status: 429,
    error: "SePay API đang giới hạn tần suất (HTTP 429).",
  };
}

function formatVietnamDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
}

export interface FetchSePayTransactionsSinceResult {
  ok: boolean;
  rows: SePayApiV2TransactionRow[];
  lastCursorId: string | null;
  pagesFetched: number;
  error?: string;
}

/**
 * Pulls new incoming transactions via SePay API v2 (`GET /v2/transactions`)
 * using `since_id` + `transaction_date_sort=asc` per official reconciliation spec.
 * Caps pages per run to protect Render Free 384MB RAM & request deadlines.
 */
export async function fetchSePayTransactionsSince(options: {
  sinceId?: string | null;
  lookbackHours?: number;
  maxPages?: number;
  perPage?: number;
}): Promise<FetchSePayTransactionsSinceResult> {
  const maxPages = Math.min(Math.max(options.maxPages ?? 3, 1), 5);
  const perPage = Math.min(Math.max(options.perPage ?? 50, 1), 100);
  const lookbackHours = Math.min(Math.max(options.lookbackHours ?? 24, 1), 72);

  const allRows: SePayApiV2TransactionRow[] = [];
  let lastCursorId = options.sinceId?.trim() || null;
  let pagesFetched = 0;

  for (let page = 1; page <= maxPages; page += 1) {
    const params = new URLSearchParams();
    params.set("transfer_type", "in");
    params.set("transaction_date_sort", "asc");
    params.set("per_page", String(perPage));
    params.set("page", String(page));

    if (options.sinceId?.trim()) {
      params.set("since_id", options.sinceId.trim());
    } else {
      const fromDate = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);
      params.set("transaction_date_from", formatVietnamDateTime(fromDate));
    }

    const res = await fetchSePayApiJson<SePayApiV2ListResponse>(
      `/transactions?${params.toString()}`
    );
    if (!res.ok) {
      return {
        ok: false,
        rows: allRows,
        lastCursorId,
        pagesFetched,
        error: res.error,
      };
    }

    pagesFetched += 1;
    const rows = Array.isArray(res.data?.data) ? res.data.data : [];
    for (const row of rows) {
      allRows.push(row);
      const rowId = toTrimmedStr(row.id);
      if (rowId) {
        lastCursorId = rowId;
      }
    }

    const pagination = res.data?.meta?.pagination;
    const hasMore =
      pagination?.has_more === true ||
      (typeof pagination?.current_page === "number" &&
        typeof pagination?.last_page === "number" &&
        pagination.current_page < pagination.last_page);

    if (!hasMore || rows.length === 0) {
      break;
    }

    if (page < maxPages) {
      await sleep(SEPAY_API_PAGE_DELAY_MS);
    }
  }

  return {
    ok: true,
    rows: allRows,
    lastCursorId,
    pagesFetched,
  };
}

/**
 * On-demand single-order lookup (`GET /v2/transactions?q=<orderCode>&transaction_date_from=...`),
 * filtering strictly to exact code matches (case-insensitive) per SePay integration-design.md § 1.
 */
export async function lookupSePayTransactionsByCode(
  paymentCode: string,
  createdAtIso?: string | null
): Promise<{
  ok: boolean;
  matches: NormalizedBankTransferEvent[];
  error?: string;
}> {
  const cleanCode = paymentCode.trim();
  if (!cleanCode) {
    return { ok: true, matches: [] };
  }

  const params = new URLSearchParams();
  params.set("q", cleanCode);
  params.set("transfer_type", "in");
  params.set("per_page", "20");

  const parsedCreatedMs = createdAtIso ? Date.parse(createdAtIso) : Number.NaN;
  const fromDate = Number.isFinite(parsedCreatedMs)
    ? new Date(parsedCreatedMs - 5 * 60 * 1000)
    : new Date(Date.now() - 48 * 60 * 60 * 1000);
  params.set("transaction_date_from", formatVietnamDateTime(fromDate));

  const res = await fetchSePayApiJson<SePayApiV2ListResponse>(
    `/transactions?${params.toString()}`
  );
  if (!res.ok) {
    return { ok: false, matches: [], error: res.error };
  }

  const targetUpper = cleanCode.toUpperCase();
  const rows = Array.isArray(res.data?.data) ? res.data.data : [];
  const matches: NormalizedBankTransferEvent[] = [];

  for (const row of rows) {
    const normalized = convertSePayApiRowToNormalizedEvent(row);
    if (!normalized || normalized.ambiguousCodes) continue;
    const exactCodeMatch = normalized.codes.some(
      (c) => c.toUpperCase() === targetUpper
    );
    if (exactCodeMatch) {
      matches.push(normalized);
    }
  }

  return { ok: true, matches };
}
