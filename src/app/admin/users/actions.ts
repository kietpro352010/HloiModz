"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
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

    revalidatePath("/admin/users");
    revalidatePath("/admin/transactions");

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

    const { error } = await supabase.rpc("admin_adjust_balance", {
      p_target_user_id: parsed.data.targetUserId,
      p_amount: parsed.data.amount,
      p_reason: parsed.data.reason,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    revalidatePath("/admin/users");
    revalidatePath("/admin");
    revalidatePath("/admin/transactions");
    revalidatePath("/account");

    return {
      ok: true,
      message: `Đã điều chỉnh số dư ${parsed.data.amount > 0 ? "+" : ""}${parsed.data.amount.toLocaleString("vi-VN")} ₫.`,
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

    revalidatePath("/admin/users");
    revalidatePath("/admin/transactions");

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

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_reset_user_password",
      targetType: "profile",
      targetId: parsed.data.targetUserId,
      oldData: { username: targetProfile.username },
      newData: { username: targetProfile.username, password_reset: true },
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
  recentDeposits: Deposit[];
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

    const [profileRes, ordersRes, depositsRes, txRes, ticketsRes] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("id", validId.data)
          .maybeSingle(),
        supabase
          .from("orders")
          .select(
            "id, order_code, product_snapshot, quantity, total_amount, status, fulfillment_mode, created_at",
            { count: "exact" }
          )
          .eq("user_id", validId.data)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("deposits")
          .select("*")
          .eq("user_id", validId.data)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("wallet_transactions")
          .select("*")
          .eq("user_id", validId.data)
          .order("created_at", { ascending: false })
          .limit(15),
        supabase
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

    const allOrders = ordersRes.data ?? [];
    const completedOrders = allOrders.filter((o) => o.status === "completed");
    const totalSpentVnd = completedOrders.reduce(
      (sum, o) => sum + (Number.isFinite(o.total_amount) ? o.total_amount : 0),
      0
    );
    const allDeposits = depositsRes.data ?? [];
    const totalDepositedVnd = allDeposits
      .filter((d) => d.status === "paid")
      .reduce((sum, d) => sum + (Number.isFinite(d.amount) ? d.amount : 0), 0);
    const allTickets = ticketsRes.data ?? [];
    const openTicketsCount = allTickets.filter(
      (t) => t.status !== "closed" && t.status !== "resolved"
    ).length;

    return {
      ok: true,
      overview: {
        profile: profileRes.data,
        metrics: {
          totalOrdersCount: ordersRes.count ?? allOrders.length,
          completedOrdersCount: completedOrders.length,
          totalSpentVnd,
          totalDepositedVnd,
          openTicketsCount,
        },
        recentOrders: allOrders.slice(0, 10).map((row) => ({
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
        recentDeposits: allDeposits.slice(0, 10),
        recentTransactions: txRes.data ?? [],
        recentTickets: allTickets,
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
