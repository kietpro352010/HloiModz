# Cẩm Nang Triển Khai Thực Tế HLoi Mods v14.0 (Supabase & Render Blueprint)

Hướng dẫn từng bước từ A–Z dành cho chủ shop **HLoi Mods** để triển khai nền tảng bán License Key, Mod/Loader và Dịch vụ số phiên bản **`v14.0`** lên **Supabase** và **Render** (hỗ trợ cả cấu hình tiết kiệm tối đa trên gói Free-Tier lẫn cấu hình thương mại Always-On).

> Tham khảo thêm sơ đồ kiến trúc C4 chi tiết tại [`docs/architecture/c4-v12.md`](./docs/architecture/c4-v12.md) và bộ quyết định kiến trúc tại [`docs/decisions/`](./docs/decisions/).

---

## Tổng quan Kiến trúc Triển khai v14.0

1. **Web Server Đơn Tiến Trình (`hloi-mods-web`):** Next.js 16.4.6 (`output: "standalone"`, `experimental.cpus: 1`, `serverActions.bodySizeLimit: "6mb"`, **52 routes**), khởi chạy trên Node 24 với giới hạn bộ nhớ `NODE_OPTIONS="--max-old-space-size=384"` (đỉnh RSS thực tế dưới tải chỉ **`~193MB < 384MB`**) và dấu vết đồng bộ tĩnh `.copied-build-id` tối ưu cho trần `512MB RAM` của Render, cổng `10000`, healthcheck nhẹ `/api/health`.
2. **Tác vụ Đối soát & Bảo trì Tự động (`hloi-mods-reconcile-deposits`):** Cron Job chạy định kỳ mỗi 10 phút (`*/10 * * * *`), gọi `/api/cron/reconcile-deposits` kèm `Bearer CRON_SECRET` để đối soát giao dịch ZaloPay song song, tự hết hạn đơn nạp treo, tỉa dữ liệu rác bảo vệ trần `500MB DB` (`prune_lean_free_tier_data`) và kiểm tra đối chiếu sổ cái `wallet_integrity = 0`.
3. **Cơ sở dữ liệu & Két Lưu Trữ (`supabase/full-setup.sql`):** Bản gộp đầy đủ **24 migrations (`0001` → `0024`)**, khởi tạo **20 bảng cơ sở (`100%` bật RLS)** (gồm Sổ cái kép `balance`/`bonus_balance` + `wallet_transactions.is_bonus`, kho key FIFO tuần tự có `hwid_hash`, hộp thư đối soát `unmatched_bank_transfers`), **2 views** (`products_public`, `wallet_integrity` đều bật `security_invoker = true`), **`74` hàm SQL (`68` `SECURITY DEFINER` khóa cứng `SET search_path = ''`, `21` triggers)**, **`57/57` RLS policies bọc `(SELECT ...)` `InitPlan`**, **`37/37` FK leading B-Tree indexes**, cô lập đặc quyền cấp cột PostgreSQL (`cost_price`, `hwid_hash`, `raw_callback`, `raw_payload`) và **3 Storage buckets**:
   - `public-media` (`public = true`): Ảnh sản phẩm WebP, giao diện Showcase, Logo, QR ngân hàng (tải lên qua **Signed Upload URL** kiểm tra RBAC theo từng thư mục con).
   - `music` (`public = true`): Các bản nhạc nền phát trên cửa hàng.
   - `private-vault` (`public = false`): Két riêng tư lưu tệp bàn giao đơn hàng (`deliveries/*`) và ảnh đính kèm hỗ trợ (`tickets/*`), chỉ mở qua **Signed URL có thời hạn** cho đúng người mua khi đơn `completed`.

---

## Bước 1: Tạo Supabase Project & Chạy `supabase/full-setup.sql`

1. Đăng nhập [Supabase Dashboard](https://supabase.com/dashboard) → **New project**, đặt mật khẩu Database mạnh và chọn Region **Southeast Asia (Singapore)**.
2. Khi project sẵn sàng, mở **SQL Editor → New query**.
3. Sao chép toàn bộ nội dung file [`supabase/full-setup.sql`](./supabase/full-setup.sql), dán vào SQL Editor và nhấn **Run** (chạy 1 lần duy nhất cho project mới).
   - *Lưu ý nâng cấp từ bản cũ (KHÔNG mất dữ liệu hiện có):* Nếu project Supabase của bạn đang ở bản cũ hơn, chỉ cần chạy lần lượt các file migration còn thiếu theo đúng thứ tự số hiệu đến [`202612060023_v13_2_simulation_remediation_and_hardening.sql`](./supabase/migrations/202612060023_v13_2_simulation_remediation_and_hardening.sql) và [`202612060024_v14_0_postgres_rls_initplan_fk_indexes_and_hwid_telemetry.sql`](./supabase/migrations/202612060024_v14_0_postgres_rls_initplan_fk_indexes_and_hwid_telemetry.sql) (mọi file `0020`..`0024` đều idempotent an toàn). Chỉ dùng `supabase/full-setup.sql` khi cài đặt mới từ đầu.
   - *Đồng bộ & kiểm tra file bundle khi phát triển thêm:* chạy `npm.cmd run db:bundle` (hoặc `npm.cmd run db:bundle -- --check`).
4. *(Tùy chọn)* Nạp dữ liệu mẫu kiểm thử bằng cách chạy [`supabase/seed.sql`](./supabase/seed.sql) trong SQL Editor. **Nhớ ẩn hoặc xóa các sản phẩm `[Sample]` trước khi chạy quảng cáo thật.**
5. **Cấu hình Authentication theo Username (Không cần Gmail / 0₫ phí SMTP):**
   - Vào **Authentication → Providers → Email**: giữ bật **Enable Email provider**.
   - Vào **Authentication → URL Configuration**: điền tên miền chính thức của bạn vào **Site URL** (ví dụ `https://hloi-mods-web.onrender.com`, không để dấu `/` ở cuối).
6. **Sao chép 3 khóa API tại Project Settings → API:**
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` `public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` `secret` key → `SUPABASE_SERVICE_ROLE_KEY` *(tuyệt đối giữ bí mật ở phía server, không bao giờ gắn tiền tố `NEXT_PUBLIC_`)*.

---

## Bước 2: Triển khai lên Render (Blueprint / Standalone / Docker)

### Phương án A: Render Blueprint tự động qua [`render.yaml`](./render.yaml) (Khuyến nghị cho gói Starter)

1. Đẩy mã nguồn lên một **Private Repository** trên GitHub (đảm bảo `.env.local` không bị commit).
2. Vào [Render Dashboard](https://dashboard.render.com/) → **New + → Blueprint** → kết nối repository. Render tự nhận diện từ `render.yaml`:
   - **`hloi-mods-web`:** Build `npm ci --ignore-scripts && npm run build && npm run check:secrets` (chặn lifecycle script độc hại và quét chặn rò rỉ khóa bí mật trên cả `.next/static` lẫn `.next/server/app` trước khi mở server), Start `node index.js` (`NODE_OPTIONS="--max-old-space-size=384"`), Health Check `/api/health`. Toàn bộ biến bí mật trong `render.yaml` đều được cấu hình `sync: false` để không bao giờ bị ghi đè rỗng khi đồng bộ lại Blueprint.
   - **`hloi-mods-reconcile-deposits`:** Cron Job chạy lịch `*/10 * * * *` gọi `node scripts/trigger-reconcile.mjs` dùng chung `CRON_SECRET`.

### Phương án B: Triển khai Tiết kiệm `0₫` trên Render Free (`512MB RAM`) + GitHub Actions Cron

Nếu bạn khởi chạy thử nghiệm trên gói **Render Free Web Service** (không tốn phí Cron Job trên Render):
1. Chọn **New + → Web Service** (Node hoặc Docker từ [`Dockerfile`](./Dockerfile) standalone gọn nhẹ).
2. Điền biến môi trường `NODE_OPTIONS=--max-old-space-size=384` và bộ biến ở Bước 3.
3. Để kích hoạt đối soát & dọn rác định kỳ miễn phí (đồng thời giữ ấm server trong khung giờ bán hàng cao điểm `08:00–23:00 GMT+7`), tạo một workflow lịch trình trên GitHub Actions (hoặc dịch vụ [cron-job.org](https://cron-job.org) miễn phí) gọi:
   - **URL:** `POST https://<domain-cua-ban>/api/cron/reconcile-deposits`
   - **Header:** `Authorization: Bearer <CRON_SECRET>`
   - **Chu kỳ:** Mỗi 10–14 phút (và thêm 1 lượt gọi kèm `?dailySummary=1` lúc `00:05 GMT+7` nếu muốn nhận báo cáo chốt sổ cuối ngày qua Telegram).

---

## Bước 3: Khai báo Biến Môi Trường Chuẩn v14.0

Vào **hloi-mods-web → Environment** trên Render và điền các nhóm biến sau:

### 3.1. Nhóm Cốt lõi Bắt buộc

| Biến môi trường | Giá trị mẫu / Nguồn lấy | Vai trò |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | Kết nối Supabase Database, Auth & Storage |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Khóa `anon public` | Khóa công khai cho trình duyệt & RSC |
| `SUPABASE_SERVICE_ROLE_KEY` | Khóa `service_role` | **Server-only** — tạo user theo `username`, ký URL `private-vault`, đối soát |
| `NEXT_PUBLIC_SITE_URL` | `https://hloi-mods-web.onrender.com` | URL gốc chuẩn cho Canonical SEO, Sitemap, OpenGraph & `llms.txt` |
| `APP_URL` | Giống `NEXT_PUBLIC_SITE_URL` | Địa chỉ nội bộ cho Cron và Callback thanh toán |
| `INITIAL_ADMIN_PASSWORD` | Chuỗi mạnh `>= 8` ký tự (VD: `HloiOwner#2026!`) | Dùng **1 lần duy nhất** để khởi tạo tài khoản `admin` đầu tiên; xóa sau khi đã đăng nhập đổi mật khẩu |
| `CRON_SECRET` | Chuỗi ngẫu nhiên `>= 32` ký tự (`openssl rand -hex 24`) | Bảo vệ `/api/cron/reconcile-deposits` và chế độ chẩn đoán `/api/health` |

### 3.2. Nhóm Thanh toán Ngân hàng Tự động 24/7 (VietQR + SePay / Casso)

> Hệ thống hỗ trợ tách biệt hoặc chạy song song cả **SePay** lẫn **Casso** để tự động khớp mã nạp **`HLM` + 9 chữ số** trong 2–5 giây (kể cả tự mua đơn `checkout_intent` ngay khi tiền về):

| Biến môi trường | Cách cấu hình |
| :--- | :--- |
| `SEPAY_WEBHOOK_SECRET` | *(Khuyến nghị nếu dùng SePay)* Chuỗi bí mật `>= 8` ký tự gắn vào header `Authorization: Apikey <secret>` trên SePay |
| `CASSO_WEBHOOK_SECRET` | *(Khuyến nghị nếu dùng Casso)* Chuỗi `secure-token` cấu hình trên Casso Webhook |
| `BANK_WEBHOOK_SECRET` | Khóa dự phòng chung nếu chỉ dùng 1 nhà cung cấp duy nhất |

- **Webhook URL cần dán vào SePay / Casso:** `https://<domain-cua-ban>/api/payments/bank-webhook`
- Nếu khách chuyển khoản sai nội dung hoặc chuyển muộn sau khi đơn nạp hết hạn quá 48h, giao dịch không bị rơi mà tự động nằm trong tab **Đối soát chuyển khoản lệch** tại `/admin/transactions` kèm tin nhắn báo về Telegram!

### 3.3. Nhóm Bảo mật Nâng cao, Proxy, ZaloPay & API License (Tùy chọn)

| Biến môi trường | Vai trò |
| :--- | :--- |
| `TRUST_CLOUDFLARE_HEADERS` | Đặt `"true"` **chỉ khi** tên miền đi qua lớp Proxy đám mây cam của Cloudflare (để tin cậy `CF-Connecting-IP` chống giả mạo IP); mặc định `"false"` trên Render trực tiếp |
| `TRUSTED_PROXY_HOPS` | Số bước nhảy Reverse Proxy tin cậy khi đọc `X-Forwarded-For` (mặc định `"1"` cho Render) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` & `TURNSTILE_SECRET_KEY` | Bật Cloudflare Turnstile chống bot trên `/login`, `/register` và hộp đăng nhập nhanh |
| `LICENSE_HWID_SALT` | **Rất khuyến nghị cài đặt:** Chuỗi muối bí mật `>= 32` ký tự để băm HMAC-SHA256 định danh thiết bị (`hmac256:<64hex>`) trong `/api/v1/license/verify` (Render Blueprint tự sinh tự động) |
| `LICENSE_API_SECRET` & `LICENSE_CANARY_KEYS` | Khóa HMAC-SHA256 tùy chọn xác thực header `x-hloi-signature` từ Loader, và danh sách key mồi cảnh báo xâm nhập qua Telegram/Discord |
| `CSP_REPORT_IP_SALT` & `ENABLE_HTTPS_HEADERS` | Muối băm ẩn danh IP cho `/api/csp-report`, và cờ bật HSTS + `upgrade-insecure-requests` khi tự host Docker/VPS ngoài Render |
| `ZALOPAY_APP_ID`, `ZALOPAY_KEY1`, `ZALOPAY_KEY2`, `ZALOPAY_ENDPOINT`, `ZALOPAY_CALLBACK_URL` | Bật cổng nạp tự động ZaloPay OpenAPI v2 |
| `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` *(hoặc `KV_REST_API_URL` & `KV_REST_API_TOKEN`)* | Tầng Rate-Limit phân tán L2 có kèm bộ đệm `ephemeralCache` (nếu để trống, hệ thống tự dùng tầng L1 LRU `2.000` khóa trong RAM + bảng `public.rate_limits`) |

> **Lưu ý bắt buộc khi sửa biến `NEXT_PUBLIC_*`:** Sau khi thêm hoặc sửa bất kỳ biến nào có tiền tố `NEXT_PUBLIC_`, hãy bấm **Manual Deploy → Clear build cache & deploy** trên Render để Next.js đóng gói lại giá trị mới.

---

## Bước 4: Kiểm tra Sức khỏe Hệ thống & Kích hoạt Cửa hàng Lần đầu

1. **Kiểm tra Health Endpoint:**
   - Mở trình duyệt truy cập `https://<domain-cua-ban>/api/health` → nhận phản hồi `200 OK` với `{"status":"ok"}` (đã ẩn toàn bộ cờ cấu hình nội bộ khỏi người lạ).
   - Để kiểm tra chi tiết kết nối Supabase & Webhook bằng quyền quản trị, chạy lệnh:
     ```powershell
     Invoke-RestMethod -Uri "https://<domain-cua-ban>/api/health" -Headers @{ Authorization = "Bearer <CRON_SECRET>" }
     ```
     Kết quả trả về `"version": "14.0.0"`, `"supabaseConfigured": true`, `"supabaseAdminConfigured": true`.
2. **Đăng nhập Owner Admin lần đầu & Khóa Khôi phục:**
   - Vào `/login`, nhập tên đăng nhập `admin` và mật khẩu trong biến `INITIAL_ADMIN_PASSWORD`.
   - Vào ngay `/account` để đổi sang mật khẩu cá nhân và thiết lập **Mã PIN khôi phục 6 số (`scrypt`)**, sau đó xóa biến `INITIAL_ADMIN_PASSWORD` trên Render Dashboard.
3. **Thiết lập 4 Cấu hình Mở bán trong 5 phút:**
   - **Bước 4.1 (`/admin/settings` — Thanh toán & Ngân hàng):** Bật chuyển khoản ngân hàng, chọn đúng mã ngân hàng VietQR, điền Số tài khoản & Chủ tài khoản (chỉ tài khoản Owner Admin mới sửa được mục này).
   - **Bước 4.2 (`/admin/settings` — Bot Cảnh báo):** Nhập `Telegram Bot Token` + `Chat ID` hoặc `Discord Webhook URL` và bấm **Gửi tin nhắn thử** (sau khi lưu, token được che bảo mật vĩnh viễn trên giao diện).
   - **Bước 4.3 (`/admin/appearance`):** Chọn bảng màu thương hiệu, tải ảnh WebP cho Banner/Showcase (với video dài `> 2MB`, ưu tiên dán link từ `/public/videos/` hoặc CDN Cloudflare R2 Free để tiết kiệm `5GB` băng thông Supabase Free) và cập nhật danh sách Nhạc nền nếu muốn.
   - **Bước 4.4 (`/admin/products`):** Ẩn/xóa các sản phẩm `[Sample]`, tạo danh mục và sản phẩm thật, nhập Giá vốn (`cost_price`) để tính Lợi nhuận ròng và nạp lô License Key đầu tiên vào kho FIFO.

---

## Quy tắc Bảo vệ Ngân sách Gói Free-Tier (Tóm tắt Vận hành Bền vững)

- **Giữ Database luôn `< 200 MB / 500 MB`:** Duy trì Cron `/api/cron/reconcile-deposits` hoạt động để hệ thống tự động tỉa các lệnh nạp hết hạn/thất bại quá hạn, làm rỗng dữ liệu callback thô trên các đơn nạp cũ `> 30 ngày` và giữ gọn tối đa 30 thông báo mới nhất trên mỗi thành viên.
- **Giữ Storage luôn `< 1 GB` & Egress `< 5 GB/tháng`:** Mọi ảnh tải lên qua trình quản trị và khung Ticket đều được nén WebP tự động; đối với tệp bàn giao đơn hàng vượt quá `4MB` (như bản cài đặt game/mod nặng), hãy tải lên Google Drive / Mega / Cloudflare R2 và dán đường dẫn vào ô **Link tệp** trong hộp thoại giao đơn.
