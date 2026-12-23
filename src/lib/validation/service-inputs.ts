import type { ServiceFieldConfig } from "@/lib/supabase/types";

export const EMAIL_STRICT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const DISPOSABLE_EMAIL_DOMAINS = new Set<string>([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "guerrillamail.com",
  "yopmail.com",
  "trashmail.com",
  "sharklasers.com",
  "throwawaymail.com",
  "dispostable.com",
  "getnada.com",
  "maildrop.cc",
]);

export const GMAIL_TYPO_DOMAINS = new Set<string>([
  "gmial.com",
  "gmal.com",
  "gamil.com",
  "gnail.com",
  "gmail.co",
  "gmail.con",
  "gmail.cm",
  "gmail.om",
  "gmai.com",
  "gmil.com",
  "gmail.vom",
  "gmali.com",
  "gmaill.com",
  "gmaol.com",
]);

const NON_SENSITIVE_GAME_PASS_RE =
  /(?:game|battle|season|vip|elite|booyah|royal)[\s_-]*pass(?![a-z0-9])/gi;

const SENSITIVE_SERVICE_FIELD_RE =
  /(?:password|passcode|passphrase|mat[_-\s]*khau|mat[_-\s]*ma|secret|recovery|backup[_-\s]*code|ma[_-\s]*du[_-\s]*phong|du[_-\s]*phong|ma[_-\s]*bao[_-\s]*mat|ma[_-\s]*xac[_-\s]*thuc|ma[_-\s]*khoi[_-\s]*phuc)|(?:^|[^a-z0-9])(?:pass|pwd|otp|token|cookie|2fa|auth|authenticator|pin|mk)(?:$|[^a-z0-9])/i;

function foldVietnameseAscii(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d");
}

function stripNonSensitivePassPhrases(asciiValue: string): string {
  return asciiValue.replace(NON_SENSITIVE_GAME_PASS_RE, " ");
}

export function isSensitiveServiceField(
  id: string,
  label?: string
): boolean {
  const cleanId = stripNonSensitivePassPhrases(foldVietnameseAscii(id));
  const cleanLabel = stripNonSensitivePassPhrases(
    foldVietnameseAscii(label ?? "")
  );
  return (
    SENSITIVE_SERVICE_FIELD_RE.test(cleanId) ||
    SENSITIVE_SERVICE_FIELD_RE.test(cleanLabel)
  );
}

export function isEmailServiceField(
  fieldId: string,
  fieldLabel: string
): boolean {
  const combined = `${fieldId} ${fieldLabel}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return /(^|[^a-z0-9])(e-?mail|gmail|mail)([^a-z0-9]|$)/i.test(combined);
}

export function isGmailSpecificField(
  fieldId: string,
  fieldLabel: string
): boolean {
  const combined = `${fieldId} ${fieldLabel}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return /(^|[^a-z0-9])gmail([^a-z0-9]|$)/i.test(combined);
}

export interface ServiceFieldValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
  suggestedValue?: string;
}

export function validateServiceFieldValue(
  field: Pick<ServiceFieldConfig, "id" | "label" | "required">,
  rawValue: string
): ServiceFieldValidationResult {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    if (field.required !== false) {
      return {
        valid: false,
        error: `Vui lòng nhập ${field.label.toLowerCase()}.`,
      };
    }
    return { valid: true };
  }

  if (isEmailServiceField(field.id, field.label)) {
    const emailLines = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    let gmailWarning: string | undefined;
    for (const line of emailLines) {
      if (!EMAIL_STRICT_REGEX.test(line)) {
        return {
          valid: false,
          error: `${field.label} không đúng định dạng email (VD: tenban@gmail.com).`,
        };
      }

      const atIndex = line.lastIndexOf("@");
      const localPart = line.slice(0, atIndex);
      const domain = line.slice(atIndex + 1).toLowerCase();

      if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
        return {
          valid: false,
          error:
            "Không hỗ trợ email tạm thời/email rác. Vui lòng nhập email thật của bạn.",
        };
      }

      if (GMAIL_TYPO_DOMAINS.has(domain)) {
        const suggestedLine = `${localPart}@gmail.com`;
        const suggested =
          emailLines.length === 1
            ? suggestedLine
            : emailLines.map((l) => (l === line ? suggestedLine : l)).join("\n");
        return {
          valid: false,
          error: `Có vẻ bạn gõ nhầm tên miền (${domain}). Ý bạn là ${suggestedLine}?`,
          suggestedValue: suggested,
        };
      }

      if (
        isGmailSpecificField(field.id, field.label) &&
        domain !== "gmail.com" &&
        domain !== "googlemail.com"
      ) {
        gmailWarning =
          "Sản phẩm yêu cầu Gmail (@gmail.com) — vui lòng kiểm tra lại nếu bạn cố ý dùng tên miền khác.";
      }
    }

    if (gmailWarning) {
      return {
        valid: true,
        warning: gmailWarning,
      };
    }
  }

  return { valid: true };
}

export interface ServiceInputsValidationSummary {
  ok: boolean;
  fieldErrors: Record<string, string>;
  fieldWarnings: Record<string, string>;
  suggestedValues: Record<string, string>;
  firstError: string | null;
}

export function validateServiceInputsForProduct(
  serviceFields: readonly ServiceFieldConfig[],
  serviceInputs: Record<string, string> | undefined
): ServiceInputsValidationSummary {
  const fieldErrors: Record<string, string> = {};
  const fieldWarnings: Record<string, string> = {};
  const suggestedValues: Record<string, string> = {};
  let firstError: string | null = null;

  for (const field of serviceFields) {
    const rawVal =
      serviceInputs?.[field.id] ?? serviceInputs?.[field.label] ?? "";
    const res = validateServiceFieldValue(field, rawVal);
    if (!res.valid && res.error) {
      fieldErrors[field.id] = res.error;
      if (!firstError) {
        firstError = res.error;
      }
      if (res.suggestedValue) {
        suggestedValues[field.id] = res.suggestedValue;
      }
    } else if (res.warning) {
      fieldWarnings[field.id] = res.warning;
    }
  }

  return {
    ok: firstError === null,
    fieldErrors,
    fieldWarnings,
    suggestedValues,
    firstError,
  };
}

export function validateRawServiceInputsEntries(
  entries: Record<string, string> | undefined
): ServiceInputsValidationSummary {
  const fieldErrors: Record<string, string> = {};
  const fieldWarnings: Record<string, string> = {};
  const suggestedValues: Record<string, string> = {};
  let firstError: string | null = null;

  if (!entries || typeof entries !== "object") {
    return {
      ok: true,
      fieldErrors,
      fieldWarnings,
      suggestedValues,
      firstError,
    };
  }

  for (const [k, rawVal] of Object.entries(entries)) {
    if (typeof rawVal !== "string") continue;
    const res = validateServiceFieldValue(
      { id: k, label: k, required: false },
      rawVal
    );
    if (!res.valid && res.error) {
      fieldErrors[k] = res.error;
      if (!firstError) {
        firstError = res.error;
      }
      if (res.suggestedValue) {
        suggestedValues[k] = res.suggestedValue;
      }
    } else if (res.warning) {
      fieldWarnings[k] = res.warning;
    }
  }

  return {
    ok: firstError === null,
    fieldErrors,
    fieldWarnings,
    suggestedValues,
    firstError,
  };
}
