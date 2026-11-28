import "server-only";

export function isTurnstileConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY &&
      process.env.TURNSTILE_SECRET_KEY
  );
}

export interface TurnstileVerificationResult {
  success: boolean;
  configured: boolean;
  errorMessage?: string;
}

interface CloudflareTurnstileResponse {
  success?: boolean;
  "error-codes"?: string[];
}

export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string | null
): Promise<TurnstileVerificationResult> {
  if (!isTurnstileConfigured()) {
    return {
      success: true,
      configured: false,
    };
  }

  const cleanToken = token?.trim();
  if (!cleanToken) {
    return {
      success: false,
      configured: true,
      errorMessage: "Vui lòng hoàn thành xác minh bảo mật Turnstile.",
    };
  }

  const secret = process.env.TURNSTILE_SECRET_KEY!;
  const body = new URLSearchParams({
    secret,
    response: cleanToken,
  });

  if (remoteIp && remoteIp !== "unknown") {
    body.set("remoteip", remoteIp);
  }

  try {
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!response.ok) {
      return {
        success: false,
        configured: true,
        errorMessage: "Không thể kết nối máy chủ xác minh Turnstile.",
      };
    }

    const result = (await response.json()) as CloudflareTurnstileResponse;
    if (!result.success) {
      return {
        success: false,
        configured: true,
        errorMessage:
          "Xác minh bảo mật Turnstile không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.",
      };
    }

    return {
      success: true,
      configured: true,
    };
  } catch {
    return {
      success: false,
      configured: true,
      errorMessage: "Xác minh Turnstile bị gián đoạn. Vui lòng thử lại.",
    };
  }
}
