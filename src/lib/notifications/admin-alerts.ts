import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { PrivateAlertSettings } from "@/lib/supabase/types";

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
          text,
          disable_web_page_preview: true,
        }),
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
    const res = await fetch(cleanUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "HLoi Mods Alerts",
        embeds: [
          {
            title: title.slice(0, 240),
            description: lines.join("\n").slice(0, 3800),
            color: 0x8b5cf6,
            timestamp: new Date().toISOString(),
          },
        ],
      }),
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

export async function dispatchAdminAlert(
  payload: AdminAlertPayload
): Promise<void> {
  try {
    const admin = tryCreateAdminClient();
    if (!admin) return;

    const { data, error } = await admin
      .from("admin_private_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) return;
    if (!shouldNotifyKind(data, payload.kind)) return;

    const formattedText = [
      `[HLoi Mods] ${payload.title}`,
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
  settings: PrivateAlertSettings
): Promise<{ ok: boolean; message: string }> {
  const title = "Kiểm tra kết nối cảnh báo HLoi Mods";
  const lines = [
    "Đây là tin nhắn thử nghiệm từ trang Quản trị /admin/settings.",
    `Thời gian: ${new Date().toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    })}`,
  ];

  if (channel === "telegram") {
    const res = await postTelegramMessage(
      settings.telegram_bot_token,
      settings.telegram_chat_id,
      `[HLoi Mods] ${title}\n${lines.join("\n")}`
    );
    return res.ok
      ? { ok: true, message: "Đã gửi tin nhắn thử tới Telegram Bot thành công." }
      : { ok: false, message: res.error ?? "Gửi thử Telegram thất bại." };
  }

  const res = await postDiscordWebhook(settings.discord_webhook_url, title, lines);
  return res.ok
    ? { ok: true, message: "Đã gửi tin nhắn thử tới Discord Webhook thành công." }
    : { ok: false, message: res.error ?? "Gửi thử Discord thất bại." };
}
