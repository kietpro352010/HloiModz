# HLoi Mods — Tiến độ Dự án (PROGRESS.md)

## Giai đoạn hiện tại
- **Hoàn thành bản nâng cấp toàn diện v4 (4 chế độ sản phẩm miễn phí/vượt link & trả phí duyệt tay/tự động, nạp chuyển khoản duyệt tay + ZaloPay QR, Thông báo tổng toàn shop, Đổi mật khẩu thành viên, Thanh nút nổi Discord/Zalo/TikTok `FloatingSocialDock`, `README.md` thương mại A–Z), sẵn sàng đẩy lên GitHub và deploy Render.**

## Tóm tắt đã hoàn thành theo 6 giai đoạn gốc + Nâng cấp v3 & v4
1. **GĐ 1 → GĐ 6 (Nền tảng Production v2 — commit `ec229da`):**
   - 4 migrations (`0001`..`0004`): 12 bảng, views (`products_public`, `wallet_integrity`), RBAC 3 lớp (`src/proxy.ts` + Server Guards + RLS + `SECURITY DEFINER` RPCs), ZaloPay v2 Adapter (`HMAC-SHA256`, `timingSafeEqual`, `/v2/query`, Cron 5 phút), Atomic Purchase (`1..10`, `SKIP LOCKED`, 20x concurrency race test), 7 trang Admin CMS + Recharts cô lập chunk `/admin`, và Render Blueprint (`render.yaml`).
2. **Nâng cấp v3 (commit `43356dd`) — Backend, Theme & Storefront Thương mại:**
   - Migration [`202611290005_v3_optimizations.sql`](./supabase/migrations/202611290005_v3_optimizations.sql) (partial indexes, `products_public` lateral ratings, `consume_rate_limit`, `get_admin_dashboard_metrics`, `cancel_my_pending_deposit`, `bootstrap_initial_admin` + `INITIAL_ADMIN_EMAIL`, xử lý `AMOUNT_MISMATCH`, `store-catalog.ts` `"use cache"`).
   - Storefront v3: Asymmetric Split Hero + `HeroLivePreview`, `AnnouncementBar`, `CommandPalette` (`Ctrl+K`/`Cmd+K`), bộ lọc giá + active filter chips, `ProductGallery` + JSON-LD, xuất `.txt`, `AdminQuickBar`, `MusicWidget`, SEO `/robots.txt` & `/sitemap.xml`.
   - Đóng gói Supabase 1-chạm (`supabase/full-setup.sql`), `scripts/bootstrap-admin.mjs`, `Dockerfile`, `DEPLOY_RENDER_SUPABASE.md`.
3. **Nâng cấp v4 — Multi-Mode Key/Vượt Link, Duyệt Tay & Kênh Cộng Đồng Nổi:**
   - **Migration [`202611290006_v4_manual_and_free_modes.sql`](./supabase/migrations/202611290006_v4_manual_and_free_modes.sql):**
     - `products`: thêm `product_mode` (`paid_manual` | `paid_auto` | `free_link` | `free_direct`), `bypass_url`, `free_instruction`, `free_public_code` (ẩn `free_public_code` của `free_link` khỏi `products_public`, chỉ cấp qua RPC `get_free_destination_code`).
     - `orders` & `deposits`: bổ sung `pending_approval`, `fulfillment_mode`, `customer_note`, `admin_delivery_note`, `transfer_note`, `user_note` cùng các RPC `purchase_product` (tương thích 3 & 4 tham số), `admin_approve_manual_order`, `admin_refund_order`, `create_manual_deposit_request`, `admin_approve_manual_deposit`, `admin_reject_manual_deposit` và cập nhật `get_admin_dashboard_metrics`.
   - **Storefront & Thành viên v4:** Trang đích công khai không cần đăng nhập `/free/[slug]` (chặn index `robots.ts`), lọc `?mode=all|paid|free` trên `/store`, `GlobalBroadcastModal` thông báo tổng, `/deposit` hỗ trợ cả Chuyển khoản Ngân hàng duyệt tay (`qr_image_url`, mã `HLOI XXXXXX`) lẫn ZaloPay QR, và đổi mật khẩu trực tiếp trên `/account`.
   - **Kênh Cộng Đồng & Nút Nổi (`FloatingSocialDock`):** Thêm `tiktok_url` vào `SiteSettingsSchema` / Admin Appearance / Footer / `/support` và dựng component `FloatingSocialDock` cố định ở góc phải dưới màn hình cho nút rút gọn tham gia **Discord, Zalo, TikTok** (điều chỉnh `MusicWidget` tránh chồng lấn).
   - **Tài liệu thương mại A–Z:** Viết lại [`README.md`](./README.md) đầy đủ từ thiết lập cục bộ, Supabase 1-chạm, Bootstrap Admin, Render Deploy đến vận hành CMS & lưu ý pháp lý Việt Nam.

## Lệnh Verify đã chạy & Kết quả thực tế (Nghiệm thu v4)
| Lệnh (`$env:CI="true"`) | Kết quả | Chi tiết thực tế |
|---|---|---|
| `npm.cmd run db:bundle` | PASS (exit code 0) | Gộp 6 migrations (`0001` → `0006`) -> `supabase\full-setup.sql` |
| `npm.cmd run typecheck` | PASS (exit code 0) | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`), 0 lỗi |
| `npm.cmd run lint` | PASS (exit code 0) | `eslint`, 0 lỗi / 0 cảnh báo |
| `npm.cmd run test` | PASS (exit code 0) | **9 test files, 100/100 tests passed** (bao gồm `v4-manual-free-workflows.test.ts` 8 tests + PGlite DB tests + toàn bộ tests v2/v3) |
| `npm.cmd run build` | PASS (exit code 0) | `next build` (Next.js 16.4.6 Turbopack, Cache Components), **35/35 routes** (bao gồm `/free/[slug]`, `/robots.txt`, `/sitemap.xml`) |
| `npm.cmd run check:secrets` | PASS (exit code 0) | `[check-secrets] Clean (50 files scanned in .next/static).` |
| Quét `TODO` / `FIXME` (`src`, `supabase`) | PASS | `TODO_FIXME_COUNT=0` |
| Kiểm tra cô lập bundle `.next/static` | PASS | `RECHARTS_IN_STORE=0` |
| `npx.cmd playwright test` | PASS (exit code 0) | **18/18 E2E tests passed** (`stage2-auth`, `stage3-storefront`, `stage5-6-final`, `v3-upgrades`, `v4-store-workflows`) tại `375x812` & `1440x900` |

## Chưa verify (`NOT RUN`)
- `npx.cmd supabase db reset` & `npx.cmd supabase test db`: **NOT RUN** — không có Docker Desktop trên máy dev (đã kiểm chứng SQL/RLS/RPC bằng `@electric-sql/pglite` real Postgres WASM trong Vitest, và cập nhật 30 assertions trong `supabase/tests/01_rls_and_rpcs.sql`).
- Luồng live E2E đầy đủ với Supabase Auth thật, Storage upload bucket thật, `bootstrap-admin.mjs` trên project thật và quét QR ZaloPay thật: **NOT RUN** — chưa có credentials thật trong `.env.local`.
- Lighthouse mobile score (`/`, `/store`): **NOT RUN** — chưa deploy lên URL Render thực tế.
