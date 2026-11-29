# HLoi Mods — Digital License Key Store (v3 Commercial Edition)

Nền tảng thương mại điện tử bán **License Key / sản phẩm số** xây dựng bằng **Next.js 16 (App Router + Cache Components + Proxy)**, **TypeScript strict**, **Tailwind CSS v4**, **Supabase (PostgreSQL + Auth + Storage + RLS + Atomic RPCs)** và cổng thanh toán **ZaloPay v2** (`PaymentProvider` Adapter), hỗ trợ tùy chỉnh toàn bộ giao diện từ Admin CMS và sẵn sàng triển khai lên **Render**.

> Xem hướng dẫn thiết lập thực tế nhanh nhất tại [**DEPLOY_RENDER_SUPABASE.md**](./DEPLOY_RENDER_SUPABASE.md).

---

## 1. Ràng buộc thực tế khi vận hành thương mại (BẮT BUỘC ĐỌC)

- **Hạ tầng & chi phí tối thiểu khi chạy thật:**
  - **Hosting (Render):** Dùng tối thiểu gói **Render Starter** (always-on, không spin-down). Không dùng Render Free cho web service thương mại vì Free instance tự ngủ sau 15 phút không traffic → callback webhook ZaloPay sẽ timeout/rớt khi service cold-start. (Nếu chạy trên Vercel, bắt buộc gói **Vercel Pro** vì Vercel Hobby cấm mục đích thương mại).
  - **Database (Supabase Pro):** Bắt buộc **Supabase Pro** để có daily backup / PITR và không bị tự động pause project sau 7 ngày không hoạt động.
  - **Domain riêng & DNS:** Trỏ domain thương mại (Cloudflare hoặc DNS riêng) để đảm bảo HTTPS ổn định và webhook callback tin cậy.
  - **SMTP riêng (Resend / Brevo / Postmark / Amazon SES):** SMTP mặc định của Supabase chỉ cho gửi vài email/giờ — không đủ cho luồng đăng ký, xác thực email và quên mật khẩu khi mở bán thật.
- **Cổng thanh toán ZaloPay Merchant & Provider Adapter:**
  - Đăng ký **ZaloPay Merchant** yêu cầu **pháp nhân (Công ty) hoặc Hộ kinh doanh**, và bộ phận kiểm duyệt ngành hàng có thể từ chối mô hình "mod game".
  - Toàn bộ logic thanh toán được trừu tượng hóa sau `PaymentProvider` (`src/lib/payments/types.ts`) để bạn có thể bổ sung kênh thay thế (ví dụ đối soát chuyển khoản ngân hàng VietQR qua webhook SePay / Casso) mà không phải sửa lõi ví (`wallet_transactions`, `deposits`, RPC `credit_wallet_*`).
- **Bản quyền tài nguyên (Gojo, Sukuna, Leon & Nhạc nền):**
  - Mã nguồn **KHÔNG** tải sẵn hoặc đính kèm bất kỳ ảnh nhân vật hay file nhạc có bản quyền nào.
  - Mặc định giao diện dùng fallback vector đa lớp tự vẽ (gradient/SVG/CSS). Admin tự upload qua `/admin/appearance` và tự chịu hoàn toàn trách nhiệm bản quyền đối với nội dung tải lên.
- **Lưu ý pháp lý Việt Nam (trách nhiệm chủ shop):**
  - Thực hiện thủ tục **thông báo website TMĐT bán hàng** với Bộ Công Thương ([online.gov.vn](https://online.gov.vn)) trước khi mở bán công khai.
  - Hoàn thiện nội dung chính sách bảo vệ dữ liệu cá nhân theo **Nghị định 13/2023/NĐ-CP** tại `/admin/settings`.

---

## 2. Tính năng & Kiến trúc v3

- **Sổ cái ví & Mua hàng nguyên tử:**
  - Tiền chỉ vào ví qua 3 đường: (1) Callback ZaloPay xác minh MAC `key2` (`crypto.timingSafeEqual`), (2) Đối soát chủ động qua `/v2/query`, (3) Admin điều chỉnh qua RPC `admin_adjust_balance` bắt buộc lý do `>= 5` ký tự + ghi `admin_audit_logs`. Sai lệch `AMOUNT_MISMATCH` được ghi vết `error_note` và `raw_callback` lên `deposits`.
  - Thành viên có thể chủ động hủy đơn nạp `pending` qua RPC `cancel_my_pending_deposit`.
  - Giao dịch mua chạy nguyên tử trong PostgreSQL (`purchase_product`) với khóa thứ tự `profiles -> product_keys (FOR UPDATE SKIP LOCKED + partial index) -> orders`, idempotency key chống bấm đúp, và sổ cái append-only `wallet_transactions` (trigger chặn `UPDATE`/`DELETE` ngay cả với `service_role`).
  - View `public.wallet_integrity` tự động đối chiếu `profiles.balance` với `SUM(wallet_transactions.amount)` theo thứ tự `seq` và cảnh báo ngay trên `/admin`.
  - View `public.products_public` tối ưu với `CROSS JOIN LATERAL` tính tồn kho + điểm đánh giá trung bình (`avg_rating`, `review_count`).
- **Hiệu năng & Storefront Thương mại:**
  - Tầng đọc công khai `src/lib/catalog/store-catalog.ts` sử dụng Next.js 16 `"use cache"` + `cacheTag("catalog")` và tự động `updateTag("catalog")` khi Admin sửa sản phẩm/key/review/hoàn tiền hoặc khách mua/đánh giá.
  - Giao diện thương mại v3: **Asymmetric Split Hero** + **Live Key Vault Preview** 3 tab tương tác, **Announcement Bar**, **Command Palette (`Ctrl+K` / `Cmd+K`)**, bộ lọc khoảng giá & active filter chips trên `/store`, **ProductGallery** + JSON-LD trên `/store/[slug]`, ẩn/hiện key & xuất `.txt` trên hóa đơn `/orders/[code]`, thu gọn `MusicWidget` mini-pill, SEO `/robots.txt` & `/sitemap.xml`.
- **RBAC 3 lớp & Trình tùy biến Web trực tiếp từ Admin CMS:**
  - `src/proxy.ts` (`getClaims()`) → Server Guards (`requireUser`, `requireStaff`, `requirePermission` dùng `getUser()`) → RLS bật trên 100% bảng + `SECURITY DEFINER` RPCs (`SET search_path = ''`).
  - Admin chỉnh sửa trực tiếp toàn bộ website (lưu trong `site_settings` JSONB, `music_tracks`, `public-media`, `music`) tại `/admin/appearance` & `/admin/settings`: Logo cửa hàng, Tên/Tagline, **5 Theme Preset 1-click** + Live Mini-Preview + Hex Colors, Thanh thông báo đầu trang, Nội dung Hero & CTA, Character Showcase (`gojo`/`sukuna`/`leon` + poster), Bật/tắt 8 phân khu Trang chủ, Danh sách FAQ, Mạng xã hội (`Discord`, `Telegram`, `Facebook`, `YouTube`, `Zalo`, Email), Thông tin ngân hàng tham khảo, Chính sách Markdown và Chế độ bảo trì.
  - Khi đăng nhập với quyền `admin`/`staff`, thanh nổi **`AdminQuickBar`** hiển thị ngoài storefront để chuyển nhanh tới trang chỉnh sửa.
- **Tách bundle & Chống rò rỉ Secret:** Recharts & CMS chỉ nằm trong chunk `/admin`; `npm run check:secrets` quét toàn bộ `.next/static` sau build.

---

## 3. Thiết lập Supabase (1-Chạm & Admin Bootstrap)

1. Tạo một Supabase project (Pro cho production, hoặc project dev riêng nếu máy local không cài Docker Desktop).
2. **Cách nhanh nhất (1 file SQL duy nhất):**
   - Chạy `npm.cmd run db:bundle` (hoặc lấy trực tiếp file đã sinh sẵn [`supabase/full-setup.sql`](./supabase/full-setup.sql)), dán toàn bộ vào **Supabase Dashboard → SQL Editor → New Query → Run**.
   - *(Hoặc dùng CLI `npx.cmd supabase db push`; nếu chạy local với Docker: `npx.cmd supabase start; npx.cmd supabase db reset; npx.cmd supabase test db`).*
3. **(Tùy chọn nạp dữ liệu demo):** Chạy nội dung `supabase/seed.sql` trong Supabase SQL Editor để tạo danh mục/sản phẩm đánh dấu `[SAMPLE]` (`is_demo = true`) và cấu hình `site_settings` mặc định.
4. **Cấu hình Supabase Auth:**
   - **Site URL:** `https://<domain-cua-ban>` (hoặc URL Render `https://<service>.onrender.com`).
   - **Redirect URLs:** thêm đủ:
     - `http://localhost:3000/auth/callback`
     - `https://<service>.onrender.com/auth/callback`
     - `https://<domain-that>/auth/callback`
     - `https://<domain-that>/reset-password`
   - **SMTP & CAPTCHA:** Cấu hình Custom SMTP (Resend / Brevo) và Cloudflare Turnstile (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`).
5. **Khởi tạo tài khoản Admin đầu tiên (3 cách):**
   - **Cách A (Khuyến nghị trên Render — Tự động):** Đặt biến môi trường server `INITIAL_ADMIN_EMAIL=email-cua-ban@domain.com`. Khi hệ thống chưa có Admin nào, ngay lần đăng nhập đầu tiên của đúng email đó qua `getAuthContext()` + RPC `bootstrap_initial_admin`, tài khoản tự động được nâng lên `admin` và ghi `admin_audit_logs`.
   - **Cách B (CLI từ máy local):**
     ```powershell
     npm.cmd run bootstrap:admin -- admin@domain.com MatKhauManh123!
     ```
   - **Cách C (SQL trực tiếp):**
     ```sql
     UPDATE public.profiles
     SET role = 'admin', staff_permissions = '{}'::jsonb
     WHERE email = 'admin@domain.com';
     ```

---

## 4. Cấu hình ZaloPay v2 & Deploy lên Render (`render.yaml` / `Dockerfile`)

- Đặt `ZALOPAY_ENDPOINT=https://sb-openapi.zalopay.vn/v2` (Sandbox) hoặc `https://openapi.zalopay.vn/v2` (Production), kèm `ZALOPAY_APP_ID`, `ZALOPAY_KEY1`, `ZALOPAY_KEY2`, và `ZALOPAY_CALLBACK_URL=https://<domain-cong-khai>/api/payments/zalopay/callback`.
- Repository đi kèm [`render.yaml`](./render.yaml) (Web Service `hloi-mods-web` gói Starter + Cron Job `hloi-mods-reconcile-deposits` mỗi 5 phút gọi `/api/cron/reconcile-deposits`) và [`Dockerfile`](./Dockerfile) multi-stage Node 24.
- **Quan trọng với biến `NEXT_PUBLIC_*`:** Được nhúng tại bước `npm run build`; nếu thay đổi hãy chọn **Manual Deploy → Clear build cache & deploy** trên Render.
- Kiểm tra health sau deploy: `GET https://<your-domain>/api/health` trả về HTTP `200`.

---

## 5. Chạy kiểm thử cục bộ (Windows PowerShell 5.1)

```powershell
$env:CI="true"
npm.cmd install
npm.cmd run db:bundle
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
npm.cmd run check:secrets
npx.cmd playwright test
```

---

## 6. Go-Live Checklist (Trước khi mở bán thật)

- [x] `db:bundle`, `typecheck`, `lint`, `test` (`8/8` files, `92/92` tests), `build` (`34/34` routes), `check:secrets`, và Playwright E2E (`14/14` tests) đạt exit code `0`.
- [x] Không còn `TODO`/`FIXME` hoặc placeholder mock trong mã nguồn; secret keys không mang tiền tố `NEXT_PUBLIC_` và được `check:secrets` xác nhận sạch trong `.next/static`.
- [x] `render.yaml`, `Dockerfile`, `supabase/full-setup.sql`, `scripts/bootstrap-admin.mjs`, `DEPLOY_RENDER_SUPABASE.md` sẵn sàng cho triển khai thực tế.
- [ ] Điền biến môi trường thật trên Render (`NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `INITIAL_ADMIN_EMAIL`, `ZALOPAY_*`, `CRON_SECRET`, `TURNSTILE_*`, `UPSTASH_*`) và trigger rebuild sạch.
- [ ] Chạy `supabase/full-setup.sql` lên Supabase Pro production, bật PITR backup, cấu hình Custom SMTP & Auth Redirect URLs.
- [ ] Đăng nhập tài khoản Admin đầu tiên, vào `/admin/appearance` & `/admin/settings` tùy chỉnh Logo, màu sắc, banner, FAQ, xóa/ẩn các sản phẩm `[SAMPLE]` (`is_demo = true`), nạp kho key thật và test 1 giao dịch nạp 10.000đ + 1 đơn mua thật.
