import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const ENV_LOCAL_PATH = path.join(ROOT_DIR, ".env.local");

/**
 * Nạp biến môi trường từ .env.local nếu biến chưa được khai báo trong process.env.
 * Không sử dụng thư viện ngoài để script chạy độc lập ngay sau khi cài package của app.
 */
function loadDotEnvLocal() {
  if (!fs.existsSync(ENV_LOCAL_PATH)) {
    return;
  }

  const raw = fs.readFileSync(ENV_LOCAL_PATH, "utf8").replace(/^\uFEFF/, "");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const normalizedLine = trimmed.startsWith("export ")
      ? trimmed.slice("export ".length).trim()
      : trimmed;

    const eqIndex = normalizedLine.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = normalizedLine.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    // Ưu tiên biến môi trường hệ thống nếu đã được truyền sẵn
    if (process.env[key] && process.env[key].trim().length > 0) {
      continue;
    }

    let value = normalizedLine.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    } else {
      // Loại bỏ chú thích nội dòng nếu giá trị không bọc trong dấu ngoặc kép/đơn
      const inlineCommentIndex = value.search(/\s+#/);
      if (inlineCommentIndex !== -1) {
        value = value.slice(0, inlineCommentIndex).trim();
      }
    }

    process.env[key] = value;
  }
}

function printUsage() {
  console.error(
    [
      "Cách dùng:",
      "  node scripts/bootstrap-admin.mjs <email> [password]",
      "  hoặc: npm.cmd run bootstrap:admin -- <email> [password]",
      "",
      "Tham số:",
      "  <email>     Email tài khoản cần cấp quyền Quản trị viên (admin).",
      "  [password]  (Tùy chọn, >= 8 ký tự) Nếu tài khoản chưa tồn tại trong Supabase Auth,",
      "              script sẽ tự tạo tài khoản đã xác nhận email với mật khẩu này.",
    ].join("\n")
  );
}

/**
 * Thoát ký tự đặc biệt của SQL LIKE/ILIKE để so khớp chính xác email có dấu gạch dưới.
 */
function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, "\\$&");
}

function isAlreadyExistsError(error) {
  const message = `${error?.message ?? ""} ${error?.code ?? ""}`.toLowerCase();
  return (
    error?.status === 422 ||
    message.includes("already") ||
    message.includes("registered") ||
    message.includes("exists")
  );
}

async function ensureAuthUserIfPasswordProvided(supabase, normalizedEmail, password) {
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });

    if (error) {
      throw new Error(`Không thể kiểm tra danh sách Auth users: ${error.message}`);
    }

    const users = data?.users ?? [];
    const existing = users.find(
      (user) => (user.email ?? "").trim().toLowerCase() === normalizedEmail
    );
    if (existing) {
      return { created: false, userId: existing.id };
    }

    if (users.length < perPage) {
      break;
    }
    page += 1;
  }

  const { data: createdData, error: createError } =
    await supabase.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
    });

  if (createError) {
    if (isAlreadyExistsError(createError)) {
      return { created: false, userId: null };
    }
    throw new Error(`Không thể tạo Auth user mới: ${createError.message}`);
  }

  return { created: true, userId: createdData?.user?.id ?? null };
}

async function main() {
  loadDotEnvLocal();

  const rawArgs = process.argv.slice(2);
  const args = rawArgs[0] === "--" ? rawArgs.slice(1) : rawArgs;

  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    printUsage();
    process.exit(1);
  }

  const rawEmail = args[0]?.trim() ?? "";
  const password = args[1];

  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    console.error("[bootstrap:admin] Email không hợp lệ hoặc bị thiếu.\n");
    printUsage();
    process.exit(1);
  }

  if (password !== undefined && password.length < 8) {
    console.error(
      "[bootstrap:admin] Mật khẩu [password] phải có ít nhất 8 ký tự."
    );
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";

  const missingVars = [];
  if (!supabaseUrl) missingVars.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!serviceRoleKey) missingVars.push("SUPABASE_SERVICE_ROLE_KEY");

  if (missingVars.length > 0) {
    console.error(
      `[bootstrap:admin] Thiếu biến môi trường bắt buộc: ${missingVars.join(", ")}.`
    );
    console.error(
      "Vui lòng thiết lập trong môi trường shell hoặc file .env.local trước khi chạy lệnh này."
    );
    process.exit(1);
  }

  const normalizedEmail = rawEmail.toLowerCase();
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  if (password !== undefined) {
    const authResult = await ensureAuthUserIfPasswordProvided(
      supabase,
      normalizedEmail,
      password
    );
    if (authResult.created) {
      console.log(
        `[bootstrap:admin] Đã tạo tài khoản Auth mới cho ${normalizedEmail} (đã xác nhận email).`
      );
    }
  }

  // Truy vấn hồ sơ không phân biệt hoa thường trên bảng public.profiles
  const { data: candidates, error: profileError } = await supabase
    .from("profiles")
    .select("id, email, role, is_banned")
    .ilike("email", escapeLikePattern(normalizedEmail))
    .limit(10);

  if (profileError) {
    console.error(
      `[bootstrap:admin] Lỗi truy vấn public.profiles: ${profileError.message}`
    );
    process.exit(1);
  }

  const profile = (candidates ?? []).find(
    (row) => row.email.trim().toLowerCase() === normalizedEmail
  );

  if (!profile) {
    console.error(
      `[bootstrap:admin] Không tìm thấy hồ sơ cho email "${rawEmail}" trong bảng public.profiles.`
    );
    console.error(
      'Người dùng cần đăng ký tài khoản tại /register trước, hoặc chạy lại lệnh kèm [password] (>= 8 ký tự) để tự tạo trước: node scripts/bootstrap-admin.mjs <email> "<mat_khau_tu_8_ky_tu>"'
    );
    process.exit(1);
  }

  const { data: updatedProfile, error: updateError } = await supabase
    .from("profiles")
    .update({
      role: "admin",
      is_banned: false,
    })
    .eq("id", profile.id)
    .select("id, email, role, is_banned")
    .single();

  if (updateError || !updatedProfile) {
    console.error(
      `[bootstrap:admin] Không thể cập nhật quyền admin: ${updateError?.message ?? "Lỗi không xác định"}`
    );
    process.exit(1);
  }

  const { error: auditError } = await supabase.from("admin_audit_logs").insert({
    actor_id: profile.id,
    action: "cli_bootstrap_admin",
    target_type: "profile",
    target_id: profile.id,
    old_data: {
      role: profile.role,
      is_banned: profile.is_banned,
    },
    new_data: {
      role: updatedProfile.role,
      is_banned: updatedProfile.is_banned,
    },
    reason: "Cấp quyền Admin qua CLI scripts/bootstrap-admin.mjs",
  });

  if (auditError) {
    console.error(
      `[bootstrap:admin] Đã nâng quyền admin nhưng ghi admin_audit_logs thất bại: ${auditError.message}`
    );
    process.exit(1);
  }

  console.log(
    `[bootstrap:admin] Thành công! Tài khoản ${updatedProfile.email} (ID: ${updatedProfile.id}) đã được cấp quyền admin (is_banned = false) và đã ghi nhật ký kiểm toán.`
  );
}

main().catch((err) => {
  console.error(
    `[bootstrap:admin] Thất bại: ${err instanceof Error ? err.message : String(err)}`
  );
  process.exit(1);
});
