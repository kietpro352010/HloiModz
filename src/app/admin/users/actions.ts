"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import {
  AuthorizationError,
  evaluateStaffAccess,
  requirePermission,
} from "@/lib/auth/guards";
import {
  getProductSellerInfo,
  isDeletedTombstoneProfile,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import {
  formatAccountHandle,
  usernameToInternalEmail,
} from "@/lib/auth/username";
import {
  CATALOG_LIST_TAG,
  expireCatalogTag,
  invalidateProductCatalogCache,
} from "@/lib/catalog/store-catalog";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import type {
  Deposit,
  Json,
  OrderFulfillmentMode,
  OrderStatus,
  Profile,
  TicketPriority,
  TicketStatus,
  WalletTransaction,
} from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import { parseProductSnapshot } from "@/lib/validation/order";
import {
  adjustBalanceSchema,
  deleteUserAccountSchema,
  resetUserPasswordSchema,
  setUserBanSchema,
  updateUserRoleSchema,
  type AdjustBalanceInput,
  type DeleteUserAccountInput,
  type ResetUserPasswordInput,
  type SetUserBanInput,
  type UpdateUserRoleInput,
} from "@/lib/validation/admin";

export interface AdminUserActionResult {
  ok: boolean;
  message: string;
}

export async function adminSetUserBanAction(
  input: SetUserBanInput
): Promise<AdminUserActionResult> {
  try {
    const ctx = await requirePermission("manage_users");
    const rl = await checkRateLimit("purchase", `admin-users:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Thao tác quản trị quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const parsed = setUserBanSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.",
      };
    }

    if (parsed.data.targetUserId === ctx.userId) {
      return {
        ok: false,
        message: "Không thể tự khóa hoặc mở khóa tài khoản của chính mình.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const adminClient = tryCreateAdminClient();
    let targetIsSeller = false;
    if (adminClient && typeof adminClient.from === "function") {
      const { data: targetProfile } = await adminClient
        .from("profiles")
        .select("id, username, role, staff_permissions")
        .eq("id", parsed.data.targetUserId)
        .maybeSingle();
      if (targetProfile) {
        targetIsSeller = isSellerProfile(targetProfile);
        if (isDeletedTombstoneProfile(targetProfile)) {
          return {
            ok: false,
            message:
              "Tài khoản này đã bị xóa vĩnh viễn nên không thể khóa hoặc mở khóa lại.",
          };
        }
        if (
          (targetProfile.role === "admin" || targetProfile.role === "staff") &&
          ctx.profile.role !== "admin"
        ) {
          return {
            ok: false,
            message:
              "Chỉ Chủ cửa hàng (Admin) mới được phép khóa hoặc mở khóa tài khoản Nhân viên / Seller.",
          };
        }
      }
    }

    const rawReason = parsed.data.reason.trim();
    const rawCodepoints = Array.from(rawReason).length;
    const effectiveReason =
      rawCodepoints >= 5
        ? rawReason
        : rawCodepoints > 0
          ? `${rawReason} (Admin)`
          : parsed.data.isBanned
            ? "Quản trị viên khóa tài khoản"
            : "Quản trị viên mở khóa tài khoản";

    const { error } = await supabase.rpc("admin_set_user_ban", {
      p_target_user_id: parsed.data.targetUserId,
      p_is_banned: parsed.data.isBanned,
      p_reason: effectiveReason,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    if (adminClient) {
      if (parsed.data.isBanned && targetIsSeller) {
        try {
          const { data: sellerProducts } = await adminClient
            .from("products")
            .select("id, slug, product_specs")
            .contains("product_specs", { seller_id: parsed.data.targetUserId });
          const ownedProducts = (sellerProducts ?? []).filter(
            (p) =>
              getProductSellerInfo(p.product_specs).sellerId ===
              parsed.data.targetUserId
          );
          if (ownedProducts.length > 0) {
            const ownedIds = ownedProducts.map((p) => p.id);
            await adminClient
              .from("products")
              .update({ is_visible: false, is_on_sale: false })
              .in("id", ownedIds);
            try {
              invalidateProductCatalogCache(ownedProducts.map((p) => p.slug));
            } catch {
              // Safe fallback outside Next.js cache context
            }
          }
        } catch {
          // Best-effort secondary sweep; DB trigger also enforces product pause & order block
        }
      }

      try {
        await adminClient.auth.admin.updateUserById(
          parsed.data.targetUserId,
          {
            ban_duration: parsed.data.isBanned ? "876000h" : "none",
          }
        );
      } catch {
        // Best-effort GoTrue session revocation; profiles.is_banned enforces SSR & RPC guards.
      }
    }

    try {
      expireCatalogTag(CATALOG_LIST_TAG);
    } catch {
      // Safe fallback outside Next.js cache context
    }
    try {
      revalidatePath("/");
      revalidatePath("/admin");
      revalidatePath("/admin/users");
      revalidatePath("/admin/sellers");
      revalidatePath("/admin/transactions");
    } catch {
      // Safe fallback outside Next.js request context
    }

    return {
      ok: true,
      message: parsed.data.isBanned
        ? "Đã khóa tài khoản thành công."
        : "Đã mở khóa tài khoản thành công.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi cập nhật trạng thái khóa." };
  }
}

export async function adminAdjustBalanceAction(
  input: AdjustBalanceInput
): Promise<AdminUserActionResult> {
  try {
    const ctx = await requirePermission("manage_users");
    if (ctx.profile.role !== "admin") {
      return {
        ok: false,
        message: "Chỉ quản trị viên (Admin) mới có quyền điều chỉnh số dư ví.",
      };
    }
    const rl = await checkRateLimit("purchase", `admin-users:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Thao tác điều chỉnh số dư quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }

    const parsed = adjustBalanceSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dữ liệu điều chỉnh không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const useBonusWallet = Boolean(parsed.data.isBonus);

    const { error } = await supabase.rpc("admin_adjust_balance", {
      p_target_user_id: parsed.data.targetUserId,
      p_amount: parsed.data.amount,
      p_reason: parsed.data.reason,
      p_is_bonus: useBonusWallet,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    try {
      revalidatePath("/admin/users");
      revalidatePath("/admin");
      revalidatePath("/admin/transactions");
      revalidatePath("/deposit");
      revalidatePath("/transactions");
      revalidatePath("/account");
    } catch {
      // Safe fallback outside Next.js request context
    }

    const walletKindLabel =
      parsed.data.amount > 0
        ? useBonusWallet
          ? " (cộng vào Ví thưởng khuyến mãi)"
          : " (cộng vào Ví tiền nạp thực)"
        : useBonusWallet
          ? " (trừ ưu tiên từ Ví thưởng khuyến mãi)"
          : " (trừ từ Ví tiền nạp thực)";

    return {
      ok: true,
      message: `Đã điều chỉnh số dư ${parsed.data.amount > 0 ? "+" : ""}${parsed.data.amount.toLocaleString("vi-VN")} ₫${walletKindLabel}.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi điều chỉnh số dư." };
  }
}

export async function adminUpdateUserRoleAction(
  input: UpdateUserRoleInput
): Promise<AdminUserActionResult> {
  try {
    const ctx = await requirePermission("manage_users");
    if (ctx.profile.role !== "admin") {
      return {
        ok: false,
        message: "Chỉ quản trị viên (Admin) mới có quyền thay đổi vai trò.",
      };
    }
    const rl = await checkRateLimit("purchase", `admin-users:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Thao tác phân quyền quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }

    const parsed = updateUserRoleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Thông tin phân quyền không hợp lệ.",
      };
    }

    if (parsed.data.targetUserId === ctx.userId) {
      return {
        ok: false,
        message: "Không thể tự thay đổi vai trò của chính mình.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    if (parsed.data.role === "seller") {
      const adminClient = tryCreateAdminClient();
      if (!adminClient) {
        return {
          ok: false,
          message:
            "Chưa cấu hình đầy đủ Supabase Admin (SUPABASE_SERVICE_ROLE_KEY).",
        };
      }

      const { data: oldProfile, error: findErr } = await adminClient
        .from("profiles")
        .select("id, username, role, staff_permissions")
        .eq("id", parsed.data.targetUserId)
        .maybeSingle();

      if (findErr || !oldProfile || isDeletedTombstoneProfile(oldProfile)) {
        return { ok: false, message: "Không tìm thấy người dùng cần phân quyền." };
      }

      const sellerPerms: Json = { is_seller: true };
      const { error: updErr } = await adminClient
        .from("profiles")
        .update({
          role: "staff",
          staff_permissions: sellerPerms,
        })
        .eq("id", parsed.data.targetUserId);

      if (updErr) {
        return {
          ok: false,
          message: mapRpcErrorToVietnamese(updErr),
        };
      }

      await writeAdminAuditLog(adminClient, {
        actorId: ctx.userId,
        action: "admin_update_user_role",
        targetType: "profile",
        targetId: parsed.data.targetUserId,
        oldData: {
          role: oldProfile.role,
          staff_permissions: oldProfile.staff_permissions,
        },
        newData: {
          role: "seller",
          db_role: "staff",
          staff_permissions: sellerPerms,
        },
        reason: parsed.data.reason,
      });

      try {
        revalidatePath("/admin");
        revalidatePath("/admin/users");
        revalidatePath("/admin/sellers");
        revalidatePath("/admin/products");
        revalidatePath("/admin/coupons");
        revalidatePath("/admin/transactions");
        revalidatePath("/seller");
        revalidatePath("/seller/orders");
        revalidatePath("/seller/products");
        revalidatePath("/seller/coupons");
      } catch {
        // Safe fallback outside Next.js request context
      }

      return {
        ok: true,
        message: "Đã cấp quyền Seller (Đối tác bán hàng) thành công.",
      };
    }

    const adminClientForDemotion = tryCreateAdminClient();
    let wasActiveSeller = false;
    if (adminClientForDemotion) {
      const { data: prevProf } = await adminClientForDemotion
        .from("profiles")
        .select("id, role, staff_permissions")
        .eq("id", parsed.data.targetUserId)
        .maybeSingle();
      wasActiveSeller = Boolean(prevProf && isSellerProfile(prevProf));
    }

    const permissionsPayload: Json =
      parsed.data.role === "staff"
        ? (parsed.data.staffPermissions as unknown as Json)
        : {};

    const { error } = await supabase.rpc("admin_update_user_role", {
      p_target_user_id: parsed.data.targetUserId,
      p_role: parsed.data.role,
      p_staff_permissions: permissionsPayload,
      p_reason: parsed.data.reason,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    let pausedDemotedSellerProducts = 0;
    if (wasActiveSeller && parsed.data.role === "member" && adminClientForDemotion) {
      const { data: sellerProds } = await adminClientForDemotion
        .from("products")
        .select("id, slug, product_specs")
        .contains("product_specs", { seller_id: parsed.data.targetUserId });
      const owned = (sellerProds ?? []).filter(
        (p) => getProductSellerInfo(p.product_specs).sellerId === parsed.data.targetUserId
      );
      if (owned.length > 0) {
        await adminClientForDemotion
          .from("products")
          .update({ is_visible: false, is_on_sale: false })
          .in(
            "id",
            owned.map((p) => p.id)
          );
        pausedDemotedSellerProducts = owned.length;
        try {
          invalidateProductCatalogCache(owned.map((p) => p.slug));
        } catch {
          // Safe fallback outside Next.js cache context
        }
      }
    }

    try {
      revalidatePath("/admin");
      revalidatePath("/admin/users");
      revalidatePath("/admin/sellers");
      revalidatePath("/admin/products");
      revalidatePath("/admin/coupons");
      revalidatePath("/admin/transactions");
      revalidatePath("/seller");
      revalidatePath("/seller/orders");
      revalidatePath("/seller/products");
      revalidatePath("/seller/coupons");
      revalidatePath("/store");
      revalidatePath("/");
    } catch {
      // Safe fallback outside Next.js request context
    }

    return {
      ok: true,
      message:
        pausedDemotedSellerProducts > 0
          ? `Đã cập nhật vai trò và tạm ẩn ${pausedDemotedSellerProducts} sản phẩm của đối tác Seller cũ.`
          : "Đã cập nhật vai trò và quyền hạn thành công.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi cập nhật phân quyền." };
  }
}

export async function adminDeleteUserAction(
  input: DeleteUserAccountInput
): Promise<AdminUserActionResult> {
  try {
    const ctx = await requirePermission("manage_users");
    if (ctx.profile.role !== "admin") {
      return {
        ok: false,
        message: "Chỉ quản trị viên (Admin) mới có quyền xóa tài khoản.",
      };
    }
    const rl = await checkRateLimit("purchase", `admin-users:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Thao tác xóa tài khoản quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }

    const parsed = deleteUserAccountSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dữ liệu xóa tài khoản không hợp lệ.",
      };
    }

    if (parsed.data.targetUserId === ctx.userId) {
      return {
        ok: false,
        message: "Không thể tự xóa tài khoản quản trị đang đăng nhập.",
      };
    }

    const adminClient = tryCreateAdminClient();
    const supabase = await tryCreateClient();
    if (!adminClient || !supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ Supabase Admin (SUPABASE_SERVICE_ROLE_KEY).",
      };
    }

    const { data: targetProfile, error: profileErr } = await adminClient
      .from("profiles")
      .select("*")
      .eq("id", parsed.data.targetUserId)
      .maybeSingle();

    if (profileErr || !targetProfile || isDeletedTombstoneProfile(targetProfile)) {
      return { ok: false, message: "Không tìm thấy tài khoản cần xóa." };
    }

    if (targetProfile.role === "admin") {
      return {
        ok: false,
        message:
          "Không thể xóa trực tiếp tài khoản Quản trị viên. Vui lòng hạ quyền xuống Khách hàng trước.",
      };
    }

    const originalHandle = formatAccountHandle(targetProfile);
    const effectiveDeleteReason =
      parsed.data.reason.trim() || "Quản trị viên xóa tài khoản";

    const [
      activeOrdersRes,
      pendingWithdrawalsRes,
      ledgerTxRes,
      actorLedgerTxRes,
      actorAuditLogRes,
      sellerProductsRes,
    ] = await Promise.all([
      adminClient
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("user_id", parsed.data.targetUserId)
        .in("status", ["pending_approval", "in_progress"]),
      adminClient
        .from("withdrawal_requests")
        .select("id", { count: "exact", head: true })
        .eq("user_id", parsed.data.targetUserId)
        .eq("status", "pending"),
      adminClient
        .from("wallet_transactions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", parsed.data.targetUserId),
      adminClient
        .from("wallet_transactions")
        .select("id", { count: "exact", head: true })
        .eq("actor_id", parsed.data.targetUserId),
      adminClient
        .from("admin_audit_logs")
        .select("id", { count: "exact", head: true })
        .eq("actor_id", parsed.data.targetUserId),
      adminClient
        .from("products")
        .select("id, slug, product_specs")
        .contains("product_specs", { seller_id: parsed.data.targetUserId }),
    ]);

    if ((activeOrdersRes.count ?? 0) > 0) {
      return {
        ok: false,
        message:
          "Tài khoản đang có đơn hàng chờ xử lý. Vui lòng hoàn tất hoặc hoàn tiền đơn trước khi xóa.",
      };
    }

    if ((pendingWithdrawalsRes.count ?? 0) > 0) {
      return {
        ok: false,
        message:
          "Tài khoản đang có yêu cầu rút tiền chờ duyệt. Vui lòng từ chối hoặc hoàn tất trước khi xóa.",
      };
    }

    const ownedSellerProducts = (sellerProductsRes.data ?? []).filter(
      (p) => getProductSellerInfo(p.product_specs).sellerId === parsed.data.targetUserId
    );
    let sellerProductOrderHistoryCount = 0;

    if (ownedSellerProducts.length > 0) {
      const ownedProductIds = ownedSellerProducts.map((p) => p.id);
      const idChunks: string[][] = [];
      for (let i = 0; i < ownedProductIds.length; i += 100) {
        idChunks.push(ownedProductIds.slice(i, i + 100));
      }

      const BATCH_SIZE = 500;
      for (const chunk of idChunks) {
        let offset = 0;
        while (true) {
          const baseQuery = adminClient
            .from("orders")
            .select("id, status, product_snapshot")
            .in("product_id", chunk);
          const pagedQuery =
            typeof (baseQuery as { order?: unknown }).order === "function" &&
            typeof (baseQuery as { range?: unknown }).range === "function"
              ? baseQuery
                  .order("created_at", { ascending: false })
                  .range(offset, offset + BATCH_SIZE - 1)
              : baseQuery.limit(BATCH_SIZE);

          const { data: sellerOrders, error: sellerOrdersErr } = await pagedQuery;
          if (sellerOrdersErr) {
            return {
              ok: false,
              message:
                "Không thể kiểm tra đơn hàng của đối tác Seller trước khi xóa. Vui lòng thử lại.",
            };
          }

          const batchRows = sellerOrders ?? [];
          sellerProductOrderHistoryCount += batchRows.length;

          const hasPendingSellerOrder = batchRows.some(
            (ord) =>
              ord.status === "pending_approval" || ord.status === "in_progress"
          );
          if (hasPendingSellerOrder) {
            return {
              ok: false,
              message:
                "Đối tác Seller này vẫn còn đơn hàng của khách đang chờ giao/đang xử lý. Vui lòng hoàn tất hoặc hoàn tiền đơn trước khi xóa.",
            };
          }

          const hasUnsettledSellerOrder = batchRows.some((ord) => {
            if (ord.status !== "completed") return false;
            const settlement = parseOrderSellerSettlement(ord.product_snapshot);
            return settlement?.status !== "settled";
          });
          if (hasUnsettledSellerOrder) {
            return {
              ok: false,
              message:
                "Đối tác Seller này vẫn còn đơn hàng hoàn tất chưa quyết toán cộng tiền. Vui lòng quyết toán xong trước khi xóa tài khoản.",
            };
          }

          if (
            batchRows.length < BATCH_SIZE ||
            typeof (baseQuery as { range?: unknown }).range !== "function"
          ) {
            break;
          }
          offset += BATCH_SIZE;
        }
      }

      for (const chunk of idChunks) {
        await adminClient
          .from("products")
          .update({ is_visible: false, is_on_sale: false })
          .in("id", chunk);
      }
    }

    const hasImmutableReferences =
      (ledgerTxRes.count ?? 0) > 0 ||
      (actorLedgerTxRes.count ?? 0) > 0 ||
      (actorAuditLogRes.count ?? 0) > 0 ||
      sellerProductOrderHistoryCount > 0;

    if (!hasImmutableReferences) {
      // Safe complete deletion when user has zero append-only references (ledger/audit/seller orders)
      await adminClient
        .from("product_keys")
        .update({ sold_to: null, order_id: null })
        .eq("sold_to", parsed.data.targetUserId);

      await adminClient
        .from("unmatched_bank_transfers")
        .update({ matched_user_id: null, matched_deposit_id: null })
        .eq("matched_user_id", parsed.data.targetUserId);

      await adminClient
        .from("withdrawal_requests")
        .delete()
        .eq("user_id", parsed.data.targetUserId);

      await adminClient
        .from("deposits")
        .delete()
        .eq("user_id", parsed.data.targetUserId);

      await adminClient
        .from("orders")
        .delete()
        .eq("user_id", parsed.data.targetUserId);

      const { error: delProfileErr } = await adminClient
        .from("profiles")
        .delete()
        .eq("id", parsed.data.targetUserId);

      if (delProfileErr) {
        return {
          ok: false,
          message: mapRpcErrorToVietnamese(delProfileErr),
        };
      }

      try {
        await adminClient.auth.admin.deleteUser(parsed.data.targetUserId);
      } catch {
        // Fallback when running without live GoTrue HTTP service (e.g., local PGlite tests)
      }

      await writeAdminAuditLog(adminClient, {
        actorId: ctx.userId,
        action: "admin_delete_user",
        targetType: "profile",
        targetId: parsed.data.targetUserId,
        oldData: {
          username: targetProfile.username,
          email: targetProfile.email,
          role: targetProfile.role,
          balance: targetProfile.balance,
          paused_seller_products: ownedSellerProducts.length,
        },
        newData: { deleted: true, mode: "hard_delete" },
        reason: effectiveDeleteReason,
      });
    } else {
      // User has append-only wallet_transactions history:
      // Zero balance atomically via admin_adjust_balance (preserves wallet_integrity = 0)
      // then tombstone & permanently lock Auth credentials so handle/email are freed.
      const totalBal = Math.max(0, Number(targetProfile.balance ?? 0));
      let bonusRemaining = Math.min(
        totalBal,
        Math.max(0, Number(targetProfile.bonus_balance ?? 0))
      );
      let cashRemaining = Math.max(0, totalBal - bonusRemaining);
      const debitReason = `Thu hồi số dư khi xóa tài khoản: ${effectiveDeleteReason}`.slice(
        0,
        400
      );

      while (bonusRemaining > 0) {
        const chunk = Math.min(bonusRemaining, 500_000_000);
        const { error: debitErr } = await supabase.rpc("admin_adjust_balance", {
          p_target_user_id: parsed.data.targetUserId,
          p_amount: -chunk,
          p_reason: debitReason,
          p_is_bonus: true,
        });
        if (debitErr) {
          return { ok: false, message: mapRpcErrorToVietnamese(debitErr) };
        }
        bonusRemaining -= chunk;
      }

      while (cashRemaining > 0) {
        const chunk = Math.min(cashRemaining, 500_000_000);
        const { error: debitErr } = await supabase.rpc("admin_adjust_balance", {
          p_target_user_id: parsed.data.targetUserId,
          p_amount: -chunk,
          p_reason: debitReason,
          p_is_bonus: false,
        });
        if (debitErr) {
          return { ok: false, message: mapRpcErrorToVietnamese(debitErr) };
        }
        cashRemaining -= chunk;
      }

      await Promise.all([
        adminClient
          .from("deposits")
          .update({ status: "cancelled", checkout_intent: null })
          .eq("user_id", parsed.data.targetUserId)
          .eq("status", "pending"),
        adminClient
          .from("support_tickets")
          .update({ status: "closed" })
          .eq("user_id", parsed.data.targetUserId)
          .neq("status", "closed"),
        adminClient
          .from("user_notifications")
          .delete()
          .eq("user_id", parsed.data.targetUserId),
      ]);

      const shortHex = parsed.data.targetUserId
        .replace(/-/g, "")
        .toLowerCase()
        .slice(0, 16);
      const tombstoneUsername = `deleted_${shortHex}`;
      const tombstoneEmail = `${tombstoneUsername}@deleted.hloimods.internal`;

      try {
        await adminClient.auth.admin.updateUserById(parsed.data.targetUserId, {
          email: tombstoneEmail,
          password: `Del!${randomUUID()}9aA`,
          ban_duration: "876000h",
          user_metadata: { is_deleted: true },
        });
      } catch {
        // Best-effort GoTrue auth scrubbing when running against local DB mocks
      }

      const { error: tombErr } = await adminClient
        .from("profiles")
        .update({
          username: tombstoneUsername,
          email: tombstoneEmail,
          full_name: "[Tài khoản đã xóa]",
          avatar_url: null,
          role: "member",
          staff_permissions: {
            is_deleted: true,
            deleted_at: new Date().toISOString(),
            deleted_by: ctx.userId,
            previous_username: targetProfile.username,
          },
          is_banned: true,
          banned_reason: `[ĐÃ XÓA TÀI KHOẢN] ${effectiveDeleteReason}`,
        })
        .eq("id", parsed.data.targetUserId);

      if (tombErr) {
        return {
          ok: false,
          message: "Không thể hoàn tất xóa tài khoản. Vui lòng thử lại.",
        };
      }

      await writeAdminAuditLog(adminClient, {
        actorId: ctx.userId,
        action: "admin_delete_user",
        targetType: "profile",
        targetId: parsed.data.targetUserId,
        oldData: {
          username: targetProfile.username,
          email: targetProfile.email,
          role: targetProfile.role,
          balance: targetProfile.balance,
          paused_seller_products: ownedSellerProducts.length,
        },
        newData: {
          deleted: true,
          mode: "ledger_tombstone",
          tombstone_username: tombstoneUsername,
        },
        reason: effectiveDeleteReason,
      });
    }

    try {
      if (ownedSellerProducts.length > 0) {
        invalidateProductCatalogCache(ownedSellerProducts.map((p) => p.slug));
      } else {
        expireCatalogTag(CATALOG_LIST_TAG);
      }
    } catch {
      // Safe fallback outside Next.js cache context
    }
    try {
      revalidatePath("/");
      revalidatePath("/store");
      for (const prod of ownedSellerProducts) {
        if (prod.slug) {
          revalidatePath(`/store/${prod.slug}`);
        }
      }
      revalidatePath("/admin");
      revalidatePath("/admin/users");
      revalidatePath("/admin/sellers");
      revalidatePath("/admin/products");
      revalidatePath("/admin/transactions");
      revalidatePath("/seller");
      revalidatePath("/seller/orders");
      revalidatePath("/seller/products");
      revalidatePath("/seller/coupons");
    } catch {
      // Safe fallback outside Next.js request context
    }

    return {
      ok: true,
      message: `Đã xóa tài khoản @${originalHandle} thành công.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa tài khoản." };
  }
}

export async function adminResetUserPasswordAction(
  input: ResetUserPasswordInput
): Promise<AdminUserActionResult> {
  try {
    const ctx = await requirePermission("manage_users");
    if (ctx.profile.role !== "admin") {
      return {
        ok: false,
        message: "Chỉ quản trị viên (Admin) mới có quyền đặt lại mật khẩu tài khoản.",
      };
    }
    const rl = await checkRateLimit("purchase", `admin-users:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Thao tác đặt lại mật khẩu quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }

    const parsed = resetUserPasswordSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Thông tin đặt lại mật khẩu không hợp lệ.",
      };
    }

    const adminClient = tryCreateAdminClient();
    const supabase = await tryCreateClient();
    if (!adminClient || !supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ Supabase Admin (SUPABASE_SERVICE_ROLE_KEY).",
      };
    }

    const { data: targetProfile } = await supabase
      .from("profiles")
      .select("id, username, email, staff_permissions")
      .eq("id", parsed.data.targetUserId)
      .maybeSingle();

    if (!targetProfile || isDeletedTombstoneProfile(targetProfile)) {
      return { ok: false, message: "Không tìm thấy người dùng cần đặt lại mật khẩu." };
    }

    const { error: updateErr } = await adminClient.auth.admin.updateUserById(
      parsed.data.targetUserId,
      { password: parsed.data.newPassword }
    );

    if (updateErr) {
      return {
        ok: false,
        message: "Không thể đặt lại mật khẩu lúc này. Vui lòng kiểm tra lại và thử sau.",
      };
    }

    let sessionsRevoked = false;
    try {
      const adminAuth = adminClient.auth.admin as {
        signOut?: (
          jwt: string,
          scope?: "global" | "local" | "others"
        ) => Promise<{ error?: unknown } | null>;
      };
      const env = getPublicSupabaseEnv();
      const targetEmail =
        typeof targetProfile.email === "string" &&
        targetProfile.email.trim().length > 0
          ? targetProfile.email.trim()
          : usernameToInternalEmail(targetProfile.username);
      if (env && typeof adminAuth.signOut === "function") {
        const ephemeralClient = createSupabaseClient(env.url, env.anonKey, {
          auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false,
          },
        });
        const { data: signInData, error: signInErr } =
          await ephemeralClient.auth.signInWithPassword({
            email: targetEmail,
            password: parsed.data.newPassword,
          });
        const accessToken = signInData?.session?.access_token?.trim() ?? "";
        if (!signInErr && accessToken) {
          const signOutRes = await adminAuth.signOut(accessToken, "global");
          sessionsRevoked = !signOutRes?.error;
        }
      }
    } catch {
      // Best-effort global session revocation after admin password reset
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_reset_user_password",
      targetType: "profile",
      targetId: parsed.data.targetUserId,
      oldData: { username: targetProfile.username },
      newData: {
        username: targetProfile.username,
        password_reset: true,
        sessions_revoked: sessionsRevoked,
      },
      reason: parsed.data.reason,
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin/transactions");

    return {
      ok: true,
      message: `Đã đặt lại mật khẩu mới cho @${formatAccountHandle(targetProfile)}.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi đặt lại mật khẩu." };
  }
}

export interface AdminCustomerOverview {
  profile: Profile;
  metrics: {
    totalOrdersCount: number;
    completedOrdersCount: number;
    totalSpentVnd: number;
    totalDepositedVnd: number;
    openTicketsCount: number;
  };
  recentOrders: Array<{
    id: string;
    order_code: string;
    productName: string;
    quantity: number;
    total_amount: number;
    status: OrderStatus;
    fulfillment_mode: OrderFulfillmentMode;
    created_at: string;
  }>;
  recentDeposits: Array<
    Pick<
      Deposit,
      | "id"
      | "user_id"
      | "amount"
      | "provider"
      | "app_trans_id"
      | "zp_trans_id"
      | "status"
      | "transfer_note"
      | "paid_at"
      | "created_at"
      | "updated_at"
    >
  >;
  recentTransactions: WalletTransaction[];
  recentTickets: Array<{
    id: string;
    ticket_code: string;
    subject: string;
    status: TicketStatus;
    priority: TicketPriority;
    created_at: string;
  }>;
}

export async function getAdminCustomerOverviewAction(
  targetUserId: string
): Promise<{ ok: boolean; message?: string; overview?: AdminCustomerOverview }> {
  try {
    const ctx = await requirePermission("manage_users");
    const rl = await checkRateLimit(
      "status",
      `admin-user-overview:${ctx.userId}`
    );
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Thao tác tải hồ sơ quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const validId = z
      .string()
      .uuid("Mã khách hàng không hợp lệ.")
      .safeParse(targetUserId);
    if (!validId.success) {
      return { ok: false, message: "Mã khách hàng không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const canOrders = evaluateStaffAccess(ctx.profile, "manage_orders").ok;
    const canDeposits = evaluateStaffAccess(ctx.profile, "manage_deposits").ok;

    const [profileRes, rpcStatsRes, ordersRes, depositsRes, txRes, ticketsRes] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("id", validId.data)
          .maybeSingle(),
        supabase.rpc("admin_get_users_summary_stats", {
          p_user_ids: [validId.data],
        }),
        canOrders
          ? supabase
              .from("orders")
              .select(
                "id, order_code, product_snapshot, quantity, total_amount, status, fulfillment_mode, created_at"
              )
              .eq("user_id", validId.data)
              .order("created_at", { ascending: false })
              .limit(10)
          : Promise.resolve({ data: [] }),
        canDeposits
          ? supabase
              .from("deposits")
              .select(
                "id, user_id, amount, provider, app_trans_id, zp_trans_id, status, transfer_note, paid_at, created_at, updated_at"
              )
              .eq("user_id", validId.data)
              .order("created_at", { ascending: false })
              .limit(10)
          : Promise.resolve({ data: [] }),
        supabase
          .from("wallet_transactions")
          .select("*")
          .eq("user_id", validId.data)
          .order("seq", { ascending: false })
          .limit(15),
        canOrders
          ? supabase
              .from("support_tickets")
              .select("id, ticket_code, subject, status, priority, created_at")
              .eq("user_id", validId.data)
              .order("created_at", { ascending: false })
              .limit(10)
          : Promise.resolve({ data: [] }),
      ]);

    if (profileRes.error || !profileRes.data) {
      return {
        ok: false,
        message: profileRes.error
          ? mapRpcErrorToVietnamese(profileRes.error)
          : "Không tìm thấy hồ sơ khách hàng.",
      };
    }

    const recentOrderRows = ordersRes.data ?? [];
    const recentDepositRows = depositsRes.data ?? [];
    const recentTicketRows = ticketsRes.data ?? [];
    const statsRow = Array.isArray(rpcStatsRes.data)
      ? rpcStatsRes.data[0]
      : undefined;

    const totalOrdersCount = statsRow
      ? Number(statsRow.total_orders_count ?? 0)
      : recentOrderRows.length;
    const completedOrdersCount = statsRow
      ? Number(statsRow.completed_orders_count ?? 0)
      : recentOrderRows.filter((o) => o.status === "completed").length;
    const totalSpentVnd = statsRow
      ? Number(statsRow.total_spent_vnd ?? 0)
      : recentOrderRows
          .filter((o) => o.status === "completed")
          .reduce(
            (sum, o) => sum + (Number.isFinite(o.total_amount) ? o.total_amount : 0),
            0
          );
    const totalDepositedVnd = statsRow
      ? Number(statsRow.total_deposited_vnd ?? 0)
      : recentDepositRows
          .filter((d) => d.status === "paid")
          .reduce((sum, d) => sum + (Number.isFinite(d.amount) ? d.amount : 0), 0);
    const openTicketsCount = statsRow
      ? Number(statsRow.open_tickets_count ?? 0)
      : recentTicketRows.filter(
          (t) => t.status !== "closed" && t.status !== "resolved"
        ).length;

    return {
      ok: true,
      overview: {
        profile: profileRes.data,
        metrics: {
          totalOrdersCount,
          completedOrdersCount,
          totalSpentVnd,
          totalDepositedVnd,
          openTicketsCount,
        },
        recentOrders: recentOrderRows.map((row) => ({
          id: row.id,
          order_code: row.order_code,
          productName:
            parseProductSnapshot(row.product_snapshot).name || "Sản phẩm",
          quantity: row.quantity,
          total_amount: row.total_amount,
          status: row.status,
          fulfillment_mode: row.fulfillment_mode,
          created_at: row.created_at,
        })),
        recentDeposits: recentDepositRows,
        recentTransactions: txRes.data ?? [],
        recentTickets: recentTicketRows,
      },
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi tải hồ sơ khách hàng.",
    };
  }
}
