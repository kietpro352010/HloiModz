# HLoi Mods — Tiến độ Dự án (PROGRESS.md)

## Giai đoạn hiện tại
- **Hoàn thành bản nâng cấp thương mại v4.2 (Đăng nhập & đăng ký chỉ bằng Tên đăng nhập duy nhất — không cần Gmail, tài khoản Admin mặc định `admin` / `@Admin123`, đổi mật khẩu thành viên & Admin cấp lại mật khẩu cho user), đã kiểm thử 100% và sẵn sàng push lên GitHub / deploy Render.**

## Tóm tắt đã hoàn thành theo 6 giai đoạn gốc + Nâng cấp v3, v4 & v4.1
1. **GĐ 1 → GĐ 6 (Nền tảng Production v2 — commit `ec229da`):**
   - 4 migrations (`0001`..`0004`): 12 bảng, views (`products_public`, `wallet_integrity`), RBAC 3 lớp (`src/proxy.ts` + Server Guards + RLS + `SECURITY DEFINER` RPCs), ZaloPay v2 Adapter (`HMAC-SHA256`, `timingSafeEqual`, `/v2/query`, Cron 5 phút), Atomic Purchase (`1..10`, `SKIP LOCKED`, 20x concurrency race test), 7 trang Admin CMS + Recharts cô lập chunk `/admin`, và Render Blueprint (`render.yaml`).
2. **Nâng cấp v3 (commit `43356dd`) — Backend, Theme & Storefront Thương mại:**
   - Migration [`202611290005_v3_optimizations.sql`](./supabase/migrations/202611290005_v3_optimizations.sql) (partial indexes, `products_public` lateral ratings, `consume_rate_limit`, `get_admin_dashboard_metrics`, `cancel_my_pending_deposit`, `bootstrap_initial_admin` + `INITIAL_ADMIN_EMAIL`, xử lý `AMOUNT_MISMATCH`, `store-catalog.ts` `"use cache"`).
   - Storefront v3: Asymmetric Split Hero + `HeroLivePreview`, `AnnouncementBar`, `CommandPalette` (`Ctrl+K`/`Cmd+K`), bộ lọc giá + active filter chips, `ProductGallery` + JSON-LD, xuất `.txt`, `AdminQuickBar`, `MusicWidget`, SEO `/robots.txt` & `/sitemap.xml`.
   - Đóng gói Supabase 1-chạm (`supabase/full-setup.sql`), `scripts/bootstrap-admin.mjs`, `Dockerfile`, `DEPLOY_RENDER_SUPABASE.md`.
3. **Nâng cấp v4 (commit `9de4cf6`) — Multi-Mode Key/Vượt Link, Duyệt Tay & Kênh Cộng Đồng Nổi:**
   - Migration [`202611290006_v4_manual_and_free_modes.sql`](./supabase/migrations/202611290006_v4_manual_and_free_modes.sql): 4 chế độ sản phẩm (`paid_manual`, `paid_auto`, `free_link`, `free_direct`), đơn `pending_approval` + duyệt tay, nạp tiền chuyển khoản ngân hàng duyệt tay (`qr_image_url`, mã `HLOI XXXXXX`), RPC `get_free_destination_code`.
   - Storefront & Thành viên: `/free/[slug]` công khai không cần đăng nhập/không lưu lịch sử, lọc `?mode=all|paid|free`, `GlobalBroadcastModal` thông báo tổng, đổi mật khẩu tại `/account`, và `FloatingSocialDock` (Discord, Zalo, TikTok nổi góc phải bên dưới).
4. **Nâng cấp v4.1 — Render `index.js`, Vá bảo mật `free_public_code` & Full Admin Quick Actions:**
   - **Render Entrypoint (`index.js`):** Thêm [`index.js`](./index.js) ở gốc repo (`"main": "index.js"` trong `package.json`), mặc định cổng `10000` / `0.0.0.0`, tự chạy `next build` nếu thiếu `.next/BUILD_ID`, chuyển tiếp tín hiệu `SIGTERM`/`SIGINT`, kèm test [`render-entrypoint.test.ts`](./src/lib/__tests__/render-entrypoint.test.ts).
   - **Migration [`202611290007_v4_1_security_and_admin_ux.sql`](./supabase/migrations/202611290007_v4_1_security_and_admin_ux.sql):** Thu hồi quyền `SELECT` toàn bảng `public.products` từ `anon`/`authenticated`, cấp quyền theo 22 cột (ẩn hoàn toàn `free_public_code` khỏi PostgREST), bổ sung `get_public_direct_code(uuid)` cho `products_public` và `admin_get_product_free_code(uuid)` cho Admin; đồng bộ `supabase/tests/01_rls_and_rpcs.sql` (`plan(32)`), `PRODUCTS_ADMIN_SELECT` và `toggleProductQuickFlagAction` trong `src/app/admin/products/actions.ts`.
   - **Đầy đủ nút thao tác Admin CMS:** 8 thẻ lối tắt `/admin`, 7 nút trên `AdminQuickBar`, Sticky Quick-Jump & Lưu ngay + Xem trước ảnh Showcase + nút `Mở thử` Discord/Zalo/TikTok ở `/admin/appearance`, lọc 4 chế độ + bật/tắt 1-click `Ẩn/Hiện` + copy `Link /free` + preview Gallery ở `/admin/products`, tìm đơn theo email/mã/ghi chú + tabs trạng thái + copy mã đơn ở `/admin/orders`, và lối tắt `Đơn hàng`/`Giao dịch` + preset cộng/trừ ví ở `/admin/users`.
5. **Nâng cấp v4.2 — Đăng nhập bằng Username duy nhất (không cần Gmail) & Admin mặc định `admin` / `@Admin123`:**
   - **Migration [`202611290008_v4_2_username_auth_and_default_admin.sql`](./supabase/migrations/202611290008_v4_2_username_auth_and_default_admin.sql):** Thêm cột `public.profiles.username` (`NOT NULL`, `chk_profiles_username_format` `^[a-z0-9_]{3,32}$`, unique index không phân biệt hoa/thường `idx_profiles_username_lower_unique`), cập nhật trigger `handle_new_user()` và `protect_profile_sensitive_columns()`, bổ sung RPC `bootstrap_default_admin_account(uuid)` chỉ cho `service_role`.
   - **Username Auth & Admin mặc định ([`username.ts`](./src/lib/auth/username.ts), [`actions.ts`](./src/app/(auth)/actions.ts), [`LoginForm.tsx`](./src/app/(auth)/_components/LoginForm.tsx), [`RegisterForm.tsx`](./src/app/(auth)/_components/RegisterForm.tsx), [`ForgotPasswordForm.tsx`](./src/app/(auth)/_components/ForgotPasswordForm.tsx)):** Đăng ký và đăng nhập bằng `username` duy nhất ánh xạ nội bộ `<username>@users.hloimods.local` (`email_confirm: true` qua `service_role`, không cần Gmail hay SMTP). Lần đăng nhập đầu tiên với `admin` / `@Admin123` trên DB mới tự tạo & thăng quyền Admin; các lần sau giữ nguyên mật khẩu mới sau khi đổi tại `/account#change-password`.
   - **Quản trị đổi / cấp lại mật khẩu ([`UsersAdminClient.tsx`](./src/components/admin/UsersAdminClient.tsx), [`admin/users/actions.ts`](./src/app/admin/users/actions.ts), [`bootstrap-admin.mjs`](./scripts/bootstrap-admin.mjs)):** Hiển thị `@username` thống nhất, thêm lối tắt `Đổi MK` trong `/admin` và modal Admin cấp lại mật khẩu user (`adminResetUserPasswordAction` + audit log), cập nhật `bootstrap-admin.mjs` mặc định `admin` / `@Admin123`.

## Lệnh Verify đã chạy & Kết quả thực tế (Nghiệm thu v4.2)
| Lệnh (`$env:CI="true"`) | Kết quả | Chi tiết thực tế |
|---|---|---|
| `npm.cmd run db:bundle` | PASS (exit code 0) | Gộp 8 migrations (`0001` → `0008`) -> `supabase\full-setup.sql` |
| `npm.cmd run typecheck` | PASS (exit code 0) | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`), 0 lỗi |
| `npm.cmd run lint` | PASS (exit code 0) | `eslint`, 0 lỗi / 0 cảnh báo |
| `npm.cmd run test` | PASS (exit code 0) | **10 test files, 104/104 tests passed** (`render-entrypoint.test.ts`, Username Auth & `bootstrap_default_admin_account`, bảo mật `free_public_code`, PGlite WASM & concurrency race) |
| `npm.cmd run build` | PASS (exit code 0) | `next build` (Next.js 16.4.6 Turbopack, Cache Components), **35/35 routes** |
| `npm.cmd run check:secrets` | PASS (exit code 0) | `[check-secrets] Clean (49 files scanned in .next/static).` |
| Quét `TODO` / `FIXME`, bundle & secret client | PASS | `TODO_FIXME_COUNT=0`, `RECHARTS_IN_STORE=0`, `ADMIN_PW_IN_STATIC=0` |
| `npx.cmd playwright test` | PASS (exit code 0) | **18/18 E2E tests passed** (`stage2-auth`, `stage3-storefront`, `stage5-6-final`, `v3-upgrades`, `v4-store-workflows`) tại `375x812` & `1440x900` |

## Chưa verify (`NOT RUN`)
- `npx.cmd supabase db reset` & `npx.cmd supabase test db`: **NOT RUN** — không có Docker Desktop trên máy dev (đã kiểm chứng SQL/RLS/RPC bằng `@electric-sql/pglite` real Postgres WASM trong Vitest, và cập nhật 34 assertions trong `supabase/tests/01_rls_and_rpcs.sql`).
- Luồng live E2E đầy đủ với Supabase Auth thật, Storage upload bucket thật, `bootstrap-admin.mjs` trên project thật và quét QR ZaloPay thật: **NOT RUN** — chưa có credentials thật trong `.env.local`.
- Lighthouse mobile score (`/`, `/store`): **NOT RUN** — chưa deploy lên URL Render thực tế.
