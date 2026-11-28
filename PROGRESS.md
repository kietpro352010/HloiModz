# HLoi Mods — Tiến độ Dự án (PROGRESS.md)

## Giai đoạn hiện tại
- **Hoàn thành toàn bộ 6 giai đoạn (GĐ 1 → GĐ 6) & Nghiệm thu cuối (Mục 14), sẵn sàng đẩy lên GitHub và deploy lên Render (`render.yaml`).**

## Tóm tắt đã hoàn thành theo 6 giai đoạn (Mục 13)
1. **GĐ 1 — Nền tảng & DB Core (`supabase/` + `src/lib/supabase/`):**
   - Khởi tạo Next.js `16.4.6` (`strict: true`, `noUncheckedIndexedAccess: true`), Tailwind v4 (`@theme`), pin exact versions trong `package.json`, `scripts/check-secrets.mjs`.
   - 4 file migrations (`0001_schema.sql`, `0002_helpers_and_rpcs.sql`, `0003_rls_and_storage.sql`, `0004_stage5_stage6_rpcs.sql`): 12 bảng, 2 views (`products_public`, `wallet_integrity`), 3 RBAC helpers (`is_admin`, `is_staff_or_admin`, `has_permission`), 8 atomic `SECURITY DEFINER` RPCs (`purchase_product` `1..10` + `SKIP LOCKED`, `credit_wallet_from_zalopay`, `admin_adjust_balance`, `admin_refund_order` kèm `p_revoke_keys`, `get_my_order_keys`, `admin_import_keys`, `admin_set_user_ban`, `admin_update_user_role`), 100% RLS + Storage (`public-media`, `music`) + `seed.sql` + pgTAP spec (`01_rls_and_rpcs.sql`) + PGlite test suite.
2. **GĐ 2 — Auth, Proxy & RBAC 3 lớp (`src/proxy.ts`, `src/lib/auth/`, `src/app/(auth)/`):**
   - `proxy.ts` (`getClaims()`), chặn guest trên `/account`, `/deposit`, `/transactions`, `/orders`, `/admin`; bypass `/api/payments/zalopay/callback`, `/api/cron/reconcile-deposits`, `/api/health`.
   - Server guards `requireUser()`, `requireStaff()`, `requirePermission()`, Cloudflare Turnstile, dual Upstash Redis + Postgres `rate_limits`, chế độ bảo trì, `not-found.tsx`, `error.tsx`, `global-error.tsx`, `loading.tsx`.
3. **GĐ 3 — Theme Engine, Music Widget & Storefront (`src/app/(store)/`, `src/components/store/`):**
   - `getSiteSettings()` (`'use cache'` + `cacheTag('site-settings')`), hex CSS variable validation chống CSS injection, `Be Vietnam Pro` + `JetBrains Mono`.
   - `HeroShowcase` (fallback SVG/CSS tự vẽ cho Gojo/Sukuna/Leon, không chứa tài sản có bản quyền), `NeonParticles` (≤ 30 hạt trên mobile, tạm dừng khi ẩn tab), `MusicWidget` (`preload="none"`, không autoplay, ẩn khi tắt hoặc không có track active).
   - Storefront `/`, `/store` (URL-synced filters, 20/page `.range()`), `/store/[slug]`, `/support`, `/terms`, `/privacy`, `/refund-policy`.
4. **GĐ 4 — ZaloPay v2 Adapter, Ví & Thành viên (`src/lib/payments/`, `src/app/api/`, `src/app/(member)/`):**
   - `PaymentProvider` Adapter & `ZaloPayAdapter` (`import "server-only"`, `app_trans_id` theo `Asia/Ho_Chi_Minh`, HMAC-SHA256 create/query, `timingSafeEqual` callback, throttle 10s, tự `expired` sau `expires_at + 5 phút`).
   - 3 API routes ZaloPay + Cron `/api/cron/reconcile-deposits` + Render `/api/health` + `/deposit`, `/account`, `/transactions`.
5. **GĐ 5 — Luồng mua hàng nguyên tử, Hóa đơn & Concurrency Race Test:**
   - `src/lib/validation/order.ts`, `src/app/(store)/store/[slug]/purchase-actions.ts` (session user RPC + rate limit `10/min/user`, không dùng service role), `src/components/store/PurchaseModal.tsx` (giữ `idempotencyKey` khi retry, disable khi submit, map lỗi tiếng Việt).
   - `/orders` (phân trang 20/trang, tìm theo `order_code`, lọc trạng thái đồng bộ URL), `/orders/[code]` + `OrderInvoiceClient.tsx` (`get_my_order_keys` khi `completed`, copy 1/tất cả key, in hóa đơn `@media print`).
   - `src/lib/__tests__/stage5-purchase-race.test.ts`: 20-request balance race & 20-request stock race, idempotency replay, bounds `1..10`, ẩn key sau refund.
6. **GĐ 6 — 7 trang Admin CMS, Render Blueprint & Tài liệu vận hành:**
   - `/admin` (kiểm tra `wallet_integrity` + KPI + dynamic Recharts `ssr: false` tách biệt hoàn toàn khỏi storefront chunks).
   - `/admin/products` (tabs Sản phẩm / Danh mục / Kho Key `admin_import_keys` / Đánh giá + upload `public-media`), `/admin/users` (ban/unban, chỉnh số dư Admin-only, phân quyền `staff_permissions`), `/admin/orders` (xem key + hoàn tiền `admin_refund_order` kèm `revokeKeys`), `/admin/transactions` (Deposits + nút **"Đối soát ngay"** `throttleMs: 0` + Sổ cái + Audit logs), `/admin/appearance` (theme/media/homepage/support/music CRUD + upload `public-media`/`music` + `updateTag`), `/admin/settings` (cấu hình chung + chính sách + thẻ trạng thái ZaloPay che App ID `25**`).
   - Hạ tầng Render: `render.yaml` (`hloi-mods-web` Starter + `hloi-mods-reconcile-deposits` Cron mỗi 5 phút), `src/app/api/health/route.ts`, `scripts/trigger-reconcile.mjs`, `README.md`, `.env.example`.

## Các quyết định đã chốt
- Giữ chuẩn `1 <= p_quantity <= 10` ở cả DB (`0004_stage5_stage6_rpcs.sql`) và Zod (`purchaseProductSchema`), dùng `FOR UPDATE SKIP LOCKED` khi claim key.
- Yêu cầu lý do tối thiểu 5 ký tự (`EMPTY_REASON`) cho `admin_adjust_balance`, `admin_refund_order`, `admin_set_user_ban`, `admin_update_user_role` kèm ghi `admin_audit_logs`.
- Hạ tầng triển khai mục tiêu chuyển sang **Render** (`render.yaml` + `/api/health` + `scripts/trigger-reconcile.mjs`) với gói Web Service tối thiểu `starter` (always-on) để tránh rớt callback ZaloPay do cold-start.

## Out of scope (Ngoài phạm vi chạy offline hiện tại)
- Chạy `supabase db reset` / `supabase test db` / `supabase db push` lên Postgres thực tế (do máy dev không có Docker Desktop và chưa kết nối Supabase project cloud).
- Giao dịch live tới Supabase Auth/Storage cloud, Cloudflare Turnstile live verification, và ZaloPay Sandbox/Production QR thực tế (chưa được cung cấp credentials thật).
- Lighthouse audit trên URL production đang chạy trực tiếp (`https://...onrender.com`).

## Lệnh Verify đã chạy & Kết quả thực tế (Nghiệm thu cuối)
| Lệnh (`$env:CI="true"`) | Kết quả | Chi tiết thực tế |
|---|---|---|
| `npm.cmd run typecheck` | PASS (exit code 0) | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`), 0 lỗi |
| `npm.cmd run lint` | PASS (exit code 0) | `eslint`, 0 lỗi / 0 cảnh báo |
| `npm.cmd run test` | PASS (exit code 0) | **7 test files, 81/81 tests passed** (`e2e-lifecycle-pglite` 1, `db-rls-rpc` 16, `stage2` 15, `stage3` 16, `stage4` 15, `stage5` 6 gồm 20x race test, `stage6` 12) |
| `npm.cmd run build` | PASS (exit code 0) | `next build` (Next.js 16.4.6 Turbopack, Cache Components), **32/32 routes** |
| `npm.cmd run check:secrets` | PASS (exit code 0) | `[check-secrets] Clean (44 files scanned in .next/static).` |
| Quét `TODO` / `FIXME` (`src`, `supabase`) | PASS | `ZERO_TODO_FIXME` |
| Kiểm tra cô lập bundle `.next/static` | PASS | `NO_RECHARTS_OR_ADMIN_IN_STORE_CHUNKS` |
| `npx.cmd playwright test` | PASS (exit code 0) | **9/9 E2E tests passed** (`stage2-auth`, `stage3-storefront`, `stage5-6-final`), chụp đủ 12 screenshots `375px` & `1440px` không tràn ngang |

## Chưa verify (`NOT RUN`)
- `npx.cmd supabase db reset` & `npx.cmd supabase test db`: **NOT RUN** — không có Docker Desktop trên máy dev (đã thay thế bằng PGlite real Postgres WASM trong `vitest`, và cập nhật sẵn `supabase/tests/01_rls_and_rpcs.sql`).
- Luồng live E2E đầy đủ với đăng nhập Supabase Auth thật + upload Storage bucket thật + quét QR ZaloPay Sandbox thật: **NOT RUN** — chưa có biến môi trường Supabase & ZaloPay sandbox thật (đã verify end-to-end logic qua `e2e-lifecycle-pglite.test.ts`).
- Lighthouse mobile score (`/`, `/store`): **NOT RUN** — chưa có URL triển khai thật trên Render để đo điểm live.
