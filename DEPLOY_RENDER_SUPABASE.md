# Cẩm Nang Triển Khai HLoi Mods (Supabase 1-Chạm & Render Blueprint)

Hướng dẫn từng bước dành cho chủ shop **HLoi Mods** để đưa cửa hàng License Key lên chạy thực tế bằng **Supabase** (cơ sở dữ liệu, xác thực, kho lưu trữ file) và **Render** (web server & cron đối soát tự động), hoàn toàn không cần cài Docker hay viết code lại.

---

## Tổng quan kiến trúc vận hành

- **Ứng dụng web (`hloi-mods-web`):** Next.js 16 (App Router, Cache Components, Proxy), chạy trên Render (`render.yaml`, cổng `10000`, healthcheck `/api/health`). Có sẵn `Dockerfile` nếu muốn triển khai dạng container.
- **Tác vụ đối soát định kỳ (`hloi-mods-reconcile-deposits`):** Render Cron Job tự động chạy mỗi 5 phút (`*/5 * * * *`), gọi `POST /api/cron/reconcile-deposits` để kiểm tra lại các giao dịch nạp ví ZaloPay đang ở trạng thái chờ (`pending`) phòng trường hợp rớt webhook callback.
- **Cơ sở dữ liệu & Bảo mật (`supabase/full-setup.sql`):** File gộp sẵn toàn bộ 5 file migration (`0001` → `0005`), tạo đủ 12 bảng, views (`products_public`, `wallet_integrity`), RLS trên 100% bảng, 2 bucket Storage (`public-media`, `music`) và các hàm RPC giao dịch nguyên tử.

---

## Bước 1: Tạo Supabase Project & Chạy `supabase/full-setup.sql`

1. Đăng nhập [Supabase Dashboard](https://supabase.com/dashboard) và chọn **New project** (khuyến nghị gói **Supabase Pro** khi chạy thương mại thật để có backup tự động PITR và tránh project tự tạm dừng sau 7 ngày không truy cập).
2. Chờ project khởi tạo xong, vào menu **SQL Editor → New query**.
3. Mở file [`supabase/full-setup.sql`](./supabase/full-setup.sql) trong mã nguồn, **sao chép toàn bộ nội dung** (`Ctrl+A` → `Ctrl+C`), dán vào SQL Editor và nhấn **Run** (chạy 1 lần duy nhất).
   > Mẹo: Nếu sau này có thêm file migration mới trong `supabase/migrations/`, chạy lệnh `npm.cmd run db:bundle` (hoặc `node scripts/build-supabase-bundle.mjs`) để tái tạo lại `supabase/full-setup.sql`.
4. *(Tùy chọn tạo dữ liệu mẫu để kiểm thử giao diện)*: Mở file [`supabase/seed.sql`](./supabase/seed.sql), dán vào một Query mới trong SQL Editor và nhấn **Run**. Thao tác này tạo sẵn cấu hình mặc định và 2 sản phẩm mẫu gắn nhãn `[Sample]` (`is_demo = true`). **Nhớ xóa hoặc ẩn sản phẩm mẫu trước khi mở bán thật.**
5. **Bật Email Auth & cấu hình Redirect URL:**
   - Vào **Authentication → Providers → Email**: đảm bảo **Enable Email provider** đang bật. (Tùy nhu cầu, nếu chưa cấu hình SMTP riêng khi thử nghiệm, có thể tạm điều chỉnh xác nhận email hoặc dùng Custom SMTP).
   - Vào **Authentication → URL Configuration**:
     - **Site URL:** Điền domain Render hoặc domain riêng của bạn, ví dụ: `https://hloi-mods-web.onrender.com` (không có dấu `/` ở cuối).
     - **Redirect URLs:** Thêm đầy đủ các đường dẫn sau:
       - `https://<ten-service>.onrender.com/auth/callback`
       - `https://<domain-rieng-neu-co>/auth/callback`
       - `https://<domain-rieng-neu-co>/reset-password`
       - `http://localhost:3000/auth/callback` *(nếu có chạy thử trên máy cá nhân)*
   - *(Khuyến nghị khi chạy thật)*:
     - Vào **Authentication → SMTP Settings**: cấu hình **Custom SMTP** (Resend, Brevo, Postmark hoặc Amazon SES) vì SMTP mặc định của Supabase bị giới hạn vài email/giờ.
     - Vào **Authentication → Bot and Abuse Protection**: bật **Cloudflare Turnstile** để chống spam đăng ký / đăng nhập.
6. **Lấy 3 khóa kết nối Supabase:** Vào **Project Settings → API** và sao chép sẵn:
   - `Project URL` → dùng cho `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` `public` key → dùng cho `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` `secret` key → dùng cho `SUPABASE_SERVICE_ROLE_KEY` *(tuyệt đối giữ bí mật, không đặt tiền tố `NEXT_PUBLIC_`)*

---

## Bước 2: Đẩy mã nguồn lên GitHub & Deploy bằng Blueprint (`render.yaml`)

1. Đẩy toàn bộ thư mục dự án lên một repository riêng tư (Private) trên **GitHub** (đảm bảo **không** đẩy file `.env.local` hoặc thông tin mật lên Git).
2. Đăng nhập [Render Dashboard](https://dashboard.render.com/), nhấn **New + → Blueprint**.
3. Kết nối tài khoản GitHub và chọn repository `hloi-mods`. Render sẽ tự động đọc file [`render.yaml`](./render.yaml) và nhận diện đủ 2 dịch vụ:
   - **Web Service:** `hloi-mods-web` (`runtime: node`, `plan: starter`, build `npm ci && npm run build`, start `npm run start`, healthcheck `/api/health`).
   - **Cron Job:** `hloi-mods-reconcile-deposits` (chạy mỗi 5 phút `*/5 * * * *` bằng `node scripts/trigger-reconcile.mjs`, tự động dùng chung `CRON_SECRET` từ web service).
4. Nhấn **Apply** để Render tạo hạ tầng. *(Lưu ý: Lần build đầu có thể cần điền đủ biến môi trường ở Bước 3 rồi chọn Deploy lại sạch cache).*

> **Tùy chọn triển khai bằng Docker:** Repository đã đi kèm [`Dockerfile`](./Dockerfile) (multi-stage trên `node:24-alpine`, user non-root `nextjs`, cổng `10000`) và [`.dockerignore`](./.dockerignore) nếu bạn muốn chạy container trên Render Docker hoặc VPS cá nhân. Lưu ý truyền đầy đủ `--build-arg NEXT_PUBLIC_*` khi build Docker image vì Next.js đóng gói các biến `NEXT_PUBLIC_*` vào lúc build.

---

## Bước 3: Điền biến môi trường trên Render

Trên Render Dashboard, vào **hloi-mods-web → Environment** và khai báo các biến theo danh sách từ [`.env.example`](./.env.example):

### Nhóm bắt buộc để website & đăng nhập hoạt động

| Biến môi trường | Giá trị cần điền | Ghi chú bảo mật |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | Public URL của Supabase Project |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Khóa `anon public` từ Supabase | Khóa công khai dùng ở trình duyệt & server |
| `SUPABASE_SERVICE_ROLE_KEY` | Khóa `service_role` từ Supabase | **Chỉ ở server — tuyệt đối giữ bí mật** |
| `INITIAL_ADMIN_EMAIL` | `email-chu-shop@gmail.com` | Tự cấp quyền `admin` ngay khi email này đăng nhập lần đầu nếu DB chưa có admin nào |
| `NEXT_PUBLIC_SITE_URL` | `https://<domain-render-hoac-domain-rieng>` | Không có `/` cuối (ví dụ `https://hloi-mods-web.onrender.com`) |
| `APP_URL` | Giống `NEXT_PUBLIC_SITE_URL` | **Nhớ điền biến này cho cả dịch vụ Cron `hloi-mods-reconcile-deposits`** |
| `RENDER` | `true` | Bật header `upgrade-insecure-requests` trong CSP |

### Nhóm ZaloPay v2 (điền ngay khi đã có tài khoản ZaloPay Sandbox / Production)

| Biến môi trường | Giá trị cần điền | Ghi chú |
|---|---|---|
| `ZALOPAY_APP_ID` | Mã `app_id` do ZaloPay cấp | Server-only |
| `ZALOPAY_KEY1` | Khóa `key1` dùng tạo MAC đơn nạp | Server-only |
| `ZALOPAY_KEY2` | Khóa `key2` dùng xác thực callback HMAC | Server-only |
| `ZALOPAY_ENDPOINT` | `https://sb-openapi.zalopay.vn/v2` (Sandbox) hoặc `https://openapi.zalopay.vn/v2` (Production) | Khớp với bộ key đang dùng |
| `ZALOPAY_CALLBACK_URL` | `https://<domain-cua-ban>/api/payments/zalopay/callback` | Phải truy cập HTTPS công khai không qua tường đăng nhập |

### Nhóm bảo mật bổ sung (khuyến nghị khi mở bán thật)

| Biến môi trường | Tác dụng |
|---|---|
| `CRON_SECRET` | `render.yaml` tự sinh sẵn (`generateValue: true`) và chia sẻ sang Cron Job |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` & `TURNSTILE_SECRET_KEY` | Khóa Cloudflare Turnstile chống bot trên form đăng nhập/đăng ký |
| `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` | Giới hạn tốc độ qua Redis (nếu để trống, hệ thống tự fallback sang bảng Postgres `public.rate_limits`) |

> **Cảnh báo quan trọng khi sửa `NEXT_PUBLIC_*`:** Next.js nhúng cứng các biến bắt đầu bằng `NEXT_PUBLIC_` vào client bundle tại thời điểm `npm run build`. Sau khi thêm hoặc đổi bất kỳ biến `NEXT_PUBLIC_*` nào trên Render, hãy nhấn **Manual Deploy → Clear build cache & deploy**.
>
> Sau khi deploy xong, mở trình duyệt kiểm tra `https://<domain-cua-ban>/api/health` trả về `200 OK` với `"status": "ok"` và `"supabaseConfigured": true`.

---

## Bước 4: Nhận tài khoản Admin đầu tiên & Tùy biến toàn bộ website

### Cách nhận quyền Admin đầu tiên (chọn 1 trong 2 cách)

1. **Cách 1 — Tự động qua `INITIAL_ADMIN_EMAIL` (nhanh nhất):**
   - Đảm bảo bạn đã điền đúng email của mình vào biến `INITIAL_ADMIN_EMAIL` trên Render.
   - Mở website, vào `/register` để đăng ký đúng email đó (xác nhận email nếu bật Confirm Email), sau đó đăng nhập tại `/login`.
   - Khi đăng nhập lần đầu mà trong `public.profiles` chưa có bất kỳ `admin` nào, hệ thống tự động gọi RPC `bootstrap_initial_admin` nâng tài khoản của bạn lên `admin` và ghi nhật ký vào `admin_audit_logs`.
2. **Cách 2 — Dùng CLI `bootstrap:admin` (dự phòng hoặc khi đã có user):**
   - Chạy từ máy đã cài repo (có `.env.local`) hoặc trong **Render Shell**:
     ```powershell
     node scripts/bootstrap-admin.mjs chu-shop@domain.com "MatKhauManh>=8KyTu"
     ```
   - Nếu tài khoản đã đăng ký trước đó, không cần truyền mật khẩu: `node scripts/bootstrap-admin.mjs chu-shop@domain.com`.

### Tùy biến toàn bộ cửa hàng không cần đụng code

Sau khi đăng nhập bằng tài khoản Admin, bạn sẽ thấy thanh **Admin Mode** nổi ở góc dưới bên trái màn hình và nút **Quản trị** trên thanh điều hướng:

1. **Giao diện, Thương hiệu & Nội dung trang chủ (`/admin/appearance`):**
   - **Bảng màu (Theme):** Chọn nhanh 1 trong **5 preset màu** hoặc nhập mã hex `#RRGGBB` tùy chỉnh cho 5 biến màu (`--bg-primary`, `--bg-secondary`, `--accent-primary`, `--accent-secondary`, `--text-primary`) kèm khung xem trước trực tiếp.
   - **Banner thông báo (Announcement Bar):** Bật/tắt thanh thông báo đầu trang, chỉnh nhãn badge, nội dung khuyến mãi và liên kết điều hướng.
   - **Hero Section:** Chỉnh badge, tiêu đề lớn, mô tả phụ và 2 nút CTA chính/phụ.
   - **Character Showcase (3 slot Gojo / Sukuna / Leon):** Giữ đồ họa vector SVG fallback mặc định hoặc tải ảnh/video/Lottie lên bucket `public-media`.
   - **Ẩn/hiện từng khối trên trang chủ:** Bật tắt Hero, Trust Bar, Character Showcase, Sản phẩm nổi bật, Sản phẩm mới cập nhật, Đánh giá gần đây, Quy trình 3 bước và FAQ.
   - **Câu hỏi thường gặp (FAQ):** Thêm, sửa, xóa tối đa 20 câu hỏi/trả lời hiển thị ngay trên trang chủ (`faq_items`).
   - **Kênh hỗ trợ & Nhạc nền:** Điền link Discord, Telegram, Facebook, YouTube, Zalo, Email, nội dung Markdown trang `/support`; quản lý danh sách nhạc nền (upload MP3/OGG lên bucket `music`) và bật/tắt Music Widget.
2. **Cấu hình hệ thống, Logo, Chính sách & Thanh toán (`/admin/settings`):**
   - Đổi tên cửa hàng, tagline, tải lên **Logo thương hiệu (`logo_url`)** vào `public-media`, hạn mức nạp tối thiểu/tối đa (VND), bật/tắt **Chế độ bảo trì (Maintenance Mode)** kèm thông báo hiển thị cho khách.
   - Chỉnh sửa toàn bộ nội dung Markdown cho 3 trang pháp lý: **Điều khoản (`/terms`)**, **Bảo mật (`/privacy`)**, **Hoàn tiền (`/refund-policy`)**.
   - Cấu hình **Thông tin ngân hàng đối chiếu (`bank_info`)** và xem trạng thái kết nối **ZaloPay API** (App ID đã được che bảo mật).
3. **Sản phẩm, Kho Key & Vận hành (`/admin/products`, `/admin/orders`, `/admin/transactions`, `/admin/users`):**
   - Tạo danh mục, thêm sản phẩm kèm ảnh thu nhỏ/gallery, nhập hàng loạt License Key (mỗi dòng 1 key) qua `/admin/products`.
   - Xem hóa đơn, hoàn tiền kèm thu hồi key (`/admin/orders`), đối soát giao dịch nạp ZaloPay tức thì (`/admin/transactions`), và kiểm tra toàn vẹn sổ cái ví (`wallet_integrity`) ngay trên `/admin`.

---

## Ràng buộc thực tế & Lưu ý thương mại (BẮT BUỘC ĐỌC)

- **Chi phí vận hành tối thiểu (Render & Supabase):**
  - Render Web Service nên chạy tối thiểu gói **Render Starter** (always-on, không tự ngủ). Gói Free bị sleep sau 15 phút không truy cập sẽ làm webhook callback từ ZaloPay bị timeout hoặc thất bại.
  - Database thương mại cần **Supabase Pro** để có backup hàng ngày / PITR và không bị tự pause sau 7 ngày.
- **ZaloPay Merchant & Pháp nhân:**
  - Để dùng môi trường Production (`https://openapi.zalopay.vn/v2`), ZaloPay yêu cầu đăng ký **Doanh nghiệp / Hộ kinh doanh (HKD)** và xét duyệt ngành hàng thực tế (ngành hàng "mod game" có thể bị từ chối kiểm duyệt).
  - Trong trường hợp chưa dùng ZaloPay, lõi thanh toán đã tách qua interface `PaymentProvider` (`src/lib/payments/types.ts`) để kỹ thuật viên có thể tích hợp thêm cổng khác (như VietQR + SePay/Casso) mà không ảnh hưởng sổ cái ví và luồng mua hàng.
- **Bản quyền tài nguyên (Asset & Âm thanh):**
  - Mã nguồn gốc **không** kèm ảnh nhân vật bản quyền (Gojo, Sukuna, Leon) hay nhạc có bản quyền; mặc định sử dụng đồ họa vector/CSS tự vẽ. Chủ shop tự chịu hoàn toàn trách nhiệm bản quyền đối với mọi hình ảnh, video và file âm thanh tải lên qua trang quản trị.
- **Tuân thủ pháp luật Việt Nam:**
  - Trước khi mở bán công khai, chủ shop cần thực hiện thủ tục **thông báo website thương mại điện tử bán hàng** với Bộ Công Thương ([online.gov.vn](https://online.gov.vn)) và rà soát đầy đủ nội dung bảo vệ dữ liệu cá nhân theo **Nghị định 13/2023/NĐ-CP** tại `/admin/settings`.
  - Xóa hoặc tắt hiển thị tất cả sản phẩm/danh mục `[Sample]` trước khi chạy quảng cáo hoặc nhận khách thật.
