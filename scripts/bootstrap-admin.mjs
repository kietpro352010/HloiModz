import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const ENV_LOCAL_PATH = path.join(ROOT_DIR, ".env.local");
const INTERNAL_AUTH_EMAIL_DOMAIN = "users.hloimods.local";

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
      "  npm.cmd run bootstrap:admin",
      "    (Khởi tạo tài khoản 'admin' từ INITIAL_ADMIN_PASSWORD hoặc sinh mật khẩu một lần ngẫu nhiên)",
      "  npm.cmd run bootstrap:admin -- <username_hoac_email> [password]",
      "",
      "Tham số:",
      "  <username>  Tên đăng nhập (a-z, 0-9, _) hoặc email cần cấp quyền Admin.",
      "  [password]  (Tùy chọn, >= 8 ký tự) Mật khẩu tạo mới nếu chưa có tài khoản.",
    ].join("\n")
  );
}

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

async function ensureAuthUserIfPasswordProvided(
  supabase,
  normalizedEmail,
  username,
  password
) {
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
      user_metadata: {
        username,
        full_name: username === "admin" ? "Administrator" : username,
      },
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

  if (args.includes("--help") || args.includes("-h")) {
    printUsage();
    process.exit(0);
  }

  const rawIdentifier = (args[0]?.trim() ?? "admin").toLowerCase();
  const isEmailInput = rawIdentifier.includes("@");
  const username = isEmailInput
    ? rawIdentifier.split("@")[0].replace(/[^a-z0-9_]/g, "") || "admin"
    : rawIdentifier;
  const normalizedEmail = isEmailInput
    ? rawIdentifier
    : `${username}@${INTERNAL_AUTH_EMAIL_DOMAIN}`;

  const envBootstrapPassword = process.env.INITIAL_ADMIN_PASSWORD?.trim() ?? "";
  let generatedOneTimePassword = false;
  let password;
  if (args[1] !== undefined) {
    password = args[1];
  } else if (args.length === 0) {
    if (envBootstrapPassword.length >= 8) {
      password = envBootstrapPassword;
    } else {
      password = `${crypto.randomBytes(12).toString("base64url")}!A9`;
      generatedOneTimePassword = true;
    }
  }

  if (!isEmailInput && !/^[a-z0-9_]{3,32}$/.test(username)) {
    console.error(
      "[bootstrap:admin] Tên đăng nhập chỉ gồm 3-32 ký tự chữ thường, số hoặc '_'.\n"
    );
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
    process.exit(1);
  }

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
      username,
      password
    );
    if (authResult.created) {
      console.log(
        `[bootstrap:admin] Đã tạo tài khoản Auth mới cho @${username}.`
      );
      if (generatedOneTimePassword) {
        console.log(
          `[bootstrap:admin] Mật khẩu khởi tạo một lần cho @${username}: ${password} (Hãy đổi ngay tại /account)`
        );
      }
    }
  }

  const { data: candidates, error: profileError } = await supabase
    .from("profiles")
    .select("id, username, email, role, is_banned")
    .or(
      `username.eq.${escapeLikePattern(username)},email.ilike.${escapeLikePattern(normalizedEmail)}`
    )
    .limit(10);

  if (profileError) {
    console.error(
      `[bootstrap:admin] Lỗi truy vấn public.profiles: ${profileError.message}`
    );
    process.exit(1);
  }

  const profile = (candidates ?? []).find(
    (row) =>
      row.username?.trim().toLowerCase() === username ||
      row.email.trim().toLowerCase() === normalizedEmail
  );

  if (!profile) {
    console.error(
      `[bootstrap:admin] Không tìm thấy hồ sơ cho "@${username}" trong bảng public.profiles.`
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
    .select("id, username, email, role, is_banned")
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
    `[bootstrap:admin] Thành công! Tài khoản @${updatedProfile.username} (ID: ${updatedProfile.id}) đã có quyền admin.`
  );
}

main().catch((err) => {
  console.error(
    `[bootstrap:admin] Thất bại: ${err instanceof Error ? err.message : String(err)}`
  );
  process.exit(1);
});
