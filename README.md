# HLoi Mods — Nền tảng Bán License Key & Sản Phẩm Số Thương Mại (v4)

> **HLoi Mods** là hệ thống cửa hàng bán **License Key / mã kích hoạt / sản phẩm số** xây dựng hoàn chỉnh bằng **Next.js 16** (App Router, Cache Components, `src/proxy.ts`), **TypeScript strict**, **Tailwind CSS v4**, **Supabase** (PostgreSQL + Auth + Storage + RLS + Atomic RPCs) và cổng thanh toán **ZaloPay OpenAPI v2 + Nạp Chuyển Khoản Duyệt Tay**, tối ưu để vận hành thương mại thực tế và triển khai nhanh lên **Render**.

Tài liệu này hướng dẫn đầy đủ từ **A đến Z**: hiểu nghiệp vụ hệ thống, thiết lập **Supabase**, chạy thử ở **máy cục bộ (Local)**, deploy chính thức lên **Render**, cấp quyền **Admin đầu tiên**, tùy biến toàn bộ giao diện & kênh cộng đồng (**Discord, Zalo, TikTok**), và vận hành cửa hàng hàng ngày như một dịch vụ thương mại thực thụ.

> Xem thêm bản tóm tắt thao tác triển khai nhanh tại [`DEPLOY_RENDER_SUPABASE.md`](./DEPLOY_RENDER_SUPABASE.md).

---

## Mục lục

1. [Tính năng & Mô hình vận hành v4](#1-tính-năng--mô-hình-vận-hành-v4)
2. [Ràng buộc thực tế & Pháp lý khi chạy thương mại (BẮT BUỘC ĐỌC)](#2-ràng-buộc-thực-tế--pháp-lý-khi-chạy-thương-mại-bắt-buộc-đọc)
3. [Cấu trúc thư mục & Tuyến trang chính](#3-cấu-trúc-thư-mục--tuyến-trang-chính)
4. [Bước A: Chuẩn bị môi trường & chạy thử Local](#4-bước-a-chuẩn-bị-môi-trường--chạy-thử-local)
5. [Bước B: Thiết lập Supabase từ A–Z (`full-setup.sql` + Storage)](#5-bước-b-thiết-lập-supabase-từ-az-full-setupsql--storage)
6. [Bước C: Tài khoản Admin mặc định & Đổi mật khẩu](#6-bước-c-tài-khoản-admin-mặc-định--đổi-mật-khẩu)
7. [Bước D: Triển khai Production lên Render (Blueprint / `node index.js` / Docker)](#7-bước-d-triển-khai-production-lên-render-blueprint--node-indexjs--docker)
8. [Bước E: Hướng dẫn vận hành & Bảng tổng hợp nút tính năng Admin CMS](#8-bước-e-hướng-dẫn-vận-hành--bảng-tổng-hợp-nút-tính-năng-admin-cms)
9. [Kiểm thử chất lượng & Bảo mật](#9-kiểm-thử-chất-lượng--bảo-mật)

---

## 1. Tính năng & Mô hình vận hành v4

### 1.1. 4 Chế độ phân phối sản phẩm (`product_mode`)

Chủ shop linh hoạt thiết lập từng mặt hàng ngay trong `/admin/products`:

| Chế độ (`product_mode`) | Cần đăng nhập? | Trừ ví / Lưu lịch sử? | Cách hoạt động |
|---|---|---|---|
| **Key Trả phí Duyệt tay (`paid_manual`)** | **Bắt buộc** | Có (tạo đơn + trừ ví nguyên tử) | Khách chọn gói, có thể nhập ghi chú (`customer_note`), thanh toán qua ví. Đơn vào trạng thái `pending_approval`. Admin kiểm tra tại `/admin/orders`, nhập key hoặc ghi chú bàn giao (`admin_delivery_note`) để duyệt hoàn tất, hoặc bấm hoàn tiền về ví. |
| **Key Trả phí Tự động (`paid_auto`)** | **Bắt buộc** | Có (tạo đơn + trừ ví + rút key FIFO `SKIP LOCKED`) | Khách thanh toán bằng số dư ví, nhận ngay License Key khả dụng từ kho `product_keys` và xem trên hóa đơn `/orders/<mã-đơn>` (có ẩn/hiện key & xuất `.txt`). |
| **Miễn phí Vượt link (`free_link`)** | **Không cần** | **Không** | Khách xem trang `/store/[slug]`, đọc hướng dẫn (`free_instruction`), bấm sang link vượt/rút gọn do Admin cấu hình (`bypass_url`). Khi vượt link xong, link rút gọn trỏ về trang đích `/free/<slug>` để hiển thị `free_public_code` (trường này được ẩn khỏi `products_public`, chỉ trả qua RPC `get_free_destination_code` ở trang `/free/[slug]`). |
| **Miễn phí Nhận ngay (`free_direct`)** | **Không cần** | **Không** | Khách mở trang sản phẩm hoặc `/free/<slug>` và sao chép trực tiếp `free_public_code` mà không cần đăng nhập hay thanh toán. |

> **Nguyên tắc phân quyền khách miễn phí vs trả phí:** Khách lấy key miễn phí không bắt buộc đăng nhập và không ghi lịch sử mua hàng. Tài khoản chỉ bắt buộc khi khách nạp ví, mua sản phẩm trả phí, xem lịch sử đơn/ví hoặc đổi mật khẩu.

### 1.2. Nạp tiền ví: Chuyển khoản Duyệt tay & ZaloPay QR Tự động

- **Chuyển khoản Ngân hàng (Admin duyệt tay):**
  - Admin bật và cấu hình **Tên ngân hàng**, **Số tài khoản**, **Chủ tài khoản**, ảnh **Mã QR (`qr_image_url`)** và hướng dẫn trong `/admin/settings`.
  - Khách vào `/deposit` chọn tab chuyển khoản tay, nhập số tiền và tạo yêu cầu -> hệ thống sinh **Mã nội dung chuyển khoản (`transfer_note` dạng `HLOI XXXXXX`)**.
  - Admin kiểm tra biến động số dư thực tế, vào `/admin/transactions` đối chiếu mã `transfer_note` và bấm **Duyệt cộng tiền** (gọi RPC `admin_approve_manual_deposit`) hoặc **Từ chối** (`admin_reject_manual_deposit`).
- **ZaloPay OpenAPI v2 (Tự động 24/7):**
  - Tạo đơn nạp QR qua `ZALOPAY_ENDPOINT`, xác thực callback bằng HMAC `key2` (`crypto.timingSafeEqual`), phát hiện lệch số tiền (`AMOUNT_MISMATCH`), kèm Cron Job `/api/cron/reconcile-deposits` mỗi 5 phút gọi `/v2/query` cho các giao dịch ZaloPay còn `pending`.
  - Khách có thể tự hủy yêu cầu đang chờ qua RPC `cancel_my_pending_deposit`.
- **Sổ cái ví & Toàn vẹn dữ liệu:**
  - `wallet_transactions` là bảng **append-only** (trigger PostgreSQL chặn mọi lệnh `UPDATE` / `DELETE` kể cả `service_role`).
  - View `public.wallet_integrity` tự đối chiếu `profiles.balance` với tổng `wallet_transactions.amount` theo `seq` và báo cảnh báo ngay trên `/admin` nếu phát sinh sai lệch.

### 1.3. Trải nghiệm Storefront & Tùy biến toàn trang từ Admin

- **Admin Customizer trực tiếp (`/admin/appearance` & `/admin/settings`):**
  - 5 Theme Preset 1-click + Live Mini-Preview + tùy chỉnh 5 màu hex CSS (`--bg-primary`, `--bg-secondary`, `--accent-primary`, `--accent-secondary`, `--text-primary`).
  - Logo thương hiệu (upload lên bucket `public-media`), Tên/Tagline, Thanh thông báo đầu trang (`AnnouncementBar`), **Thông báo tổng toàn cửa hàng (`GlobalBroadcastModal` với 3 mức `info` / `promo` / `warning`, hỗ trợ Markdown và nút CTA)**, Hero Split + Character Showcase 3 slot + ẩn/hiện 8 phân khu trang chủ + FAQ (`faq_items`) + Nhạc nền (`MusicWidget`).
  - Cấu hình link **Discord**, **Zalo**, **TikTok**, **Telegram**, **Facebook**, **YouTube**, **Email**:
    - Xuất hiện trong Footer, trang `/support`, và **thanh nút nổi góc phải bên dưới (`FloatingSocialDock` — luôn cố định ở góc phải dưới màn hình cho nút rút gọn tham gia Discord, Zalo, TikTok)**.
- **Khu vực thành viên (`/account`, `/deposit`, `/orders`, `/transactions`):**
  - Đổi mật khẩu trực tiếp tại `/account` (`ChangePasswordForm`), xem lịch sử đơn hàng & xuất hóa đơn `.txt` tại `/orders/[code]`, kiểm tra biến động số dư tại `/transactions`.

---

## 2. Ràng buộc thực tế & Pháp lý khi chạy thương mại (BẮT BUỘC ĐỌC)

1. **Hạ tầng tối thiểu (không dùng gói Free cho production):**
   - **Render:** Tối thiểu **Render Starter** (always-on, không sleep). Gói Free tự ngủ sau 15 phút không truy cập sẽ khiến webhook callback ZaloPay timeout hoặc gián đoạn trải nghiệm khách.
   - **Supabase:** Khuyến nghị **Supabase Pro** để có sao lưu tự động **PITR / Daily Backup** và tránh project tự tạm dừng sau 7 ngày không có request.
   - **SMTP riêng:** SMTP mặc định của Supabase bị giới hạn rất ít email/giờ. Bắt buộc cấu hình Custom SMTP (**Resend**, **Brevo**, **Postmark** hoặc **Amazon SES**) trong Supabase Auth trước khi mở đăng ký rộng rãi.
   - **Cloudflare Turnstile & Upstash Redis:** Bật Turnstile chống bot đăng ký/đăng nhập; cấu hình Upstash Redis nếu lưu lượng lớn (nếu để trống Upstash, `rate-limit.ts` tự fallback sang Postgres `public.rate_limits`).
2. **ZaloPay Merchant:**
   - Môi trường Production (`https://openapi.zalopay.vn/v2`) yêu cầu hồ sơ **Doanh nghiệp / Hộ kinh doanh (HKD)** và phải qua khâu duyệt ngành hàng của ZaloPay.
   - Trong lúc chưa có ZaloPay Production, bạn vẫn vận hành thương mại ngay bằng kênh **Chuyển khoản Ngân hàng (Admin duyệt tay)** có sẵn trong `/admin/settings` và `/admin/transactions`, hoặc mở rộng `PaymentProvider` (`src/lib/payments/types.ts`) để đấu nối VietQR/SePay/Casso.
3. **Bản quyền tài nguyên (Ảnh nhân vật & Nhạc nền):**
   - Mã nguồn **KHÔNG** đính kèm ảnh nhân vật bản quyền hay file nhạc thương mại nào; mặc định sử dụng SVG vector đa lớp tự vẽ. Chủ shop tự upload media qua `/admin/appearance` và tự chịu hoàn toàn trách nhiệm bản quyền với nội dung tải lên.
4. **Pháp lý Việt Nam:**
   - Chủ shop chịu trách nhiệm thực hiện thủ tục **thông báo website TMĐT bán hàng** với Bộ Công Thương ([online.gov.vn](https://online.gov.vn)) trước khi mở bán chính thức.
   - Hoàn thiện đầy đủ **Điều khoản (`/terms`)**, **Chính sách bảo mật theo Nghị định 13/2023/NĐ-CP (`/privacy`)** và **Chính sách hoàn tiền (`/refund-policy`)** trong `/admin/settings`.
   - Ẩn hoặc xóa các sản phẩm/danh mục gắn nhãn `[Sample]` (`is_demo = true`) trước khi chạy quảng cáo thật.

---

## 3. Cấu trúc thư mục & Tuyến trang chính

- `src/app/(store)/` — Giao diện công khai: `/` (Trang chủ), `/store` (Cửa hàng 2 cột lọc theo Trả phí & Dịch vụ / Dịch vụ SLA / Key Free & khoảng giá), `/store/[slug]` (Chi tiết sản phẩm, biến thể, Flash Sale, Giá sỉ, Inline Auth, VietQR 1 bước, Form dịch vụ), `/cart` (Giỏ hàng đa sản phẩm & áp mã giảm giá), `/status` (Bảng trạng thái hoạt động & Loader), `/free/[slug]` (Trang đích nhận mã miễn phí/sau vượt link, không lưu lịch sử), `/support`, `/terms`, `/privacy`, `/refund-policy`.
- `src/app/(auth)/` — `/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/callback`.
- `src/app/(member)/` — Khu vực bắt buộc đăng nhập: `/library` (Kho sản phẩm đã mua tập trung & tách trường tài khoản), `/account` (Hồ sơ & đổi mật khẩu), `/deposit` (Nạp tiền ZaloPay QR, VietQR ngân hàng tự động & Rút tiền về ngân hàng), `/orders` & `/orders/[code]` (Lịch sử mua, hóa đơn key & tự hủy đơn quá hạn SLA), `/tickets` & `/tickets/[id]` (Phiếu hỗ trợ/bảo hành), `/transactions` (Lịch sử nạp/rút & sổ cái ví).
- `src/app/admin/` — Khu vực Quản trị CMS & Vận hành: `/admin` (KPI Doanh thu/Lợi nhuận ròng & kiểm tra `wallet_integrity`), `/admin/appearance`, `/admin/settings` (Cấu hình shop, VietQR, Bot cảnh báo Telegram/Discord, Giờ làm việc & Social Proof), `/admin/products` (5 chế độ sản phẩm gồm `service`, giá vốn nội bộ, giá sỉ, Flash Sale, Đặt trước & nhập key hàng loạt), `/admin/coupons` (Mã giảm giá), `/admin/tickets` (Xử lý ticket khách), `/admin/orders` (Khóa xử lý `in_progress`, duyệt tay / hoàn tiền), `/admin/transactions` (Duyệt nạp ngân hàng / Giải ngân Yêu cầu rút tiền VietQR / Đối soát ZaloPay / Audit Log), `/admin/users` (RBAC).
- `src/app/api/` — `/api/health`, `/api/catalog/search`, `/api/payments/bank-webhook`, `/api/payments/zalopay/callback`, `/api/cron/reconcile-deposits`.
- `index.js` & `package.json` — Root entrypoint chuẩn cho Render Web Service (`node index.js`, tự nhận `PORT` / mặc định `10000`, tự build nếu thiếu `.next/BUILD_ID`).
- `supabase/migrations/` — **11 file migration SQL** (`0001` → `0011`) + file gộp sẵn [`supabase/full-setup.sql`](./supabase/full-setup.sql) + [`supabase/seed.sql`](./supabase/seed.sql).
- `scripts/` — `build-supabase-bundle.mjs`, `bootstrap-admin.mjs`, `check-secrets.mjs`, `trigger-reconcile.mjs`.

---

## 4. Bước A: Chuẩn bị môi trường & chạy thử Local

**Yêu cầu máy cá nhân:** Node.js `>= 22.0.0` (khuyến nghị Node 24 LTS) và Git.

1. **Clone mã nguồn và cài đặt thư viện:**
   ```powershell
   git clone https://github.com/kietpro352010/HloiModz.git
   Set-Location HloiModz
   $env:CI="true"
   npm.cmd install
   ```
2. **Tạo file `.env.local` từ mẫu [`.env.example`](./.env.example):**
   ```powershell
   Copy-Item .env.example .env.local
   ```
   - Khi mới xem thử giao diện công khai chưa nối Supabase, app vẫn khởi động bình thường với dữ liệu mặc định an toàn.
   - Để dùng đăng nhập bằng Username, tạo tài khoản, nạp tiền, mua hàng, lưu Admin CMS ở local: điền `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, và `SUPABASE_SERVICE_ROLE_KEY` vào `.env.local` (**tuyệt đối không commit `.env.local`**).
3. **Chạy development server:**
   ```powershell
   npm.cmd run dev
   ```
   Mở `http://localhost:3000`.

---

## 5. Bước B: Thiết lập Supabase từ A–Z (`full-setup.sql` + Storage)

1. Vào [Supabase Dashboard](https://supabase.com/dashboard) → **New project**, đặt mật khẩu Database mạnh và chọn Region gần Việt Nam nhất (như Singapore).
2. **Chạy SQL khởi tạo schema (1 lần duy nhất):**
   - *(Khuyến nghị cập nhật bundle nếu vừa thêm migration)*: `npm.cmd run db:bundle`
   - Vào **SQL Editor → New query**, sao chép toàn bộ [`supabase/full-setup.sql`](./supabase/full-setup.sql) dán vào và nhấn **Run**.
   - File này tạo đủ **19 bảng**, cột `username` duy nhất không trùng, views (`products_public`, `wallet_integrity`), **RLS 100% bảng**, bảo mật cột bí mật (`cost_price`, `free_public_code`, `download_url`, `admin_private_settings`), **2 bucket Storage** (`public-media`, `music`) và các hàm **RPC nguyên tử**.
3. **(Tùy chọn) Nạp dữ liệu mẫu kiểm thử:**
   - Mở một Query mới trong SQL Editor, dán [`supabase/seed.sql`](./supabase/seed.sql) và nhấn **Run** (sinh cấu hình `site_settings` mặc định + 2 sản phẩm `[Sample]` đánh dấu `is_demo = true`). **Xóa hoặc ẩn hàng mẫu trước khi bán thật.**
4. **Cấu hình Authentication (Không cần Gmail / Không cần SMTP):**
   - **Authentication → Providers → Email:** Bật **Enable Email provider** (mặc định đã bật). Do đăng ký tài khoản sử dụng `service_role` với `email_confirm: true` qua Tên đăng nhập duy nhất, **không cần cài đặt Custom SMTP hay xác nhận Gmail**.
   - **Authentication → URL Configuration:** Đặt **Site URL** là link web Render hoặc domain riêng (ví dụ `https://hloimodz.onrender.com`).
   - *(Tùy chọn chống bot)*: **Authentication → Bot and Abuse Protection** → bật **Cloudflare Turnstile**.
5. **Lấy bộ 3 khóa API tại Project Settings → API (BẮT BUỘC cho Render):**
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` `public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` `secret` key → `SUPABASE_SERVICE_ROLE_KEY` *(chỉ đặt phía server, KHÔNG gắn `NEXT_PUBLIC_`; bắt buộc để tạo tài khoản bằng Tên đăng nhập và tự khởi tạo tài khoản `admin` mặc định)*.

---

## 6. Bước C: Tài khoản Admin mặc định & Đổi mật khẩu

- **Tài khoản Admin mặc định khi đăng nhập lần đầu:**
  - **Tên đăng nhập:** `admin`
  - **Mật khẩu ban đầu:** `@Admin123`
- **Cơ chế an toàn:**
  1. Ở lần đăng nhập đầu tiên bằng `admin` / `@Admin123` khi trong `public.profiles` chưa có tài khoản `admin`, hệ thống tự động tạo tài khoản hệ thống (`admin@users.hloimods.local`) và gọi RPC `bootstrap_default_admin_account` cấp quyền `admin`.
  2. **Đổi mật khẩu Admin ngay sau lần đăng nhập đầu tiên:** bấm nút **Đổi MK** trên thanh Admin header (hoặc vào **`/account#change-password`** / **`/admin/users`**) để đổi sang mật khẩu riêng. Một khi tài khoản `admin` đã tồn tại, `@Admin123` sẽ không còn ghi đè hay hoạt động lại nữa.
  3. Tên đăng nhập `admin` được khóa không cho khách đăng ký trùng ở trang `/register`.
- **Cách chạy thủ công qua CLI (nếu muốn tạo/cấp quyền qua terminal):**
  ```powershell
  npm.cmd run bootstrap:admin
  ```
  Hoặc chỉ định tên đăng nhập & mật khẩu riêng: `npm.cmd run bootstrap:admin -- ten_admin "MatKhauMoi>=8KyTu"`.

---

## 7. Bước D: Triển khai Production lên Render (Blueprint / `node index.js` / Docker)

### Cách 1: Render Blueprint với [`render.yaml`](./render.yaml) (Khuyến nghị)

1. Push repo lên GitHub (nên để Private nếu vận hành thương mại riêng).
2. Vào [Render Dashboard](https://dashboard.render.com/) → **New + → Blueprint** → chọn repository `HloiModz`.
3. Render tự tạo 2 dịch vụ:
   - **`hloi-mods-web`** (Web Service Node 24, plan `starter`, Build `npm ci && npm run build`, Start `npm run start`, healthcheck `/api/health`).
   - **`hloi-mods-reconcile-deposits`** (Cron Job chạy `*/5 * * * *` gọi `node scripts/trigger-reconcile.mjs`, tự sinh & đồng bộ `CRON_SECRET`).
4. Vào phần **Environment** của **`hloi-mods-web`** điền các biến từ [`.env.example`](./.env.example):
   - **Chỉ 3 biến BẮT BUỘC để web + đăng nhập Username + Admin mặc định hoạt động:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
   - **Khuyến nghị thêm:** `NEXT_PUBLIC_SITE_URL=https://<domain-render-cua-ban>` (cho SEO/sitemap).
   - **ZaloPay v2 (tùy chọn — bỏ trống nếu dùng VietQR / Ngân hàng tự động):** `ZALOPAY_APP_ID`, `ZALOPAY_KEY1`, `ZALOPAY_KEY2`, `ZALOPAY_ENDPOINT`, `ZALOPAY_CALLBACK_URL=https://<domain-cua-ban>/api/payments/zalopay/callback`.
   - **Ngân hàng tự động SePay / Casso (tùy chọn, khuyến nghị):** đặt `BANK_WEBHOOK_SECRET` (>= 8 ký tự), lấy Endpoint URL `/api/payments/bank-webhook` ngay trong `/admin/settings`.
   - **Cron & Bảo mật (tùy chọn):** `APP_URL`, `CRON_SECRET`, Turnstile (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`), Upstash Redis.
5. **Quan trọng với biến `NEXT_PUBLIC_*`:** Next.js nhúng cứng giá trị `NEXT_PUBLIC_*` vào client bundle tại lúc build. Sau khi thêm hoặc đổi bất kỳ biến `NEXT_PUBLIC_*` nào, chạy **Manual Deploy → Clear build cache & deploy**.
6. Kiểm tra sức khỏe dịch vụ: mở `https://<domain-cua-ban>/api/health` trả HTTP `200`, `"status": "ok"`, `"supabaseConfigured": true`.

### Cách 2: Tạo Web Service thủ công trên Render (`node index.js`)

Nếu bạn nhấn **New + → Web Service** (chế độ tạo thủ công không qua `render.yaml`) và Render mặc định chạy **`node index.js`**:
- Repo đã tích hợp sẵn file [`index.js`](./index.js) ở thư mục gốc (`"main": "index.js"` trong `package.json`).
- **Build Command khuyến nghị:** `npm ci && npm run build` (hoặc kể cả nếu để mặc định `npm install` mà chưa có thư mục `.next/BUILD_ID`, `index.js` sẽ **tự động chạy `next build`** trước khi bật server).
- **Start Command:** `node index.js` hoặc `npm run start` (`index.js` tự đọc biến `PORT` của Render hoặc fallback `10000` và lắng nghe `0.0.0.0`).
- **Health Check Path:** `/api/health`.

### Cách 3: Docker Container ([`Dockerfile`](./Dockerfile) — tối ưu Render Free 512 MB RAM / 5 GB băng thông)

- Repo đi kèm `Dockerfile` multi-stage chạy bằng `node:24-alpine` với user non-root `nextjs`, cổng `10000`, khởi chạy qua [`index.js`](./index.js) với `--max-old-space-size=384`, `UV_THREADPOOL_SIZE=4`, `RAYON_NUM_THREADS=2` và `experimental.cpus: 2`. Khi build image, nhớ nhập `NEXT_PUBLIC_SUPABASE_URL` đúng định dạng `https://<project-id>.supabase.co` (nếu thiếu/sai tạm thời, hệ thống vẫn không sập build và kiểm tra nhanh qua `/api/health` → `"supabaseUrlValid"`).
- Tối ưu **5 GB/tháng** Render & Supabase Free + **Chống khựng lag (v4.5)**:
  - Băng thông & Ảnh: tắt `/_next/image` proxy trên Render (`images.unoptimized: true`), nén ảnh upload thành WebP ngay trên trình duyệt Admin kèm `cacheControl: "31536000"` (`1` năm), cache Server `site_settings`/`music_tracks` theo `days` và `catalog` theo `hours` với `PRODUCT_CARD_SELECT`.
  - Tốc độ điều hướng & Tương tác (INP / Smooth UX): bỏ `<Suspense fallback={<Loading />}>` bọc toàn trang Storefront bằng `getOptionalAuthContextFast()` (`sb-*` cookie check 0ms cho khách vãng lai + `desktopAuthSlot`/`mobileAuthSlot` stream độc lập), song song hóa truy vấn `Promise.all` và gộp count+list 1-query ở trang Thành viên & Admin, dùng `PageSectionSkeleton` ổn định bố cục, `{ scroll: false }` + `AdminNav` optimistic tab highlight, cô lập render các phân khu form Admin CMS bằng `useMemo`/`useCallback`, `.cv-section` (`content-visibility: auto`) dưới màn hình đầu và bỏ `backdrop-blur-md` chồng lớp trên các widget phụ.

---

## 8. Bước E: Hướng dẫn vận hành & Bảng tổng hợp nút tính năng Admin CMS

Sau khi đăng nhập bằng tài khoản `admin` (hoặc `staff` được cấp quyền), bạn thấy nút **Quản trị** trên Header, nút **Đổi MK** ngay trên thanh Admin header, thanh nổi **Admin Mode** góc dưới trái màn hình (`AdminQuickBar`), và **8 thẻ lối tắt nhanh** ngay trên `/admin`:

### Bảng tổng hợp tính năng Admin từ A–Z (Tùy biến gần như toàn bộ trang web)

| Nhu cầu quản trị | Đường dẫn CMS | Nút & Công cụ có sẵn |
|---|---|---|
| **Logo, Favicon, Ảnh OpenGraph MXH, Chân trang & Bảo trì** | `/admin/settings` | Upload ảnh **Logo**, **Favicon** (`favicon_url`), **Ảnh chia sẻ MXH OpenGraph** (`og_image_url`) lên `public-media`; chỉnh Tên/Tagline, Hạn mức nạp, Bật/Tắt bảo trì; tùy chỉnh **Chân trang (`footer`)** gồm dòng bản quyền, ghi chú tuân thủ & tối đa 6 **liên kết chân trang**; sửa Markdown Điều khoản / Bảo mật / Hoàn tiền |
| **Ngân hàng tự động (SePay / Casso) & VietQR** | `/admin/settings` | Bật/Tắt kênh ngân hàng, chọn **Mã ngân hàng VietQR** (`bank_code`, tự động nhận diện từ tên) để tạo **QR động tự điền sẵn số tiền & nội dung `HLOI XXXXXX`** trên `/deposit`; xem trạng thái **Ngân hàng tự động (SePay / Casso Webhook)** và nút **Copy URL** `/api/payments/bank-webhook` |
| **Bảng màu, Banner Hero, Chip nổi bật & Showcase (Gojo/Sukuna/Leon)** | `/admin/appearance` | Thanh **Quick-Jump & Lưu ngay** dính đầu trang; chọn 5 Theme Preset + Hex color + Live Mini-Preview; sửa Badge / Tiêu đề / Mô tả / 2 nút CTA Hero; đổi chế độ **Khung bên phải Hero** (`live_preview` / Upload **Banner quảng bá** / Ẩn); chỉnh **Chip nổi bật** (tối đa 4); upload ảnh/video/Lottie + **Xem trước, phụ đề & link bấm** cho 3 slot; quản lý FAQ & Nhạc nền |
| **Văn bản toàn Storefront, Menu Header, Khối Ưu điểm, Quy trình & CTA cuối** | `/admin/appearance#storefront-copy` | Thêm tối đa 4 **Menu Header** tùy chỉnh (`custom_nav_links`); tùy biến 1–4 thẻ **Ưu điểm**, **Quy trình 3–4 bước**, tiêu đề Showcase / Sản phẩm nổi bật / Kho Key Free / Sản phẩm mới / Đánh giá / FAQ / Trang Cửa hàng `/store`, **Băng rôn CTA cuối trang** (`bottom_cta`), bật/tắt 12 công tắc hiển thị (kể cả hiệu ứng hạt Neon & nút nổi MXH) và nút **Khôi phục văn bản mặc định** |
| **Link Zalo, TikTok, Discord & Nút nổi góc phải** | `/admin/appearance#social-support` | Nhập Discord / Zalo / TikTok (có nhãn `Nút nổi góc phải` + nút **`Mở thử`** kiểm tra link trực tiếp), Telegram, Facebook, YouTube, Email & Markdown `/support`; tự cập nhật [`FloatingSocialDock`](./src/components/shared/FloatingSocialDock.tsx), Footer và `/support` |
| **Thông báo tổng toàn shop (Global Broadcast)** | `/admin/appearance#global-broadcast` | Bật/Tắt hộp thông báo nổi toàn cửa hàng, chọn mức `info`/`promo`/`warning`, nội dung Markdown & nút CTA |
| **Sản phẩm, Kho Key, Ảnh & Link Vượt Link** | `/admin/products` | Lọc theo **4 loại mặt hàng**, thêm/sửa sản phẩm với upload Thumbnail & **Gallery có xem trước + xóa từng ảnh**; bật/tắt **Ẩn / Hiện 1-click** ngay trên bảng; tạo & sao chép **Link Đích `/free/<slug>`** + nút **Mở vượt link** cho sản phẩm `free_link`; nhập kho key hàng loạt kèm **đếm key hợp lệ + nút Lọc trùng & dòng trống**; quản lý Đánh giá |
| **Quản lý Đơn hàng & Duyệt Key Tay** | `/admin/orders` | Tabs lọc nhanh trạng thái; tìm kiếm theo **Mã đơn / Tên đăng nhập / Ghi chú**; nút **Sao chép mã đơn** & **Xuất CSV**; **Duyệt & Giao Key** (dán key hoặc rút tự động từ kho); **Hoàn tiền về ví** |
| **Quản lý User, Đổi MK, Khóa TK, Cộng/Trừ Ví & Phân quyền** | `/admin/users` | Tìm theo tên đăng nhập/tên hiển thị; lối tắt xem nhanh **Đơn hàng** & **Giao dịch** của user đó; nút **Đổi MK** (Admin cấp lại mật khẩu mới cho user hoặc chính Admin); **Khóa / Mở khóa**; modal **Điều chỉnh số dư ví** có nút chọn nhanh `+20.000` → `+500.000` / `-50.000`; phân 9 quyền cho `staff` |
| **Duyệt Nạp Chuyển khoản & Sổ cái / Audit** | `/admin/transactions` | Đối chiếu mã `transfer_note` (`HLOI XXXXXX`), **Duyệt cộng tiền** / **Từ chối**, đối soát ZaloPay thủ công, xem sổ cái bất biến `wallet_transactions` & `admin_audit_logs`, kèm **Xuất CSV** |

- Theo dõi khung **Toàn vẹn Sổ cái Ví (`wallet_integrity`)** trên `/admin` và duy trì **PITR / Daily Backups** trên Supabase Pro khi chạy thương mại thật.

---

## 9. Kiểm thử chất lượng & Bảo mật

Chạy toàn bộ bộ kiểm thử trên Windows PowerShell 5.1 (không dùng các tool khác yêu cầu Docker):

```powershell
$env:CI="true"
npm.cmd run db:bundle
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
npm.cmd run check:secrets
npx.cmd playwright test
```

> Lưu ý: Tắt dev server (`npm.cmd run dev`) trước khi chạy `npm.cmd run build` và `npx.cmd playwright test` trên Windows để tránh khóa thư mục `.next` và đụng cổng `3000`.

### Trạng thái kiểm thử cục bộ (Bản v7.0 mới nhất)

| Lệnh (`$env:CI="true"`) | Kết quả | Chi tiết thực tế |
|---|---|---|
| `npm.cmd run db:bundle` | PASS (exit code 0) | Đã gộp 11 file migration (`0001` → `0011`) vào `supabase/full-setup.sql` |
| `npm.cmd run typecheck` | PASS (exit code 0) | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`), 0 lỗi |
| `npm.cmd run lint` | PASS (exit code 0) | `eslint`, 0 lỗi / 0 cảnh báo |
| `npm.cmd run test` | PASS (exit code 0) | **16 test files, 138/138 tests passed** (`v7-mini-store-suite.test.tsx`, `v6-commercial-suite.test.tsx`, `v5-2-auto-bank-and-ux.test.tsx`, `v5-1-upgrades.test.tsx`, `v5-commercial-layout.test.ts`, `v4-5-performance.test.ts`, PGlite WASM & concurrency race) |
| `npm.cmd run build` | PASS (exit code 0) | `next build` chuẩn (Next.js 16.4.6, Partial Prerender + Cache Components, `cpus: 2`), **44 routes** |
| `npm.cmd run check:secrets` | PASS (exit code 0) | `[check-secrets] Clean (64 files scanned in .next/static).` |
| `npx.cmd playwright test` | PASS (exit code 0) | **18/18 E2E tests passed** tại viewport `375x812` & `1440x900` |
| Quét `TODO` / `FIXME` & Cô lập bundle | PASS | `TODO_FIXME_COUNT=0`, `RECHARTS_IN_STORE=0`, `ADMIN_PW_IN_STATIC=0` |

**Chưa kiểm chứng (`NOT RUN` ở môi trường offline hiện tại):**
- `supabase db reset` / `supabase test db` trên Docker Desktop (máy dev chưa cài Docker; logic SQL/RLS/RPC `0001` → `0011` đã kiểm chứng qua PGlite WASM).
- Giao dịch live tới Supabase Auth/Storage cloud, SePay/Casso webhook thật, Telegram/Discord Bot thật, ZaloPay Sandbox/Production thật, Cloudflare Turnstile thật và Lighthouse trên URL Render thật.
