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

export function isEmailServiceField(
  fieldId: string,
  fieldLabel: string
): boolean {
  const combined = `${fieldId} ${fieldLabel}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return /(^|[\s_\-.:])(e-?mail|gmail|mail)($|[\s_\-.:])/i.test(combined);
}

export function isGmailSpecificField(
  fieldId: string,
  fieldLabel: string
): boolean {
  const combined = `${fieldId} ${fieldLabel}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return /\bgmail\b/i.test(combined);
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
    if (!EMAIL_STRICT_REGEX.test(trimmed)) {
      return {
        valid: false,
        error: `${field.label} không đúng định dạng email (VD: tenban@gmail.com).`,
      };
    }

    const atIndex = trimmed.lastIndexOf("@");
    const localPart = trimmed.slice(0, atIndex);
    const domain = trimmed.slice(atIndex + 1).toLowerCase();

    if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
      return {
        valid: false,
        error:
          "Không hỗ trợ email tạm thời/email rác. Vui lòng nhập email thật của bạn.",
      };
    }

    if (GMAIL_TYPO_DOMAINS.has(domain)) {
      const suggested = `${localPart}@gmail.com`;
      return {
        valid: false,
        error: `Có vẻ bạn gõ nhầm tên miền (${domain}). Ý bạn là ${suggested}?`,
        suggestedValue: suggested,
      };
    }

    if (
      isGmailSpecificField(field.id, field.label) &&
      domain !== "gmail.com" &&
      domain !== "googlemail.com"
    ) {
      return {
        valid: true,
        warning:
          "Sản phẩm yêu cầu Gmail (@gmail.com) — vui lòng kiểm tra lại nếu bạn cố ý dùng tên miền khác.",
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
