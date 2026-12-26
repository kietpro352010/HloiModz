import "server-only";
import { cacheLife, cacheTag, revalidateTag, updateTag } from "next/cache";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { PrivateAlertSettings } from "@/lib/supabase/types";

export const PRIVATE_ALERT_SETTINGS_CACHE_TAG = "private-alert-settings";

export type AdminAlertKind =
  | "order"
  | "deposit"
  | "withdrawal"
  | "ticket"
  | "low_stock";

export interface AdminAlertPayload {
  kind: AdminAlertKind;
  title: string;
  lines: string[];
}

const DISCORD_ALLOWED_HOSTS = new Set([
  "discord.com",
  "discordapp.com",
  "ptb.discord.com",
  "canary.discord.com",
]);

function isSafeDiscordWebhookUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === "https:" &&
      DISCORD_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase()) &&
      parsed.pathname.startsWith("/api/webhooks/")
    );
  } catch {
    return false;
  }
}

async function postTelegramMessage(
  botToken: string,
  chatId: string,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanToken = botToken.trim();
  const cleanChatId = chatId.trim();
  if (!cleanToken || !cleanChatId) {
    return { ok: false, error: "Thiếu Bot Token hoặc Chat ID Telegram." };
  }
  if (/[\s/?#\\]/.test(cleanToken)) {
    return { ok: false, error: "Định dạng Bot Token Telegram không hợp lệ." };
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${cleanToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: cleanChatId,
          text: text.slice(0, 4000),
          disable_web_page_preview: true,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!res.ok) {
      return {
        ok: false,
        error: `Telegram phản hồi HTTP ${res.status}.`,
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Không thể kết nối tới Telegram API (timeout hoặc lỗi mạng).",
    };
  }
}

function escapeDiscordMarkdownLinks(text: string): string {
  return text.replace(/[\[\]()]/g, "\\$&");
}

async function postDiscordWebhook(
  webhookUrl: string,
  title: string,
  lines: string[]
): Promise<{ ok: boolean; error?: string }> {
  const cleanUrl = webhookUrl.trim();
  if (!isSafeDiscordWebhookUrl(cleanUrl)) {
    return {
      ok: false,
      error: "Discord Webhook URL không hợp lệ.",
    };
  }

  try {
    const safeDescription = lines
      .map((line) => escapeDiscordMarkdownLinks(line))
      .join("\n")
      .slice(0, 3800);
    const res = await fetch(cleanUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Shop ZeroxHL Alerts",
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: title.slice(0, 240),
            description: safeDescription,
            color: 0x1447e6,
            timestamp: new Date().toISOString(),
          },
        ],
      }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return {
        ok: false,
        error: `Discord phản hồi HTTP ${res.status}.`,
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Không thể kết nối tới Discord Webhook (timeout hoặc lỗi mạng).",
    };
  }
}

function shouldNotifyKind(
  settings: PrivateAlertSettings,
  kind: AdminAlertKind
): boolean {
  switch (kind) {
    case "order":
      return settings.notify_on_order;
    case "deposit":
      return settings.notify_on_deposit;
    case "withdrawal":
      return settings.notify_on_withdrawal;
    case "ticket":
      return settings.notify_on_ticket;
    case "low_stock":
      return settings.notify_on_low_stock;
  }
}

export async function getCachedPrivateAlertSettings(): Promise<PrivateAlertSettings | null> {
  "use cache";
  cacheTag(PRIVATE_ALERT_SETTINGS_CACHE_TAG);
  cacheLife("minutes");

  try {
    const admin = tryCreateAdminClient();
    if (!admin) return null;

    const { data, error } = await admin
      .from("admin_private_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) return null;
    return {
      telegram_enabled: data.telegram_enabled,
      telegram_bot_token: data.telegram_bot_token,
      telegram_chat_id: data.telegram_chat_id,
      discord_enabled: data.discord_enabled,
      discord_webhook_url: data.discord_webhook_url,
      notify_on_order: data.notify_on_order,
      notify_on_deposit: data.notify_on_deposit,
      notify_on_withdrawal: data.notify_on_withdrawal,
      notify_on_ticket: data.notify_on_ticket,
      notify_on_low_stock: data.notify_on_low_stock,
    };
  } catch {
    return null;
  }
}

export function invalidatePrivateAlertSettings(): void {
  try {
    updateTag(PRIVATE_ALERT_SETTINGS_CACHE_TAG);
  } catch {
    try {
      revalidateTag(PRIVATE_ALERT_SETTINGS_CACHE_TAG, { expire: 0 });
    } catch {
      // Safe fallback outside Next.js Request/Action AsyncStorage
    }
  }
}

export async function dispatchAdminAlert(
  payload: AdminAlertPayload
): Promise<void> {
  try {
    const data = await getCachedPrivateAlertSettings();
    if (!data) return;
    if (!shouldNotifyKind(data, payload.kind)) return;

    const formattedText = [
      `[Shop ZeroxHL] ${payload.title}`,
      ...payload.lines,
    ].join("\n");

    const tasks: Promise<unknown>[] = [];
    if (
      data.telegram_enabled &&
      data.telegram_bot_token.trim() &&
      data.telegram_chat_id.trim()
    ) {
      tasks.push(
        postTelegramMessage(
          data.telegram_bot_token,
          data.telegram_chat_id,
          formattedText
        )
      );
    }
    if (data.discord_enabled && isSafeDiscordWebhookUrl(data.discord_webhook_url)) {
      tasks.push(
        postDiscordWebhook(
          data.discord_webhook_url,
          payload.title,
          payload.lines
        )
      );
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
  } catch {
    // Không làm gián đoạn luồng giao dịch người dùng nếu bot bên ngoài lỗi
  }
}

export async function sendTestAdminAlert(
  channel: "telegram" | "discord",
  settings: Pick<
    PrivateAlertSettings,
    "telegram_bot_token" | "telegram_chat_id" | "discord_webhook_url"
  >
): Promise<{ ok: boolean; message: string }> {
  const stored = await getCachedPrivateAlertSettings();
  const title = "Kiểm tra kết nối cảnh báo Shop ZeroxHL";
  const lines = [
    "Đây là tin nhắn thử nghiệm từ trang Quản trị /admin/settings.",
    `Thời gian: ${new Date().toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    })}`,
  ];

  if (channel === "telegram") {
    const effectiveToken =
      settings.telegram_bot_token.trim() || stored?.telegram_bot_token?.trim() || "";
    const effectiveChatId =
      settings.telegram_chat_id.trim() || stored?.telegram_chat_id?.trim() || "";
    const res = await postTelegramMessage(
      effectiveToken,
      effectiveChatId,
      `[Shop ZeroxHL] ${title}\n${lines.join("\n")}`
    );
    return res.ok
      ? { ok: true, message: "Đã gửi tin nhắn thử tới Telegram Bot thành công." }
      : { ok: false, message: res.error ?? "Gửi thử Telegram thất bại." };
  }

  const effectiveWebhook =
    settings.discord_webhook_url.trim() || stored?.discord_webhook_url?.trim() || "";
  const res = await postDiscordWebhook(effectiveWebhook, title, lines);
  return res.ok
    ? { ok: true, message: "Đã gửi tin nhắn thử tới Discord Webhook thành công." }
    : { ok: false, message: res.error ?? "Gửi thử Discord thất bại." };
}
