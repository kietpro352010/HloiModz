# HLoi Mods — Digital License Key Store (v2)

Nền tảng thương mại điện tử bán **License Key / sản phẩm số** xây dựng bằng **Next.js 16 (App Router + Cache Components + Proxy)**, **TypeScript strict**, **Tailwind CSS v4**, **Supabase (PostgreSQL + Auth + Storage + RLS + Atomic RPCs)** và cổng thanh toán **ZaloPay v2** (kiến trúc `PaymentProvider` Adapter), sẵn sàng triển khai lên **Render**.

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
  - Mặc định giao diện dùng fallback tự vẽ (gradient/SVG/CSS). Admin tự upload qua `/admin/appearance` và tự chịu hoàn toàn trách nhiệm bản quyền đối với nội dung tải lên.
- **Lưu ý pháp lý Việt Nam (trách nhiệm chủ shop):**
  - Thực hiện thủ tục **thông báo website TMĐT bán hàng** với Bộ Công Thương ([online.gov.vn](https://online.gov.vn)) trước khi mở bán công khai.
  - Hoàn thiện nội dung chính sách bảo vệ dữ liệu cá nhân theo **Nghị định 13/2023/NĐ-CP** tại `/admin/settings`.

---

## 2. Kiến trúc & Bảo mật cốt lõi

- **Sổ cái ví & Mua hàng nguyên tử:**
  - Tiền chỉ vào ví qua 3 đường: (1) Callback ZaloPay xác minh MAC `key2` (`crypto.timingSafeEqual`), (2) Đối soát chủ động qua `/v2/query`, (3) Admin điều chỉnh qua RPC `admin_adjust_balance` bắt buộc lý do `>= 5` ký tự + ghi `admin_audit_logs`.
  - Giao dịch mua chạy nguyên tử trong PostgreSQL (`purchase_product`) với khóa thứ tự `profiles -> product_keys (FOR UPDATE SKIP LOCKED) -> orders`, idempotency key chống bấm đúp, và sổ cái append-only `wallet_transactions` (trigger chặn `UPDATE`/`DELETE` ngay cả với `service_role`).
  - View `public.wallet_integrity` tự động đối chiếu `profiles.balance` với `SUM(wallet_transactions.amount)` theo thứ tự `seq` và cảnh báo ngay trên `/admin`.
- **RBAC 3 lớp:** `src/proxy.ts` (`getClaims()`) → Server Guards (`requireUser`, `requireStaff`, `requirePermission` dùng `getUser()`) → RLS bật trên 100% bảng + `SECURITY DEFINER` RPCs (`SET search_path = ''`).
- **Tách bundle & Chống rò rỉ Secret:** Recharts & CMS chỉ nằm trong chunk `/admin`; `npm run check:secrets` quét toàn bộ `.next/static` sau build.

---

## 3. Thiết lập Supabase (Database, Auth, Storage, Admin đầu tiên)

1. Tạo một Supabase project (Pro cho production, hoặc project dev riêng nếu máy local không cài Docker Desktop).
2. Cài Supabase CLI hoặc dùng `npx.cmd supabase` trên Windows PowerShell:
   ```powershell
   $env:CI="true"
   npx.cmd supabase login
   npx.cmd supabase link --project-ref <YOUR_PROJECT_REF>
   npx.cmd supabase db push
   ```
   > Nếu chạy local bằng Docker Desktop: `npx.cmd supabase start; npx.cmd supabase db reset; npx.cmd supabase test db`.
3. **(Tùy chọn nạp dữ liệu demo):** Chạy nội dung `supabase/seed.sql` trong Supabase SQL Editor để tạo 3 danh mục/sản phẩm đánh dấu `[DEMO]` (`is_demo = true`) và cấu hình `site_settings` mặc định.
4. **Cấu hình Supabase Auth:**
   - **Site URL:** `https://<domain-cua-ban>` (hoặc URL Render `https://hloi-mods-web.onrender.com`).
   - **Redirect URLs:** thêm đủ:
     - `http://localhost:3000/auth/callback`
     - `https://<service>.onrender.com/auth/callback`
     - `https://<domain-that>/auth/callback`
     - `https://<domain-that>/reset-password`
   - **SMTP:** Cấu hình Custom SMTP (Resend / Brevo) trong **Authentication → SMTP Settings**.
   - **CAPTCHA:** Bật **Cloudflare Turnstile** trong **Authentication → Bot and Abuse Protection** và điền `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`.
5. **Storage Buckets:** Migration `0003_rls_and_storage.sql` tự động tạo 2 bucket public `public-media` (giới hạn 15MB cho video/Lottie, app kiểm soát ≤ 5MB cho ảnh) và `music` (≤ 20MB cho audio) kèm RLS theo quyền staff.
6. **Tạo tài khoản Admin đầu tiên:**
   - Đăng ký tài khoản bình thường tại `/register`, sau đó chạy SQL trong Supabase SQL Editor:
     ```sql
     UPDATE public.profiles
     SET role = 'admin', staff_permissions = '{}'::jsonb
     WHERE email = 'admin-cua-ban@domain.com';
     ```

---

## 4. Cấu hình ZaloPay v2 (Sandbox → Production)

1. Điền biến môi trường:
   - **Sandbox:** `ZALOPAY_ENDPOINT=https://sb-openapi.zalopay.vn/v2`, lấy `ZALOPAY_APP_ID`, `ZALOPAY_KEY1`, `ZALOPAY_KEY2` từ ZaloPay Sandbox Merchant Portal.
   - **Production:** Đổi `ZALOPAY_ENDPOINT=https://openapi.zalopay.vn/v2` và bộ key Merchant chính thức.
2. Đặt `ZALOPAY_CALLBACK_URL=https://<domain-cong-khai>/api/payments/zalopay/callback`.
3. **Lưu ý quan trọng:** URL callback phải truy cập được công khai qua HTTPS không qua tường đăng nhập / preview protection (nếu từng test trên Vercel Preview bật Deployment Protection hoặc localhost không tunnel thì ZaloPay server sẽ không gọi được callback).
4. Đường dẫn `/api/payments/zalopay/callback` và `/api/cron/reconcile-deposits` đã được bypass khỏi proxy redirect trong `src/lib/auth/routes.ts`.

---

## 5. Hướng dẫn Deploy lên Render (Blueprint & Thủ công)

Repository đã đi kèm file [`render.yaml`](./render.yaml) cấu hình sẵn 2 service:
1. **`hloi-mods-web` (Web Service):**
   - Runtime: `Node` (`NODE_VERSION=24`)
   - Plan: `starter` (khuyến nghị tối thiểu để tránh cold-start làm timeout callback ZaloPay)
   - Build Command: `npm ci && npm run build`
   - Start Command: `npm run start`
   - Health Check Path: `/api/health`
2. **`hloi-mods-reconcile-deposits` (Cron Job):**
   - Schedule: `*/5 * * * *` (đối soát mỗi 5 phút các đơn nạp `pending` bị rớt callback)
   - Start Command: `node scripts/trigger-reconcile.mjs`
   - Gọi `POST ${APP_URL}/api/cron/reconcile-deposits` kèm header `Authorization: Bearer ${CRON_SECRET}`.

### Các bước deploy trên Render
1. Đẩy mã nguồn lên GitHub/GitLab repository.
2. Trên Render Dashboard chọn **New → Blueprint**, kết nối repo có file `render.yaml` (hoặc tạo thủ công Web Service + Cron Job theo thông số trên).
3. Khai báo đầy đủ toàn bộ Environment Variables từ `.env.example` (đặt `RENDER=true`, `NEXT_PUBLIC_SITE_URL=https://<your-domain>`, `APP_URL=https://<your-domain>`, `ZALOPAY_CALLBACK_URL=https://<your-domain>/api/payments/zalopay/callback`).
   - **Quan trọng:** Các biến `NEXT_PUBLIC_*` được Next.js đóng gói vào client bundle tại thời điểm `npm run build`. Nếu thay đổi `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` hoặc `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, hãy chọn **Manual Deploy → Clear build cache & deploy**.
4. Sau khi deploy xong, kiểm tra `GET https://<your-domain>/api/health` trả về HTTP `200` với `supabaseConfigured: true` và `zalopayConfigured: true`.

---

## 6. Backup & Restore Database (Production)

- **PITR (Point-in-Time Recovery):** Bật **Point-in-Time Recovery** trên gói Supabase Pro trong **Database → Backups**.
- **Sao lưu thủ công định kỳ:**
  ```powershell
  npx.cmd supabase db dump --linked -f backup_schema_data.sql
  # Hoặc dùng pg_dump trực tiếp từ Connection String (Direct / Session Pooler):
  # pg_dump "$env:SUPABASE_DB_URL" --format=custom --no-owner --no-privileges -f hloi_mods.dump
  ```
- **Khôi phục:** Test restore lên project staging trước khi chạy trên production (`pg_restore --clean --if-exists --no-owner -d "$env:TARGET_DB_URL" hloi_mods.dump`), sau đó kiểm tra lại `SELECT * FROM public.wallet_integrity;` phải trả về `0` dòng.

---

## 7. Chạy kiểm thử cục bộ (Windows PowerShell 5.1)

```powershell
$env:CI="true"
npm.cmd install
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
npm.cmd run check:secrets
npx.cmd playwright test
```

---

## 8. Go-Live Checklist (Trước khi mở bán thật)

- [x] `typecheck`, `lint`, `test`, `build`, `check:secrets`, và Playwright smoke suite đạt exit code `0` trên mã nguồn.
- [x] Không còn `TODO`/`FIXME` hoặc placeholder mock trong mã nguồn; secret keys không mang tiền tố `NEXT_PUBLIC_` và được `check:secrets` xác nhận sạch trong `.next/static`.
- [x] `render.yaml`, `/api/health`, `scripts/trigger-reconcile.mjs` và biến môi trường `.env.example` sẵn sàng cho Render Web Service + Cron Job.
- [ ] Gắn biến môi trường thật trên Render (`NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `ZALOPAY_*`, `CRON_SECRET`, `TURNSTILE_*`, `UPSTASH_*`) và trigger rebuild sạch.
- [ ] Chạy `supabase db push` lên Supabase Pro production, bật PITR backup, cấu hình Custom SMTP & Cloudflare Turnstile, và tạo tài khoản `admin` đầu tiên bằng SQL.
- [ ] Chạy 1 giao dịch nạp tiền thật 10.000đ trên ZaloPay Production, mua 1 sản phẩm thật, kiểm tra `/api/cron/reconcile-deposits` và xác nhận `wallet_integrity` trống (`0` dòng).
- [ ] Gỡ bỏ / ẩn các sản phẩm `[DEMO]` (`is_demo = true`) trước khi công khai website, hoàn tất thủ tục thông báo Bộ Công Thương và cập nhật 3 trang chính sách tại `/admin/settings`.
