"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/audit";
import {
  AuthorizationError,
  evaluateStaffAccess,
  requireStaff,
} from "@/lib/auth/guards";
import {
  getProductSellerApproval,
  isDeletedTombstoneProfile,
  isProductOwnedBySeller,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { getRemainingStockLimit, isFixedAutoProduct } from "@/lib/utils/product-media";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import { escapePostgrestQuotedIlikePattern } from "@/lib/utils/store-search";
import { parseProductSnapshot } from "@/lib/validation/order";

export interface MemberSellerCandidate {
  id: string;
  handle: string;
  fullName: string | null;
  balance: number;
  createdAt: string;
}

export interface AdminSellerDetailProduct {
  id: string;
  name: string;
  slug: string;
  price: number;
  productMode: string;
  isFixedAuto: boolean;
  isVisible: boolean;
  isOnSale: boolean;
  availableKeys: number;
  stockLimit: number | null;
  soldCount: number;
  approvalStatus: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
}

export interface AdminSellerDetailOrder {
  id: string;
  orderCode: string;
  productName: string;
  quantity: number;
  totalAmount: number;
  fulfillmentMode: string;
  status: string;
  createdAt: string;
  completedAt: string | null;
  settlementStatus: "settled" | "pending_admin_review" | "not_applicable";
  settledAmount: number | null;
  settledAt: string | null;
}

export interface AdminSellerDetailCoupon {
  id: string;
  code: string;
  discountType: string;
  discountValue: number;
  usedCount: number;
  maxUses: number | null;
  isActive: boolean;
}

export interface AdminSellerDetailPayload {
  seller: {
    id: string;
    handle: string;
    fullName: string | null;
    isBanned: boolean;
    bannedReason: string | null;
    isActiveSellerRole: boolean;
    createdAt: string;
    walletBalance: number;
    bonusBalance: number;
  };
  products: AdminSellerDetailProduct[];
  orders: AdminSellerDetailOrder[];
  coupons: AdminSellerDetailCoupon[];
}

const batchConfirmPayoutSchema = z.object({
  sellerId: z.string().uuid("Mã Seller không hợp lệ."),
  orderIds: z
    .array(z.string().uuid("Mã đơn hàng không hợp lệ."))
    .min(1, "Cần chọn ít nhất 1 đơn hàng để quyết toán.")
    .max(50, "Tối đa quyết toán 50 đơn hàng mỗi đợt."),
  payoutPercent: z
    .number()
    .int("Tỷ lệ chia sẻ phải là số nguyên (0–100%).")
    .min(0, "Tỷ lệ tối thiểu 0%.")
    .max(100, "Tỷ lệ tối đa 100%."),
  isBonus: z.boolean().optional().default(false),
  note: z
    .string()
    .trim()
    .min(5, "Ghi chú đối soát cần tối thiểu 5 ký tự.")
    .max(400, "Ghi chú tối đa 400 ký tự."),
});

export async function searchMembersForSellerAction(query: string): Promise<{
  ok: boolean;
  members: MemberSellerCandidate[];
  message?: string;
}> {
  try {
    const ctx = await requireAdmin();
    const rl = await checkRateLimit("purchase", `admin-sellers-search:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        members: [],
        message: "Thao tác tìm kiếm quá nhanh. Vui lòng đợi ít giây.",
      };
    }

    const db = tryCreateAdminClient() ?? (await tryCreateClient());
    if (!db) {
      return {
        ok: false,
        members: [],
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const cleanQuery = query.trim().replace(/^@+/, "").slice(0, 60);
    let q = db
      .from("profiles")
      .select("id, username, email, full_name, role, staff_permissions, balance, is_banned, created_at")
      .eq("role", "member")
      .eq("is_banned", false)
      .order("created_at", { ascending: false })
      .limit(20);

    if (cleanQuery) {
      const escaped = `"%${escapePostgrestQuotedIlikePattern(cleanQuery)}%"`;
      q = q.or(`username.ilike.${escaped},full_name.ilike.${escaped}`);
    }

    const { data, error } = await q;
    if (error) {
      return {
        ok: false,
        members: [],
        message: "Không thể tìm kiếm danh sách khách hàng lúc này.",
      };
    }

    const members: MemberSellerCandidate[] = (data ?? [])
      .filter((row) => !isDeletedTombstoneProfile(row))
      .slice(0, 12)
      .map((row) => ({
        id: row.id,
        handle: formatAccountHandle(row),
        fullName: row.full_name ?? null,
        balance: Number(row.balance ?? 0),
        createdAt: row.created_at,
      }));

    return { ok: true, members };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, members: [], message: err.message };
    }
    return {
      ok: false,
      members: [],
      message: "Lỗi hệ thống khi tìm kiếm tài khoản khách hàng.",
    };
  }
}

export async function adminBatchConfirmSellerPayoutAction(
  input: z.input<typeof batchConfirmPayoutSchema>
): Promise<{
  ok: boolean;
  message: string;
  settledCount: number;
  skippedCount: number;
  totalCredited: number;
}> {
  try {
    const ctx = await requireAdmin();
    const rl = await checkRateLimit(
      "purchase",
      `admin-seller-batch-payout:${ctx.userId}`
    );
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Thao tác quyết toán quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
        settledCount: 0,
        skippedCount: 0,
        totalCredited: 0,
      };
    }

    const parsed = batchConfirmPayoutSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu quyết toán hàng loạt không hợp lệ.",
        settledCount: 0,
        skippedCount: 0,
        totalCredited: 0,
      };
    }

    const supabase = await tryCreateClient();
    const adminDb = tryCreateAdminClient() ?? supabase;
    if (!supabase || !adminDb) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ kết nối Supabase.",
        settledCount: 0,
        skippedCount: 0,
        totalCredited: 0,
      };
    }

    const uniqueOrderIds = Array.from(new Set(parsed.data.orderIds));
    const { data: orderRows, error: ordErr } = await adminDb
      .from("orders")
      .select("id, order_code, product_id, total_amount, status, product_snapshot")
      .in("id", uniqueOrderIds);

    if (ordErr || !orderRows) {
      return {
        ok: false,
        message: "Không thể tải danh sách đơn hàng cần quyết toán.",
        settledCount: 0,
        skippedCount: uniqueOrderIds.length,
        totalCredited: 0,
      };
    }

    const productIds = Array.from(new Set(orderRows.map((o) => o.product_id)));
    const { data: prodRows } =
      productIds.length > 0
        ? await adminDb
            .from("products")
            .select("id, product_specs")
            .in("id", productIds)
        : { data: [] };
    const prodSpecMap = new Map(
      (prodRows ?? []).map((p) => [p.id, p.product_specs])
    );

    let settledCount = 0;
    let skippedCount = 0;
    let totalCredited = 0;
    let lastErrorMessage: string | null = null;

    for (const ord of orderRows) {
      if (ord.status !== "completed") {
        skippedCount += 1;
        continue;
      }
      const settlement = parseOrderSellerSettlement(ord.product_snapshot);
      if (settlement?.status === "settled") {
        skippedCount += 1;
        continue;
      }
      const ownedByTargetSeller =
        settlement?.seller_id === parsed.data.sellerId ||
        isProductOwnedBySeller(prodSpecMap.get(ord.product_id), parsed.data.sellerId);
      if (!ownedByTargetSeller) {
        skippedCount += 1;
        continue;
      }

      const payoutAmount = Math.max(
        0,
        Math.round((ord.total_amount * parsed.data.payoutPercent) / 100)
      );

      const { error: rpcErr } = await supabase.rpc(
        "admin_confirm_seller_order_payout",
        {
          p_order_id: ord.id,
          p_payout_amount: payoutAmount,
          p_is_bonus: parsed.data.isBonus,
          p_note: `${parsed.data.note} (${parsed.data.payoutPercent}%)`.slice(0, 400),
        }
      );

      if (rpcErr) {
        skippedCount += 1;
        lastErrorMessage = mapRpcErrorToVietnamese(rpcErr);
      } else {
        settledCount += 1;
        totalCredited += payoutAmount;
      }
    }

    try {
      revalidatePath("/admin");
      revalidatePath("/admin/sellers");
      revalidatePath("/admin/transactions");
      revalidatePath("/admin/users");
      revalidatePath("/seller");
      revalidatePath("/seller/orders");
      revalidatePath("/transactions");
      revalidatePath("/account");
    } catch {
      // Safe fallback outside Next.js request context
    }

    if (settledCount === 0) {
      return {
        ok: false,
        message:
          lastErrorMessage ||
          "Không có đơn hợp lệ nào được quyết toán (các đơn có thể đã được cộng trước đó).",
        settledCount: 0,
        skippedCount,
        totalCredited: 0,
      };
    }

    return {
      ok: true,
      message: `Đã quyết toán ${settledCount} đơn và cộng +${totalCredited.toLocaleString("vi-VN")} ₫ (tỷ lệ ${parsed.data.payoutPercent}%)${skippedCount > 0 ? ` · bỏ qua ${skippedCount} đơn` : ""}.`,
      settledCount,
      skippedCount,
      totalCredited,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        message: err.message,
        settledCount: 0,
        skippedCount: 0,
        totalCredited: 0,
      };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi quyết toán hàng loạt cho Seller.",
      settledCount: 0,
      skippedCount: 0,
      totalCredited: 0,
    };
  }
}

export async function getAdminSellerDetailAction(sellerId: string): Promise<{
  ok: boolean;
  data?: AdminSellerDetailPayload;
  message?: string;
}> {
  try {
    const ctx = await requireStaff();
    if (isSellerProfile(ctx.profile)) {
      throw new AuthorizationError(
        "Bạn không có quyền xem quản trị tổng hợp Seller.",
        403,
        "FORBIDDEN"
      );
    }

    const isOwnerAdmin = ctx.profile.role === "admin";
    const canProducts = evaluateStaffAccess(ctx.profile, "manage_products").ok;
    const canOrders = evaluateStaffAccess(ctx.profile, "manage_orders").ok;
    const canUsers = evaluateStaffAccess(ctx.profile, "manage_users").ok;
    if (!isOwnerAdmin && !canProducts && !canOrders && !canUsers) {
      throw new AuthorizationError(
        "Bạn không có quyền truy cập chi tiết Seller.",
        403,
        "FORBIDDEN"
      );
    }

    const parsedId = z.string().uuid("Mã Seller không hợp lệ.").safeParse(sellerId);
    if (!parsedId.success) {
      return { ok: false, message: "Mã Seller không hợp lệ." };
    }

    const db = tryCreateAdminClient() ?? (await tryCreateClient());
    if (!db) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const [profileRes, productsRes, couponsRes] = await Promise.all([
      db
        .from("profiles")
        .select(
          "id, username, email, full_name, role, staff_permissions, balance, bonus_balance, is_banned, banned_reason, created_at"
        )
        .eq("id", parsedId.data)
        .maybeSingle(),
      db
        .from("products_public")
        .select(
          "id, name, slug, price, product_mode, available_keys, stock_limit, sold_count, is_visible, is_on_sale, product_specs"
        )
        .contains("product_specs", { seller_id: parsedId.data })
        .order("created_at", { ascending: false })
        .limit(60),
      isOwnerAdmin || canProducts
        ? db
            .from("coupons")
            .select(
              "id, code, discount_type, discount_value, used_count, max_uses, is_active"
            )
            .eq("created_by", parsedId.data)
            .order("created_at", { ascending: false })
            .limit(40)
        : Promise.resolve({ data: [] }),
    ]);

    const prof = profileRes.data;
    if (!prof || isDeletedTombstoneProfile(prof)) {
      return { ok: false, message: "Không tìm thấy hồ sơ đối tác Seller." };
    }

    const ownedProducts = (productsRes.data ?? []).filter((p) =>
      isProductOwnedBySeller(p.product_specs, parsedId.data)
    );
    const ownedProductIds = ownedProducts.map((p) => p.id);
    const productNameMap = new Map(ownedProducts.map((p) => [p.id, p.name]));

    const ordersRes =
      (isOwnerAdmin || canOrders) && ownedProductIds.length > 0
        ? await db
            .from("orders")
            .select(
              "id, order_code, product_id, quantity, total_amount, fulfillment_mode, status, created_at, approved_at, product_snapshot"
            )
            .in("product_id", ownedProductIds)
            .order("created_at", { ascending: false })
            .limit(50)
        : { data: [] };

    const products: AdminSellerDetailProduct[] = ownedProducts.map((p) => {
      const approval = getProductSellerApproval(p);
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        productMode: p.product_mode ?? "paid_auto",
        isFixedAuto: isFixedAutoProduct(p),
        isVisible: Boolean(p.is_visible),
        isOnSale: Boolean(p.is_on_sale),
        availableKeys: p.available_keys ?? 0,
        stockLimit: getRemainingStockLimit(p),
        soldCount: p.sold_count ?? 0,
        approvalStatus: approval.status,
        rejectionReason: approval.rejectionReason,
      };
    });

    const orders: AdminSellerDetailOrder[] = (ordersRes.data ?? []).map((ord) => {
      const settlement = parseOrderSellerSettlement(ord.product_snapshot);
      const snapName = parseProductSnapshot(ord.product_snapshot).name;
      const settlementStatus: AdminSellerDetailOrder["settlementStatus"] =
        ord.status === "completed"
          ? settlement?.status === "settled"
            ? "settled"
            : "pending_admin_review"
          : "not_applicable";
      return {
        id: ord.id,
        orderCode: ord.order_code,
        productName: productNameMap.get(ord.product_id) ?? snapName ?? "Sản phẩm",
        quantity: ord.quantity,
        totalAmount: isOwnerAdmin ? ord.total_amount : 0,
        fulfillmentMode: ord.fulfillment_mode,
        status: ord.status,
        createdAt: ord.created_at,
        completedAt: ord.approved_at,
        settlementStatus: isOwnerAdmin ? settlementStatus : "not_applicable",
        settledAmount: isOwnerAdmin ? (settlement?.settled_amount ?? null) : null,
        settledAt: isOwnerAdmin ? (settlement?.settled_at ?? null) : null,
      };
    });

    const coupons: AdminSellerDetailCoupon[] = (couponsRes.data ?? []).map((c) => ({
      id: c.id,
      code: c.code,
      discountType: c.discount_type,
      discountValue: c.discount_value,
      usedCount: c.used_count ?? 0,
      maxUses: c.max_uses ?? null,
      isActive: Boolean(c.is_active),
    }));

    return {
      ok: true,
      data: {
        seller: {
          id: prof.id,
          handle: formatAccountHandle(prof),
          fullName: prof.full_name ?? null,
          isBanned: Boolean(prof.is_banned),
          bannedReason: prof.banned_reason ?? null,
          isActiveSellerRole: isSellerProfile(prof),
          createdAt: prof.created_at,
          walletBalance: isOwnerAdmin ? Number(prof.balance ?? 0) : 0,
          bonusBalance: isOwnerAdmin ? Number(prof.bonus_balance ?? 0) : 0,
        },
        products,
        orders,
        coupons,
      },
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi tải chi tiết đối tác Seller.",
    };
  }
}
