# Cẩm Nang Triển Khai HLoi Mods (Supabase 1-Chạm & Render Blueprint)

Hướng dẫn từng bước dành cho chủ shop **HLoi Mods** để đưa cửa hàng License Key lên chạy thực tế bằng **Supabase** (cơ sở dữ liệu, xác thực, kho lưu trữ file) và **Render** (web server & cron đối soát tự động), hoàn toàn không cần cài Docker hay viết code lại.

---

## Tổng quan kiến trúc vận hành

- **Ứng dụng web (`hloi-mods-web`):** Next.js 16 (App Router, Cache Components, Proxy), chạy trên Render (`render.yaml`, cổng `10000`, healthcheck `/api/health`). Có sẵn `Dockerfile` nếu muốn triển khai dạng container.
- **Tác vụ đối soát định kỳ (`hloi-mods-reconcile-deposits`):** Render Cron Job tự động chạy mỗi 5 phút (`*/5 * * * *`), gọi `POST /api/cron/reconcile-deposits` để kiểm tra lại các giao dịch nạp ví ZaloPay đang ở trạng thái chờ (`pending`) phòng trường hợp rớt webhook callback.
- **Cơ sở dữ liệu & Bảo mật (`supabase/full-setup.sql`):** File gộp sẵn toàn bộ **11 migration (`0001` → `0011`)** (bao gồm chế độ đơn duyệt tay, miễn phí/vượt link, **Coupon & Ticket bảo hành (`v6.0`)**, **Dịch vụ theo yêu cầu + SLA, Flash Sale, Giá sỉ, Giá vốn nội bộ, Đặt trước, Giỏ hàng `/cart`, Kho nội dung `/library`, Nạp ngân hàng cộng đúng số tiền thực nhận, Rút ví ngân hàng & Bot cảnh báo Telegram/Discord bảo mật server (`v7.0`)**), tạo đủ **19 bảng**, views (`products_public`, `wallet_integrity`), RLS trên 100% bảng, 2 bucket Storage (`public-media`, `music`) và các hàm RPC giao dịch nguyên tử.

---

## Bước 1: Tạo Supabase Project & Chạy `supabase/full-setup.sql`

1. Đăng nhập [Supabase Dashboard](https://supabase.com/dashboard) và chọn **New project** (khuyến nghị gói **Supabase Pro** khi chạy thương mại thật để có backup tự động PITR và tránh project tự tạm dừng sau 7 ngày không truy cập).
2. Chờ project khởi tạo xong, vào menu **SQL Editor → New query**.
3. Mở file [`supabase/full-setup.sql`](./supabase/full-setup.sql) trong mã nguồn, **sao chép toàn bộ nội dung** (`Ctrl+A` → `Ctrl+C`), dán vào SQL Editor và nhấn **Run** (chạy 1 lần duy nhất). File này đã gộp sẵn toàn bộ migration `0001` → `0011` (gồm `0010` v6.0 và `0011` v7.0). Nếu bạn đã chạy `full-setup.sql` bản cũ trước đây, hãy chạy lần lượt các file migration còn thiếu theo thứ tự thời gian trong `supabase/migrations/`.
   > Mẹo: Nếu sau này có thêm file migration mới trong `supabase/migrations/`, chạy lệnh `npm.cmd run db:bundle` (hoặc `node scripts/build-supabase-bundle.mjs`) để tái tạo lại `supabase/full-setup.sql`.
4. *(Tùy chọn tạo dữ liệu mẫu để kiểm thử giao diện)*: Mở file [`supabase/seed.sql`](./supabase/seed.sql), dán vào một Query mới trong SQL Editor và nhấn **Run**. Thao tác này tạo sẵn cấu hình mặc định và 2 sản phẩm mẫu gắn nhãn `[Sample]` (`is_demo = true`). **Nhớ xóa hoặc ẩn sản phẩm mẫu trước khi mở bán thật.**
5. **Cấu hình Auth theo Username (không cần Gmail / SMTP):**
   - Vào **Authentication → Providers → Email**: đảm bảo **Enable Email provider** đang bật. Hệ thống tự ánh xạ `username` thành định danh nội bộ và xác nhận ngay qua `SUPABASE_SERVICE_ROLE_KEY`, nên **không cần người dùng nhập Gmail**, không cần link xác nhận email và **không bắt buộc cấu hình Custom SMTP**.
   - Vào **Authentication → URL Configuration**:
     - **Site URL:** Điền domain Render hoặc domain riêng của bạn, ví dụ: `https://hloi-mods-web.onrender.com` (không có dấu `/` ở cuối).
     - **Redirect URLs:** Không bắt buộc cho đăng nhập Username thông thường (chỉ tùy chọn nếu dùng callback thử nghiệm như `http://localhost:3000/auth/callback`).
   - *(Tùy chọn nâng cao)*:
     - Vào **Authentication → Bot and Abuse Protection**: bật **Cloudflare Turnstile** để chống spam đăng ký / đăng nhập nếu điền kèm biến `NEXT_PUBLIC_TURNSTILE_SITE_KEY` và `TURNSTILE_SECRET_KEY`.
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

> **Tùy chọn chạy Web Service thủ công (`node index.js`):** Nếu tạo Web Service thủ công trên Render không qua Blueprint, repo đã có sẵn [`index.js`](./index.js) ở gốc (`"main": "index.js"`). Render chỉ cần chạy Start Command `node index.js` (tự nhận `PORT` hoặc mặc định `10000`, và tự chạy `next build` trước nếu chưa có `.next/BUILD_ID`).
>
> **Tùy chọn triển khai bằng Docker:** Repository đã đi kèm [`Dockerfile`](./Dockerfile) (multi-stage trên `node:24-alpine`, user non-root `nextjs`, cổng `10000`) và [`.dockerignore`](./.dockerignore) nếu bạn muốn chạy container trên Render Docker hoặc VPS cá nhân. Lưu ý truyền đầy đủ `--build-arg NEXT_PUBLIC_*` khi build Docker image vì Next.js đóng gói các biến `NEXT_PUBLIC_*` vào lúc build.

---

## Bước 3: Điền biến môi trường trên Render

Trên Render Dashboard, vào **hloi-mods-web → Environment** và khai báo các biến theo danh sách từ [`.env.example`](./.env.example):

### Nhóm bắt buộc để website, đăng ký Username & Admin mặc định hoạt động

> Với cơ chế đăng nhập **bằng Username duy nhất (không cần Gmail)** và tài khoản Admin mặc định (**`admin` / `@Admin123`**), bạn **chỉ cần điền 3 khóa Supabase** bên dưới trên Render (kèm `NEXT_PUBLIC_SITE_URL` nếu muốn gắn domain chuẩn cho SEO/sitemap):

| Biến môi trường | Giá trị cần điền | Ghi chú bảo mật |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | Public URL của Supabase Project |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Khóa `anon public` từ Supabase | Khóa công khai dùng ở trình duyệt & server |
| `SUPABASE_SERVICE_ROLE_KEY` | Khóa `service_role` từ Supabase | **Chỉ ở server — tuyệt đối giữ bí mật** (cần cho đăng ký Username & khởi tạo `admin`) |
| `NEXT_PUBLIC_SITE_URL` | `https://<domain-render-hoac-domain-rieng>` | *(Khuyến nghị)* Không có `/` cuối (ví dụ `https://hloi-mods-web.onrender.com`) |
| `APP_URL` | Giống `NEXT_PUBLIC_SITE_URL` | *(Chỉ bắt buộc nếu bật Cron đối soát ZaloPay)* |
| `RENDER` | `true` | *(Tùy chọn, Render tự nhận)* Bật header `upgrade-insecure-requests` |

### Nhóm Ngân hàng Tự động 24/7 qua Webhook (SePay / Casso — Khuyên dùng nếu chưa có ZaloPay HKD)

> Không cần doanh nghiệp/HKD ZaloPay: chỉ cần tài khoản **SePay** hoặc **Casso** liên kết ngân hàng cá nhân, cửa hàng sẽ **tự động phát hiện giao dịch chứa mã `HLOI XXXXXX`**, kiểm tra đúng số tiền VND và cộng ngay vào ví người mua sau vài giây!

1. Trên Render Dashboard (**hloi-mods-web → Environment**), thêm biến bí mật server-only **`BANK_WEBHOOK_SECRET`** (tối thiểu 8 ký tự ngẫu nhiên, ví dụ `openssl rand -hex 24`) rồi deploy lại.
2. Vào `/admin/settings` → Tab **2. Thanh toán & Hạn mức**, chọn **Mã ngân hàng VietQR**, nhập đúng **Số tài khoản / Chủ tài khoản** và sao chép **Webhook Endpoint URL** (`https://<domain-cua-ban>/api/payments/bank-webhook`).
3. Trên **SePay Dashboard** (hoặc **Casso Webhook**): dán URL trên làm Webhook URL, chọn kiểu xác thực **API Key** (`Authorization: Apikey <BANK_WEBHOOK_SECRET>`) hoặc **Secure Token** (`secure-token: <BANK_WEBHOOK_SECRET>`). Hoàn tất!

### Nhóm ZaloPay v2 (tùy chọn — chỉ cần nếu bật Nạp tiền ZaloPay QR tự động)

> Nếu chưa có tài khoản ZaloPay Merchant, bạn có thể để trống nhóm biến này và dùng ngay kênh **Chuyển khoản Ngân hàng (Admin duyệt tay)** cấu hình trong `/admin/settings`. Khi điền đủ 5 biến dưới đây, cổng **ZaloPay QR** và Cron Job `hloi-mods-reconcile-deposits` sẽ tự động kích hoạt song song.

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

## Bước 4: Đăng nhập tài khoản Admin mặc định (`admin` / `@Admin123`) & Tùy biến Website

### Tài khoản Admin mặc định (không cần Gmail)

- **Tên đăng nhập:** `admin`
- **Mật khẩu mặc định:** `@Admin123`
- Mở trang `/login`, nhập `admin` và `@Admin123`: lần đầu đăng nhập khi hệ thống chưa có Admin nào, server tự tạo tài khoản nội bộ và cấp quyền `admin`.
- **Đổi mật khẩu bất kỳ lúc nào:** vào nút **Đổi MK** trên thanh Admin header hoặc `/account#change-password`. Sau khi đã khởi tạo xong, chỉ mật khẩu mới của bạn mới đăng nhập được.
- *(Dự phòng qua CLI)*: chạy `npm.cmd run bootstrap:admin` (hoặc `node scripts/bootstrap-admin.mjs admin "MatKhauMoi>=8KyTu"`).

### Tùy biến toàn bộ cửa hàng không cần đụng code

Sau khi đăng nhập bằng tài khoản Admin, bạn sẽ thấy thanh **Admin Mode** nổi ở góc dưới bên trái màn hình và nút **Quản trị** trên thanh điều hướng:

1. **Giao diện, Thương hiệu, Thông báo tổng & Nội dung trang chủ (`/admin/appearance`):**
   - **Bảng màu (Theme):** Chọn nhanh 1 trong **5 preset màu** hoặc nhập mã hex `#RRGGBB` tùy chỉnh cho 5 biến màu (`--bg-primary`, `--bg-secondary`, `--accent-primary`, `--accent-secondary`, `--text-primary`) kèm khung xem trước trực tiếp.
   - **Banner thông báo (Announcement Bar):** Bật/tắt thanh thông báo đầu trang, chỉnh nhãn badge, nội dung khuyến mãi và liên kết điều hướng.
   - **Thông báo tổng (`global_announcement`):** Bật/tắt khung thông báo toàn cửa hàng, chọn mức độ hiển thị (`info`, `promo`, `warning`), tiêu đề, nội dung Markdown và nút CTA điều hướng (`cta_label`, `cta_href`) để truyền đạt khuyến mãi, bảo trì hoặc thông báo khẩn cho toàn bộ khách truy cập.
   - **Hero Section:** Chỉnh badge, tiêu đề lớn, mô tả phụ và 2 nút CTA chính/phụ.
   - **Character Showcase (3 slot Gojo / Sukuna / Leon):** Giữ đồ họa vector SVG fallback mặc định hoặc tải ảnh/video/Lottie lên bucket `public-media`.
   - **Ẩn/hiện từng khối trên trang chủ:** Bật tắt Hero, Trust Bar, Character Showcase, Sản phẩm nổi bật, Sản phẩm mới cập nhật, Đánh giá gần đây, Quy trình 3 bước và FAQ.
   - **Câu hỏi thường gặp (FAQ):** Thêm, sửa, xóa tối đa 20 câu hỏi/trả lời hiển thị ngay trên trang chủ (`faq_items`).
   - **Kênh hỗ trợ, Thanh liên kết nổi & Nhạc nền:** Điền link Discord, Zalo, TikTok, Telegram, Facebook, YouTube, Email và nội dung Markdown trang `/support` (Discord, Zalo và TikTok sẽ đồng bộ ngay ra thanh nút rút gọn nổi ở góc phải bên dưới màn hình `FloatingSocialDock`); quản lý danh sách nhạc nền (upload MP3/OGG lên bucket `music`) và bật/tắt Music Widget.
2. **Cấu hình hệ thống, Logo, Tài khoản ngân hàng, Bot cảnh báo Telegram/Discord & Chống giả mạo (`/admin/settings`):**
   - Đổi tên cửa hàng, tagline, tải lên **Logo thương hiệu (`logo_url`)** vào `public-media`, hạn mức nạp tối thiểu/tối đa (VND), bật/tắt **Chế độ bảo trì (Maintenance Mode)** kèm thông báo hiển thị cho khách.
   - Chỉnh sửa toàn bộ nội dung Markdown cho 3 trang pháp lý: **Điều khoản (`/terms`)**, **Bảo mật (`/privacy`)**, **Hoàn tiền (`/refund-policy`)**.
   - **Cấu hình Tài khoản ngân hàng + QR động VietQR (`bank_info`):** Bật công tắc hiển thị chuyển khoản ngân hàng, chọn mã ngân hàng VietQR, điền **Số tài khoản**, **Chủ tài khoản**, tải lên ảnh QR dự phòng (`qr_image_url`) và nhập **Ghi chú hướng dẫn**. Thông tin này hiển thị cho khách tại `/deposit` và khung VietQR 1 bước trên trang sản phẩm/`/cart`. Webhook ngân hàng tự động (`credit_wallet_from_bank_webhook`) cộng chính xác số tiền thực nhận.
   - **Tab 5. Thông báo & Vận hành (`/admin/settings`):** Cấu hình **Telegram Bot Token / Chat ID** và **Discord Webhook URL** bảo mật phía server (`admin_private_settings`) kèm nút gửi thử tin nhắn; cài đặt giờ làm việc GMT+7, cảnh báo chống giả mạo cho Smart Support Launcher và bật/tắt Social Proof Toast.
   - Xem trạng thái kết nối **ZaloPay API** (App ID đã được che bảo mật).
3. **5 Loại Sản phẩm (`product_mode`), Giá sỉ, Flash Sale, Giá vốn & Vận hành (`/admin/products`, `/admin/orders`, `/admin/transactions`, `/admin/users`):**
   - Khi tạo/sửa sản phẩm tại `/admin/products`, chọn 1 trong 5 chế độ phân phối (`product_mode`):
     1. **Duyệt tay (`paid_manual`):** Khách thanh toán bằng số dư ví (có thể kèm ghi chú đặt hàng), đơn vào trạng thái **Chờ Admin duyệt (`pending_approval`)**. Admin khóa đơn `in_progress` hoặc duyệt bàn giao key/ghi chú tại `/admin/orders`.
     2. **Tự động (`paid_auto`):** Khách thanh toán bằng ví và nhận ngay License Key được rút nguyên tử từ kho (`SKIP LOCKED`), hỗ trợ **Đặt trước (`allow_preorder`)** khi hết key và cảnh báo **Sắp hết hàng (`low_stock_threshold`)**.
     3. **Dịch vụ theo yêu cầu (`service`):** Admin định nghĩa tối đa 6 trường thông tin cần điền (`service_fields`) và thời hạn **SLA (`sla_hours`, `sla_label`)**. Nếu quá hạn SLA mà đơn vẫn chưa được chuyển sang `in_progress`, khách có thể tự hủy hoàn ví 100%.
     4. **Miễn phí Vượt link (`free_link`):** Không cần đăng nhập hay thanh toán ví. Chủ shop điền link rút gọn/vượt link (`bypass_url`), hướng dẫn (`free_instruction`) và mã/key đích (`free_public_code`).
     5. **Miễn phí Nhận ngay (`free_direct`):** Khách xem và sao chép trực tiếp mã miễn phí công khai (`free_public_code` / `/free/<slug>`).
   - Nhập hàng loạt License Key qua `/admin/products`, thiết lập Flash Sale, Giá sỉ theo số lượng & Giá vốn nội bộ `cost_price`, xử lý yêu cầu rút ví tại tab **Yêu cầu rút tiền** (`/admin/transactions?tab=withdrawals`), đồng thời theo dõi Lợi nhuận ròng & toàn vẹn sổ cái (`wallet_integrity`) trên `/admin`.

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
