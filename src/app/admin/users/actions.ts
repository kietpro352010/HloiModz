"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import {
  formatAccountHandle,
  usernameToInternalEmail,
} from "@/lib/auth/username";
import { CATALOG_LIST_TAG, expireCatalogTag } from "@/lib/catalog/store-catalog";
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
  resetUserPasswordSchema,
  setUserBanSchema,
  updateUserRoleSchema,
  type AdjustBalanceInput,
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

    const { error } = await supabase.rpc("admin_set_user_ban", {
      p_target_user_id: parsed.data.targetUserId,
      p_is_banned: parsed.data.isBanned,
      p_reason: parsed.data.reason,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const adminClient = tryCreateAdminClient();
    if (adminClient) {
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

    try {
      revalidatePath("/admin");
      revalidatePath("/admin/users");
      revalidatePath("/admin/transactions");
    } catch {
      // Safe fallback outside Next.js request context
    }

    return {
      ok: true,
      message: "Đã cập nhật vai trò và quyền hạn thành công.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi cập nhật phân quyền." };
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
      .select("id, username, email")
      .eq("id", parsed.data.targetUserId)
      .maybeSingle();

    if (!targetProfile) {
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
    await requirePermission("manage_users");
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

    const adminClient = tryCreateAdminClient();
    const historyDb = adminClient ?? supabase;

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
        historyDb
          .from("orders")
          .select(
            "id, order_code, product_snapshot, quantity, total_amount, status, fulfillment_mode, created_at"
          )
          .eq("user_id", validId.data)
          .order("created_at", { ascending: false })
          .limit(10),
        historyDb
          .from("deposits")
          .select(
            "id, user_id, amount, provider, app_trans_id, zp_trans_id, status, transfer_note, paid_at, created_at, updated_at"
          )
          .eq("user_id", validId.data)
          .order("created_at", { ascending: false })
          .limit(10),
        historyDb
          .from("wallet_transactions")
          .select("*")
          .eq("user_id", validId.data)
          .order("seq", { ascending: false })
          .limit(15),
        historyDb
          .from("support_tickets")
          .select("id, ticket_code, subject, status, priority, created_at")
          .eq("user_id", validId.data)
          .order("created_at", { ascending: false })
          .limit(10),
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
