# HLoi Mods — Tiến độ Dự án (PROGRESS.md)

## Giai đoạn hiện tại
- **Hoàn thành bản nâng cấp toàn diện v3 (Commercial UI/UX + Backend Optimizations + Full Admin Web Customizer + Supabase 1-Click Setup & Render Deploy), sẵn sàng commit Git, đẩy lên GitHub và deploy lên Render.**

## Tóm tắt đã hoàn thành theo 6 giai đoạn gốc + Nâng cấp v3
1. **GĐ 1 → GĐ 6 (Nền tảng Production v2 — commit `ec229da`):**
   - 4 migrations (`0001`..`0004`): 12 bảng, views (`products_public`, `wallet_integrity`), RBAC 3 lớp (`src/proxy.ts` + Server Guards + RLS + `SECURITY DEFINER` RPCs), ZaloPay v2 Adapter (`HMAC-SHA256`, `timingSafeEqual`, `/v2/query`, Cron 5 phút), Atomic Purchase (`1..10`, `SKIP LOCKED`, 20x concurrency race test), 7 trang Admin CMS + Recharts cô lập chunk `/admin`, và Render Blueprint (`render.yaml`).
2. **Nâng cấp v3 — Database, Backend & Admin Bootstrap:**
   - **Migration [`202611290005_v3_optimizations.sql`](./supabase/migrations/202611290005_v3_optimizations.sql):**
     - Partial indexes tối ưu FIFO key claim (`idx_product_keys_available_fifo`) & review (`idx_reviews_product_visible_rating`).
     - View `public.products_public` viết lại bằng `CROSS JOIN LATERAL` tính tồn kho 1 lần mỗi dòng + bổ sung `avg_rating` và `review_count` từ `get_product_rating_summary()`.
     - RPC `consume_rate_limit`: rate-limit 1-RTT nguyên tử trên Postgres khi chưa cấu hình Upstash (`rate-limit.ts`).
     - RPC `get_admin_dashboard_metrics`: tính KPI & chuỗi 14 ngày theo `Asia/Ho_Chi_Minh` trực tiếp bằng SQL (khắc phục giới hạn 1.000 dòng PostgREST), bảo vệ bằng kiểm tra `auth.jwt()` / `auth.uid()` / `is_staff_or_admin()` bên trong `SECURITY DEFINER`.
     - RPC `cancel_my_pending_deposit` + nút hủy giao dịch chờ & quick-pick mệnh giá trên `/deposit`.
     - RPC `bootstrap_initial_admin` (`pg_advisory_xact_lock`, chỉ kích hoạt khi hệ thống chưa có tài khoản `admin` nào) kết hợp auto-bootstrap qua biến `INITIAL_ADMIN_EMAIL` trong `src/lib/auth/guards.ts`.
   - **Xử lý `AMOUNT_MISMATCH` ZaloPay:** Ghi nhận `error_note` + `raw_callback` lên dòng `deposits` trong `callback/route.ts` và `lib/payments/zalopay.ts`.
   - **Cache Catalog Next.js 16:** Tạo `src/lib/catalog/store-catalog.ts` (`"use cache"`, `cacheTag("catalog")`, `invalidateCatalogCache()` gọi `updateTag("catalog")`) kết nối đầy đủ vào Storefront và các Admin/Store mutations.
3. **Nâng cấp v3 — Admin Web Customizer lưu trực tiếp trên Supabase:**
   - Mở rộng `SiteSettingsSchema` (tương thích ngược 100% với `seed.sql` via `.default(...)`): `logo_url`, `announcement`, `character_slots.*.poster_url`, `homepage_sections` (8 phân khu), `support` (`discord`, `telegram`, `facebook`, `youtube`, `zalo`, `email`, `content_md`), `bank_info` (chỉ hiển thị tham khảo), `faq_items`.
   - Nâng cấp `/admin/appearance` với **5 Theme Preset 1-click** + khung **Live Mini-Preview**, cấu hình `announcement`, upload `poster_url` cho 3 slot, trình sửa `faq_items`, link MXH mở rộng; nâng cấp `/admin/settings` với upload Logo lên Storage (`public-media`) & cấu hình `bank_info`.
   - Thêm thanh nổi **`AdminQuickBar`** ngoài Storefront dành riêng cho tài khoản `admin`/`staff`.
4. **Nâng cấp v3 — Giao diện HTML Thương mại & Trải nghiệm người mua:**
   - **Asymmetric Split Hero** với cửa sổ tương tác `HeroLivePreview` (3 tab quy trình QR ZaloPay -> Cấp phát `SKIP LOCKED` -> Hóa đơn mẫu minh họa).
   - Sửa lỗi `HeroShowcase` (hiển thị `opacity: 1` ngay trên SSR, nâng cấp SVG vector đa lớp, hỗ trợ `poster` video).
   - Bổ sung `AnnouncementBar`, `CommandPalette` (`Ctrl+K` / `Cmd+K`), phân khu Sản phẩm mới cập nhật, Đánh giá thực tế (chỉ hiện khi có dữ liệu thật), `CommercialFaqSection` (`<details>`/`<summary>`), bộ lọc khoảng giá & chip lọc trên `/store`, `ProductGallery` tương tác + JSON-LD trên `/store/[slug]`, ẩn/hiện key & xuất `.txt` trong `OrderInvoiceClient`, mini-pill trên `MusicWidget`, và SEO `/robots.txt` & `/sitemap.xml`.
5. **Nâng cấp v3 — Đóng gói Supabase Cloud & Render Deploy:**
   - `scripts/build-supabase-bundle.mjs` (`npm.cmd run db:bundle`) sinh [`supabase/full-setup.sql`](./supabase/full-setup.sql) (gộp 5 migrations).
   - `scripts/bootstrap-admin.mjs` (`npm.cmd run bootstrap:admin`) tạo/nâng cấp Admin qua CLI.
   - `Dockerfile`, `.dockerignore`, `render.yaml` (`INITIAL_ADMIN_EMAIL`), và cẩm nang [`DEPLOY_RENDER_SUPABASE.md`](./DEPLOY_RENDER_SUPABASE.md).

## Out of scope (Ngoài phạm vi chạy offline hiện tại)
- Chạy `supabase db reset` / `supabase test db` / `supabase db push` lên Postgres thực tế (do máy dev không cài Docker Desktop và chưa gắn Supabase project cloud).
- Giao dịch live tới Supabase Auth/Storage cloud, Cloudflare Turnstile live verification, và ZaloPay Sandbox/Production QR thực tế (chưa cung cấp credentials thật).
- Lighthouse audit trên URL production đang chạy trực tiếp (`https://...onrender.com`).

## Lệnh Verify đã chạy & Kết quả thực tế (Nghiệm thu v3)
| Lệnh (`$env:CI="true"`) | Kết quả | Chi tiết thực tế |
|---|---|---|
| `npm.cmd run db:bundle` | PASS (exit code 0) | Gộp 5 migrations (`0001` → `0005`) -> `supabase\full-setup.sql` |
| `npm.cmd run typecheck` | PASS (exit code 0) | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`), 0 lỗi |
| `npm.cmd run lint` | PASS (exit code 0) | `eslint`, 0 lỗi / 0 cảnh báo |
| `npm.cmd run test` | PASS (exit code 0) | **8 test files, 92/92 tests passed** (bao gồm `v3-backend-upgrades.test.ts` 11 tests + 81 tests GĐ 1–6) |
| `npm.cmd run build` | PASS (exit code 0) | `next build` (Next.js 16.4.6 Turbopack, Cache Components), **34/34 routes** (bao gồm `/robots.txt`, `/sitemap.xml`) |
| `npm.cmd run check:secrets` | PASS (exit code 0) | `[check-secrets] Clean (45 files scanned in .next/static).` |
| Quét `TODO` / `FIXME` (`src`, `supabase`) | PASS | `TODO_FIXME_COUNT=0` |
| Kiểm tra cô lập bundle `.next/static` | PASS | `RECHARTS_IN_STORE=0` |
| `npx.cmd playwright test` | PASS (exit code 0) | **14/14 E2E tests passed** (`stage2-auth`, `stage3-storefront`, `stage5-6-final`, `v3-upgrades`) tại `375px` & `1440px` |

## Chưa verify (`NOT RUN`)
- `npx.cmd supabase db reset` & `npx.cmd supabase test db`: **NOT RUN** — không có Docker Desktop trên máy dev (đã kiểm chứng SQL/RLS/RPC bằng `@electric-sql/pglite` real Postgres WASM trong Vitest, và cập nhật 26 assertions trong `supabase/tests/01_rls_and_rpcs.sql`).
- Luồng live E2E đầy đủ với Supabase Auth thật, Storage upload bucket thật, `bootstrap-admin.mjs` trên project thật và quét QR ZaloPay thật: **NOT RUN** — chưa có credentials thật trong `.env.local`.
- Lighthouse mobile score (`/`, `/store`): **NOT RUN** — chưa deploy lên URL Render thực tế.
