import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/types";
import { parseServiceFields } from "@/lib/utils/credential-format";
import {
  validateRawServiceInputsEntries,
  validateServiceInputsForProduct,
} from "@/lib/validation/service-inputs";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function coerceStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === "string") {
      out[k] = v;
    }
  }
  return out;
}

interface ProductServiceMetaRow {
  id: string;
  product_mode: string;
  service_fields: Json | null;
}

function validateAgainstProductMeta(
  meta: ProductServiceMetaRow | undefined,
  serviceInputs: Record<string, string>
): string | null {
  if (meta && meta.product_mode === "service") {
    const fields = parseServiceFields(meta.service_fields);
    if (fields.length > 0) {
      const check = validateServiceInputsForProduct(fields, serviceInputs);
      if (!check.ok) {
        return (
          check.firstError ??
          "Vui lòng điền đầy đủ và chính xác các trường thông tin dịch vụ bắt buộc."
        );
      }
      return null;
    }
  }

  if (Object.keys(serviceInputs).length > 0) {
    const fallback = validateRawServiceInputsEntries(serviceInputs);
    if (!fallback.ok) {
      return (
        fallback.firstError ??
        "Thông tin dịch vụ đính kèm không hợp lệ (vui lòng kiểm tra lại định dạng Email)."
      );
    }
  }
  return null;
}

export async function validateCheckoutIntentServiceInputs(
  supabase: SupabaseClient<Database>,
  checkoutIntent: Json | null
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (checkoutIntent === null) {
    return { ok: true };
  }
  if (typeof checkoutIntent !== "object" || Array.isArray(checkoutIntent)) {
    return { ok: false, error: "Dữ liệu đơn hàng đính kèm không hợp lệ." };
  }

  const record = checkoutIntent as Record<string, unknown>;
  const kind = typeof record.kind === "string" ? record.kind : "";

  if (kind === "single") {
    const productId =
      typeof record.product_id === "string" ? record.product_id.trim() : "";
    const serviceInputs = coerceStringRecord(record.service_inputs);

    let meta: ProductServiceMetaRow | undefined;
    if (UUID_RE.test(productId) && typeof supabase.from === "function") {
      try {
        const res = await supabase
          .from("products_public")
          .select("id, product_mode, service_fields")
          .eq("id", productId)
          .maybeSingle();
        if (res?.data && typeof res.data === "object") {
          meta = res.data as ProductServiceMetaRow;
        }
      } catch {
        // Fallback to raw entry validation when metadata lookup is unavailable
      }
    }

    const err = validateAgainstProductMeta(meta, serviceInputs);
    if (err) {
      return { ok: false, error: err };
    }
    return { ok: true };
  }

  if (kind === "cart") {
    const rawItems = Array.isArray(record.items) ? record.items : [];
    const parsedItems: Array<{
      productId: string;
      serviceInputs: Record<string, string>;
    }> = [];
    const productIds: string[] = [];

    for (const item of rawItems) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const itemRec = item as Record<string, unknown>;
      const pid =
        typeof itemRec.product_id === "string" ? itemRec.product_id.trim() : "";
      if (UUID_RE.test(pid) && !productIds.includes(pid)) {
        productIds.push(pid);
      }
      parsedItems.push({
        productId: pid,
        serviceInputs: coerceStringRecord(itemRec.service_inputs),
      });
    }

    const metaById = new Map<string, ProductServiceMetaRow>();
    if (productIds.length > 0 && typeof supabase.from === "function") {
      try {
        const res = await supabase
          .from("products_public")
          .select("id, product_mode, service_fields")
          .in("id", productIds);
        if (Array.isArray(res?.data)) {
          for (const row of res.data) {
            if (row && typeof row.id === "string") {
              metaById.set(row.id, row as ProductServiceMetaRow);
            }
          }
        }
      } catch {
        // Fallback to raw entry validation when metadata lookup is unavailable
      }
    }

    for (const item of parsedItems) {
      const err = validateAgainstProductMeta(
        item.productId ? metaById.get(item.productId) : undefined,
        item.serviceInputs
      );
      if (err) {
        return { ok: false, error: err };
      }
    }
    return { ok: true };
  }

  const topLevelInputs = coerceStringRecord(record.service_inputs);
  if (Object.keys(topLevelInputs).length > 0) {
    const fallback = validateRawServiceInputsEntries(topLevelInputs);
    if (!fallback.ok) {
      return {
        ok: false,
        error:
          fallback.firstError ??
          "Thông tin dịch vụ đính kèm không hợp lệ (vui lòng kiểm tra lại định dạng Email).",
      };
    }
  }

  return { ok: true };
}
