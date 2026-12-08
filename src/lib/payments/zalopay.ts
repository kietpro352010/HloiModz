import "server-only";
import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isSafeExternalUpstreamHost,
  readBoundedResponseJson,
} from "@/lib/http/request-guard";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import {
  buildAbsoluteUrlForBase,
  getSiteBaseUrl,
  resolveRequestBaseUrl,
} from "@/lib/seo/site-url";
import { handleCheckoutIntentSideEffects } from "./checkout-intent-side-effects";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Database, Deposit, Json } from "@/lib/supabase/types";
import type {
  CreateDepositInput,
  CreateDepositResult,
  PaymentProvider,
  QueryDepositResult,
  VerifyCallbackResult,
} from "./types";

export const ZALOPAY_QUERY_THROTTLE_MS = 10_000;
export const ZALOPAY_DEPOSIT_TTL_MS = 15 * 60 * 1000;
export const ZALOPAY_EXPIRE_GRACE_MS = 5 * 60 * 1000;
const ZALOPAY_HTTP_TIMEOUT_MS = 10_000;

export interface ZaloPayConfig {
  appId: number;
  key1: string;
  key2: string;
  endpoint: string;
  callbackUrl: string;
}

export interface ZaloPayCreateMacParams {
  app_id: number;
  app_trans_id: string;
  app_user: string;
  amount: number;
  app_time: number;
  embed_data: string;
  item: string;
}

interface ZaloPayApiCreateResponse {
  return_code?: number;
  return_message?: string;
  sub_return_code?: number;
  sub_return_message?: string;
  order_url?: string;
  qr_code?: string;
  zp_trans_token?: string;
}

interface ZaloPayApiQueryResponse {
  return_code?: number;
  return_message?: string;
  sub_return_code?: number;
  sub_return_message?: string;
  is_processing?: boolean;
  amount?: number;
  zp_trans_id?: string | number;
}

function isValidHttpsEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) {
      return false;
    }
    return isSafeExternalUpstreamHost(url.hostname);
  } catch {
    return false;
  }
}

export function getZaloPayCallbackUrl(
  requestOrBaseUrl?: Request | string
): string {
  const explicit = process.env.ZALOPAY_CALLBACK_URL?.trim();
  if (explicit) {
    return explicit;
  }
  if (typeof requestOrBaseUrl === "string") {
    const trimmedBase = requestOrBaseUrl.trim();
    return buildAbsoluteUrlForBase(
      trimmedBase || getSiteBaseUrl(),
      "/api/payments/zalopay/callback"
    );
  }
  const baseUrl = requestOrBaseUrl
    ? resolveRequestBaseUrl(requestOrBaseUrl)
    : getSiteBaseUrl();
  return buildAbsoluteUrlForBase(baseUrl, "/api/payments/zalopay/callback");
}

export function getZaloPayConfig(): ZaloPayConfig | null {
  const rawAppId = process.env.ZALOPAY_APP_ID?.trim() ?? "";
  const key1 = process.env.ZALOPAY_KEY1?.trim() ?? "";
  const key2 = process.env.ZALOPAY_KEY2?.trim() ?? "";
  const endpoint = process.env.ZALOPAY_ENDPOINT?.trim().replace(/\/+$/, "") ?? "";

  if (!rawAppId || !key1 || !key2 || !endpoint) {
    return null;
  }

  const appId = Number.parseInt(rawAppId, 10);
  if (!Number.isSafeInteger(appId) || appId <= 0 || String(appId) !== rawAppId) {
    return null;
  }

  if (!isValidHttpsEndpoint(endpoint)) {
    return null;
  }

  return {
    appId,
    key1,
    key2,
    endpoint,
    callbackUrl: getZaloPayCallbackUrl(),
  };
}

export function isZaloPayConfigured(): boolean {
  return getZaloPayConfig() !== null;
}

export function formatVnDatePrefix(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const yy = parts.find((p) => p.type === "year")?.value ?? "00";
  const mm = parts.find((p) => p.type === "month")?.value ?? "01";
  const dd = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${yy}${mm}${dd}`;
}

export function generateAppTransId(now = new Date()): string {
  const datePrefix = formatVnDatePrefix(now);
  const randomHex = crypto.randomBytes(10).toString("hex");
  const candidate = `${datePrefix}_${randomHex}`;
  return candidate.slice(0, 40);
}

export function computeCreateMac(
  key1: string,
  params: ZaloPayCreateMacParams
): string {
  const macInput = [
    params.app_id,
    params.app_trans_id,
    params.app_user,
    params.amount,
    params.app_time,
    params.embed_data,
    params.item,
  ].join("|");

  return crypto.createHmac("sha256", key1).update(macInput, "utf8").digest("hex");
}

export function computeQueryMac(
  key1: string,
  appId: number,
  appTransId: string
): string {
  const macInput = `${appId}|${appTransId}|${key1}`;
  return crypto.createHmac("sha256", key1).update(macInput, "utf8").digest("hex");
}

export function verifyCallbackMac(
  key2: string,
  data: string,
  mac: string
): boolean {
  if (!key2 || typeof data !== "string" || typeof mac !== "string") {
    return false;
  }

  const normalizedMac = mac.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedMac)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha256", key2)
    .update(data, "utf8")
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const actualBuf = Buffer.from(normalizedMac, "utf8");

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyCallbackPayload(
  payload: unknown,
  key2 = process.env.ZALOPAY_KEY2?.trim() ?? ""
): VerifyCallbackResult {
  if (!key2) {
    return { valid: false, reason: "missing_key2" };
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, reason: "invalid_payload" };
  }

  const record = payload as Record<string, unknown>;
  const dataStr = record.data;
  const macStr = record.mac;

  if (typeof dataStr !== "string" || typeof macStr !== "string") {
    return { valid: false, reason: "missing_data_or_mac" };
  }

  if (!verifyCallbackMac(key2, dataStr, macStr)) {
    return { valid: false, reason: "mac_mismatch" };
  }

  let parsedData: unknown;
  try {
    parsedData = JSON.parse(dataStr);
  } catch {
    return { valid: false, reason: "invalid_data_json" };
  }

  if (!parsedData || typeof parsedData !== "object" || Array.isArray(parsedData)) {
    return { valid: false, reason: "invalid_data_object" };
  }

  const rawData = parsedData as Record<string, unknown>;
  const appTransId =
    typeof rawData.app_trans_id === "string" ? rawData.app_trans_id.trim() : "";
  const rawZpTransId = rawData.zp_trans_id;
  const zpTransId =
    typeof rawZpTransId === "string"
      ? rawZpTransId.trim()
      : typeof rawZpTransId === "number" && Number.isFinite(rawZpTransId)
        ? String(rawZpTransId)
        : "";
  const amount =
    typeof rawData.amount === "number" ? rawData.amount : Number(rawData.amount);
  const appId =
    typeof rawData.app_id === "number" ? rawData.app_id : Number(rawData.app_id);

  if (!appTransId || !Number.isSafeInteger(amount) || amount <= 0) {
    return { valid: false, reason: "invalid_transaction_fields" };
  }

  const configuredAppIdRaw = process.env.ZALOPAY_APP_ID?.trim() ?? "";
  if (configuredAppIdRaw && rawData.app_id !== undefined) {
    const expectedAppId = Number.parseInt(configuredAppIdRaw, 10);
    if (
      Number.isSafeInteger(expectedAppId) &&
      expectedAppId > 0 &&
      String(expectedAppId) === configuredAppIdRaw &&
      appId !== expectedAppId
    ) {
      return { valid: false, reason: "app_id_mismatch" };
    }
  }

  return {
    valid: true,
    data: {
      appTransId,
      zpTransId,
      amount,
      appId: Number.isFinite(appId) ? appId : 0,
      serverTime:
        typeof rawData.server_time === "number" ? rawData.server_time : undefined,
      channel:
        typeof rawData.channel === "number" ? rawData.channel : undefined,
      merchantUserId:
        typeof rawData.merchant_user_id === "string"
          ? rawData.merchant_user_id
          : undefined,
      appUser:
        typeof rawData.app_user === "string" ? rawData.app_user : undefined,
      rawData,
    },
  };
}

export class ZaloPayAdapter implements PaymentProvider {
  readonly providerId = "zalopay" as const;

  isConfigured(): boolean {
    return isZaloPayConfigured();
  }

  async createDeposit(input: CreateDepositInput): Promise<CreateDepositResult> {
    const config = getZaloPayConfig();
    if (!config) {
      return {
        ok: false,
        appTransId: input.appTransId,
        orderUrl: null,
        qrCode: null,
        returnCode: -1,
        returnMessage: "Chưa cấu hình khóa ZaloPay API",
      };
    }

    const appTime = Date.now();
    const appUser = (input.userEmail || input.userId).slice(0, 50);

    // Serialize once so the exact strings signed in MAC are transmitted to ZaloPay.
    const embedDataJson = JSON.stringify({
      redirecturl: input.redirectUrl,
      deposit_id: input.depositId,
      ...(input.embedData ?? {}),
    });

    const itemJson = JSON.stringify([
      {
        itemid: "wallet_topup",
        itemname: "Nap vi HLoi Mods",
        itemprice: input.amount,
        itemquantity: 1,
      },
    ]);

    const mac = computeCreateMac(config.key1, {
      app_id: config.appId,
      app_trans_id: input.appTransId,
      app_user: appUser,
      amount: input.amount,
      app_time: appTime,
      embed_data: embedDataJson,
      item: itemJson,
    });

    const requestBody = {
      app_id: config.appId,
      app_user: appUser,
      app_trans_id: input.appTransId,
      app_time: appTime,
      amount: input.amount,
      item: itemJson,
      description: input.description,
      embed_data: embedDataJson,
      bank_code: "",
      callback_url: input.callbackUrl || config.callbackUrl,
      mac,
    };

    try {
      const response = await fetch(`${config.endpoint}/create`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
        redirect: "error",
        signal: AbortSignal.timeout(ZALOPAY_HTTP_TIMEOUT_MS),
      });

      const parsedJson =
        await readBoundedResponseJson<ZaloPayApiCreateResponse>(
          response,
          32_768
        );
      if (!parsedJson.ok) {
        return {
          ok: false,
          appTransId: input.appTransId,
          orderUrl: null,
          qrCode: null,
          zpTransToken: null,
          returnCode: -1,
          returnMessage: "Không nhận được phản hồi hợp lệ từ ZaloPay",
        };
      }

      const data = parsedJson.data;
      const returnCode = typeof data.return_code === "number" ? data.return_code : -1;
      const returnMessage =
        typeof data.return_message === "string"
          ? data.return_message
          : "Không nhận được phản hồi hợp lệ từ ZaloPay";

      if (!response.ok || returnCode !== 1) {
        return {
          ok: false,
          appTransId: input.appTransId,
          orderUrl: null,
          qrCode: null,
          zpTransToken: null,
          returnCode,
          returnMessage,
          raw: data,
        };
      }

      return {
        ok: true,
        appTransId: input.appTransId,
        orderUrl: typeof data.order_url === "string" ? data.order_url : null,
        qrCode: typeof data.qr_code === "string" ? data.qr_code : null,
        zpTransToken:
          typeof data.zp_trans_token === "string" ? data.zp_trans_token : null,
        returnCode,
        returnMessage,
        raw: data,
      };
    } catch {
      return {
        ok: false,
        appTransId: input.appTransId,
        orderUrl: null,
        qrCode: null,
        returnCode: -1,
        returnMessage: "Lỗi kết nối đến cổng thanh toán ZaloPay.",
      };
    }
  }

  verifyCallback(payload: unknown): VerifyCallbackResult {
    return verifyCallbackPayload(payload);
  }

  async queryDeposit(appTransId: string): Promise<QueryDepositResult> {
    const config = getZaloPayConfig();
    if (!config) {
      return {
        ok: false,
        status: "pending",
        returnCode: -1,
        returnMessage: "Chưa cấu hình khóa ZaloPay API",
      };
    }

    const mac = computeQueryMac(config.key1, config.appId, appTransId);

    try {
      const response = await fetch(`${config.endpoint}/query`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          app_id: config.appId,
          app_trans_id: appTransId,
          mac,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(ZALOPAY_HTTP_TIMEOUT_MS),
      });

      const parsedJson =
        await readBoundedResponseJson<ZaloPayApiQueryResponse>(
          response,
          32_768
        );
      if (!parsedJson.ok) {
        return {
          ok: false,
          status: "pending",
          returnCode: -1,
          returnMessage: "Phản hồi truy vấn ZaloPay không hợp lệ.",
        };
      }

      const data = parsedJson.data;
      const returnCode = typeof data.return_code === "number" ? data.return_code : 3;
      const subReturnCode =
        typeof data.sub_return_code === "number" ? data.sub_return_code : undefined;
      const returnMessage =
        typeof data.return_message === "string" ? data.return_message : "";
      const zpTransId =
        typeof data.zp_trans_id === "string"
          ? data.zp_trans_id
          : typeof data.zp_trans_id === "number" && Number.isFinite(data.zp_trans_id)
            ? String(data.zp_trans_id)
            : null;
      const amount =
        typeof data.amount === "number" && Number.isFinite(data.amount)
          ? data.amount
          : undefined;

      if (!response.ok) {
        return {
          ok: false,
          status: "pending",
          returnCode,
          subReturnCode,
          returnMessage: returnMessage || `HTTP ${response.status}`,
          raw: data,
        };
      }

      if (returnCode === 1) {
        return {
          ok: true,
          status: "paid",
          returnCode,
          subReturnCode,
          returnMessage,
          zpTransId,
          amount,
          raw: data,
        };
      }

      if (returnCode === 2) {
        return {
          ok: true,
          status: "failed",
          returnCode,
          subReturnCode,
          returnMessage,
          zpTransId,
          amount,
          raw: data,
        };
      }

      return {
        ok: true,
        status: "pending",
        returnCode,
        subReturnCode,
        returnMessage,
        zpTransId,
        amount,
        raw: data,
      };
    } catch {
      return {
        ok: false,
        status: "pending",
        returnCode: -1,
        returnMessage: "Lỗi kết nối khi truy vấn giao dịch ZaloPay.",
      };
    }
  }
}

export const ZaloPayProvider = new ZaloPayAdapter();

export interface ReconcileDepositOptions {
  admin?: SupabaseClient<Database>;
  provider?: PaymentProvider;
  now?: Date;
  throttleMs?: number;
  providerFilter?: string;
  allowExpiredRecovery?: boolean;
}

export interface ReconcileDepositOutcome {
  deposit: Deposit;
  action: "unchanged" | "credited" | "expired" | "failed" | "pending";
  queried: boolean;
  credited: boolean;
}

export function isZaloPayAmountMismatchError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as Record<string, unknown>;
  const text = `${String(record.message ?? "")} ${String(record.details ?? "")}`;
  return text.includes("AMOUNT_MISMATCH");
}

export function isZaloPayDepositNotPayableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as Record<string, unknown>;
  const text = `${String(record.message ?? "")} ${String(record.details ?? "")}`;
  return text.includes("DEPOSIT_NOT_PAYABLE");
}

function isPastExpiryGrace(expiresAt: string, now: Date): boolean {
  const expiresMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiresMs)) return false;
  return now.getTime() > expiresMs + ZALOPAY_EXPIRE_GRACE_MS;
}

function isQueryThrottled(
  lastQueriedAt: string | null,
  now: Date,
  throttleMs: number
): boolean {
  if (!lastQueriedAt) return false;
  const lastMs = new Date(lastQueriedAt).getTime();
  if (!Number.isFinite(lastMs)) return false;
  return now.getTime() - lastMs < throttleMs;
}

export async function reconcileDepositRecord(
  deposit: Deposit,
  options: ReconcileDepositOptions = {}
): Promise<ReconcileDepositOutcome> {
  const isRecoverableStatus =
    deposit.status === "pending" ||
    (Boolean(options.allowExpiredRecovery) && deposit.status === "expired");
  if (deposit.provider !== "zalopay" || !isRecoverableStatus) {
    return {
      deposit,
      action: "unchanged",
      queried: false,
      credited: false,
    };
  }

  const admin = options.admin ?? tryCreateAdminClient();
  const provider = options.provider ?? ZaloPayProvider;
  const now = options.now ?? new Date();
  const throttleMs = options.throttleMs ?? ZALOPAY_QUERY_THROTTLE_MS;

  if (!admin) {
    return {
      deposit,
      action: "pending",
      queried: false,
      credited: false,
    };
  }

  let currentDeposit = deposit;
  let queried = false;

  if (
    provider.isConfigured() &&
    !isQueryThrottled(currentDeposit.last_queried_at, now, throttleMs)
  ) {
    const nowIso = now.toISOString();
    const cutoffIso = new Date(now.getTime() - throttleMs).toISOString();
    const { data: touched } = await admin
      .from("deposits")
      .update({ last_queried_at: nowIso })
      .eq("id", currentDeposit.id)
      .eq("status", currentDeposit.status)
      .or(`last_queried_at.is.null,last_queried_at.lte.${cutoffIso}`)
      .select("*")
      .maybeSingle();

    if (!touched) {
      const { data: latestRow } = await admin
        .from("deposits")
        .select("*")
        .eq("id", currentDeposit.id)
        .maybeSingle();

      if (latestRow) {
        if (latestRow.status !== currentDeposit.status) {
          return {
            deposit: latestRow,
            action: latestRow.status === "paid" ? "credited" : "unchanged",
            queried: false,
            credited: latestRow.status === "paid",
          };
        }
        currentDeposit = latestRow;
      }
    } else {
      currentDeposit = touched;
      queried = true;
      const queryResult = await provider.queryDeposit(currentDeposit.app_trans_id);

      if (queryResult.status === "paid") {
        const creditAmount = queryResult.amount ?? currentDeposit.amount;
        const { data: creditData, error: creditError } = await admin.rpc(
          "credit_wallet_from_zalopay",
          {
            p_app_trans_id: currentDeposit.app_trans_id,
            p_zp_trans_id: queryResult.zpTransId ?? "",
            p_amount: creditAmount,
            p_raw_callback: (queryResult.raw ?? {}) as Json,
          }
        );

        if (!creditError) {
          const creditRecord =
            creditData &&
            typeof creditData === "object" &&
            !Array.isArray(creditData)
              ? (creditData as Record<string, unknown>)
              : null;

          if (creditRecord?.already_paid !== true) {
            await handleCheckoutIntentSideEffects(
              creditRecord?.checkout_intent_outcome,
              {
                source: "ZaloPay Reconcile",
                depositId: currentDeposit.id,
                amount: creditAmount,
              }
            );
          }

          const { data: paidRow } = await admin
            .from("deposits")
            .select("*")
            .eq("id", currentDeposit.id)
            .maybeSingle();

          return {
            deposit: paidRow ?? { ...currentDeposit, status: "paid" },
            action: "credited",
            queried: true,
            credited: true,
          };
        }

        if (isZaloPayAmountMismatchError(creditError)) {
          const mismatchNote =
            "Sai lệch số tiền callback/query so với giao dịch gốc (AMOUNT_MISMATCH)";
          try {
            const { data: notedRow } = await admin
              .from("deposits")
              .update({
                error_note: mismatchNote,
                raw_callback: (queryResult.raw ?? {}) as Json,
              })
              .eq("id", currentDeposit.id)
              .eq("status", "pending")
              .select("*")
              .maybeSingle();

            if (notedRow) {
              currentDeposit = notedRow;
            } else {
              currentDeposit = { ...currentDeposit, error_note: mismatchNote };
            }
          } catch {
            currentDeposit = { ...currentDeposit, error_note: mismatchNote };
          }

          let newlyRecorded = true;
          const bankRef = String(
            queryResult.zpTransId || currentDeposit.app_trans_id
          );
          try {
            if (typeof (admin as { rpc?: unknown }).rpc === "function") {
              const { data: recData } = await admin.rpc(
                "record_unmatched_bank_transfer",
                {
                  p_provider: "zalopay",
                  p_bank_ref: bankRef,
                  p_amount: creditAmount,
                  p_transfer_content: `ZaloPay ${currentDeposit.app_trans_id} (Yêu cầu: ${currentDeposit.amount}đ, Thực thu: ${creditAmount}đ)`,
                  p_extracted_codes: [currentDeposit.app_trans_id],
                  p_reason: "zalopay_amount_mismatch",
                  p_matched_deposit_id: currentDeposit.id,
                  p_matched_user_id: currentDeposit.user_id,
                  p_raw_payload: (queryResult.raw ?? {}) as Json,
                }
              );
              if (
                recData &&
                typeof recData === "object" &&
                !Array.isArray(recData) &&
                (recData as Record<string, unknown>).recorded === false
              ) {
                newlyRecorded = false;
              }
            }
          } catch {
            // Non-fatal fallback for lightweight mocks
          }

          if (newlyRecorded) {
            try {
              await dispatchAdminAlert({
                kind: "deposit",
                title: `ZaloPay thu tiền lệch mệnh giá (+${creditAmount.toLocaleString("vi-VN")} ₫)`,
                lines: [
                  `Mã GD: ${currentDeposit.app_trans_id} • Ref: ${bankRef}`,
                  `Yêu cầu: ${currentDeposit.amount.toLocaleString("vi-VN")} ₫ • Thực thu: ${creditAmount.toLocaleString("vi-VN")} ₫`,
                ],
              });
            } catch {
              // Non-fatal alert failure
            }
          }

          return {
            deposit: currentDeposit,
            action: "pending",
            queried: true,
            credited: false,
          };
        }

        if (isZaloPayDepositNotPayableError(creditError)) {
          let newlyRecorded = true;
          const bankRef = String(
            queryResult.zpTransId || currentDeposit.app_trans_id
          );
          try {
            if (typeof (admin as { rpc?: unknown }).rpc === "function") {
              const { data: recData } = await admin.rpc(
                "record_unmatched_bank_transfer",
                {
                  p_provider: "zalopay",
                  p_bank_ref: bankRef,
                  p_amount: creditAmount,
                  p_transfer_content: `ZaloPay reconcile ${currentDeposit.app_trans_id}`,
                  p_extracted_codes: [currentDeposit.app_trans_id],
                  p_reason: "zalopay_deposit_not_payable",
                  p_matched_deposit_id: currentDeposit.id,
                  p_matched_user_id: currentDeposit.user_id,
                  p_raw_payload: (queryResult.raw ?? {}) as Json,
                }
              );
              if (
                recData &&
                typeof recData === "object" &&
                !Array.isArray(recData) &&
                (recData as Record<string, unknown>).recorded === false
              ) {
                newlyRecorded = false;
              }
            }
          } catch {
            // Non-fatal fallback for lightweight mocks
          }

          if (newlyRecorded) {
            try {
              await dispatchAdminAlert({
                kind: "deposit",
                title: `Cảnh báo ZaloPay cần đối soát (+${creditAmount.toLocaleString("vi-VN")} ₫)`,
                lines: [
                  `Mã GD: ${currentDeposit.app_trans_id} • Lý do: zalopay_deposit_not_payable`,
                  ...(queryResult.zpTransId
                    ? [`ZaloPay Trans ID: ${queryResult.zpTransId}`]
                    : []),
                ],
              });
            } catch {
              // Non-fatal alert failure
            }
          }

          let latestDeposit: Deposit = currentDeposit;
          try {
            const { data: latestRow } = await admin
              .from("deposits")
              .select("*")
              .eq("id", currentDeposit.id)
              .maybeSingle();
            if (latestRow) {
              latestDeposit = latestRow;
            }
          } catch {
            // Keep currentDeposit snapshot if lookup fails
          }

          return {
            deposit: latestDeposit,
            action: latestDeposit.status === "paid" ? "credited" : "unchanged",
            queried: true,
            credited: latestDeposit.status === "paid",
          };
        }
      }

      if (queryResult.ok && queryResult.status === "failed") {
        const targetStatus = isPastExpiryGrace(currentDeposit.expires_at, now)
          ? "expired"
          : "failed";
        const { data: updated } = await admin
          .from("deposits")
          .update({
            status: targetStatus,
            error_note: queryResult.returnMessage || null,
          })
          .eq("id", currentDeposit.id)
          .eq("status", "pending")
          .select("*")
          .maybeSingle();

        if (updated) {
          return {
            deposit: updated,
            action: targetStatus,
            queried: true,
            credited: false,
          };
        }
      }
    }
  }

  if (
    currentDeposit.status === "pending" &&
    isPastExpiryGrace(currentDeposit.expires_at, now)
  ) {
    const { data: expiredRow } = await admin
      .from("deposits")
      .update({ status: "expired" })
      .eq("id", currentDeposit.id)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (expiredRow) {
      return {
        deposit: expiredRow,
        action: "expired",
        queried,
        credited: false,
      };
    }

    const { data: latestRow } = await admin
      .from("deposits")
      .select("*")
      .eq("id", currentDeposit.id)
      .maybeSingle();

    if (latestRow) {
      return {
        deposit: latestRow,
        action: latestRow.status === "paid" ? "credited" : "unchanged",
        queried,
        credited: latestRow.status === "paid",
      };
    }
  }

  return {
    deposit: currentDeposit,
    action: currentDeposit.status === "expired" ? "unchanged" : "pending",
    queried,
    credited: false,
  };
}

export interface ReconcileBatchSummary {
  scanned: number;
  credited: number;
  expired: number;
  failed: number;
  stillPending: number;
  errors: number;
}

export async function reconcilePendingDeposits(
  options: ReconcileDepositOptions & { limit?: number } = {}
): Promise<ReconcileBatchSummary> {
  const admin = options.admin ?? tryCreateAdminClient();
  if (!admin) {
    return {
      scanned: 0,
      credited: 0,
      expired: 0,
      failed: 0,
      stillPending: 0,
      errors: 0,
    };
  }

  const limit = Math.min(200, Math.max(1, options.limit ?? 50));
  const targetProvider = options.providerFilter ?? "zalopay";
  const now = options.now ?? new Date();
  const throttleMs = options.throttleMs ?? ZALOPAY_QUERY_THROTTLE_MS;
  const throttleCutoffIso = new Date(now.getTime() - throttleMs).toISOString();
  const expireCutoffIso = new Date(
    now.getTime() - ZALOPAY_EXPIRE_GRACE_MS
  ).toISOString();

  const baseQuery = admin
    .from("deposits")
    .select("*")
    .eq("status", "pending");

  const providerQuery =
    typeof (baseQuery as unknown as { eq?: unknown }).eq === "function"
      ? (
          baseQuery as unknown as {
            eq: (column: string, value: string) => typeof baseQuery;
          }
        ).eq("provider", targetProvider)
      : baseQuery;

  const filteredQuery =
    typeof (providerQuery as unknown as { or?: unknown }).or === "function"
      ? (
          providerQuery as unknown as {
            or: (filters: string) => typeof providerQuery;
          }
        ).or(
          `expires_at.lte.${expireCutoffIso},last_queried_at.is.null,last_queried_at.lte.${throttleCutoffIso}`
        )
      : providerQuery;

  const { data: pendingRows, error } = await filteredQuery
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error || !pendingRows) {
    return {
      scanned: 0,
      credited: 0,
      expired: 0,
      failed: 0,
      stillPending: 0,
      errors: 1,
    };
  }

  const eligibleRows = pendingRows.filter(
    (row) => row.provider === targetProvider
  );

  const summary: ReconcileBatchSummary = {
    scanned: eligibleRows.length,
    credited: 0,
    expired: 0,
    failed: 0,
    stillPending: 0,
    errors: 0,
  };

  const CONCURRENCY = 4;
  for (let i = 0; i < eligibleRows.length; i += CONCURRENCY) {
    const chunk = eligibleRows.slice(i, i + CONCURRENCY);
    const outcomes = await Promise.allSettled(
      chunk.map((row) =>
        reconcileDepositRecord(row, {
          ...options,
          admin,
          now,
        })
      )
    );

    for (const settled of outcomes) {
      if (settled.status === "rejected") {
        summary.errors += 1;
        continue;
      }
      const res = settled.value;
      if (res.action === "credited") summary.credited += 1;
      else if (res.action === "expired") summary.expired += 1;
      else if (res.action === "failed") summary.failed += 1;
      else if (res.action === "pending") summary.stillPending += 1;
    }
  }

  return summary;
}
