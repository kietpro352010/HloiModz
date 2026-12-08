# HLoi Mods — Nền Tảng Thương Mại License Key, Mod/Loader & Dịch Vụ Số (v14.0)

> **HLoi Mods v14.0** là nền tảng cửa hàng số chuyên nghiệp cho **License Key tự động FIFO, phần mềm/mod cố định, dịch vụ kỹ thuật có cam kết SLA và kho tài nguyên miễn phí**, xây dựng trên **Next.js 16.4.6** (`output: "standalone"`, App Router, Cache Components, `src/proxy.ts`, **52 routes**), **React 19**, **TypeScript strict**, **Tailwind CSS v4**, **`@animate-ui/react` + `motion`**, **Supabase PostgreSQL** (**25 migrations** `0001` → `0025`, **20 bảng cơ sở (`100%` RLS)** + **2 views (`security_invoker = true`)**, **74 hàm SQL (`68` `SECURITY DEFINER` khóa cứng `SET search_path = ''`, `21` triggers)**, **`57/57` RLS policies dùng `(SELECT ...)` `InitPlan`**, **`37/37` FK leading B-Tree indexes**, cô lập đặc quyền cấp cột PostgreSQL) kết hợp **VietQR DB-First (`HLM` + 9 số + Stepper 3 bước + 3 nút Quick-Copy + Thẻ ảnh `.PNG` chuẩn NAPAS 247 EMVCo) / SePay / Casso / ZaloPay OpenAPI v2**, két lưu trữ riêng **`private-vault`**, **PIN khôi phục mật khẩu 6 số (`scrypt` + `signOut("global")`)**, **API kích hoạt Key & khóa thiết bị HWID (`hmac256:` + chu kỳ tự đặt lại 7 ngày)** và cấu hình tối ưu cho cả **Supabase Free (`500MB` DB / `1GB` Storage / `5GB` Egress)** lẫn **Render (`512MB` RAM — đỉnh RSS dưới tải chỉ `~193MB < 384MB`)**.

- Hướng dẫn triển khai từng bước lên Supabase & Render: [`DEPLOY_RENDER_SUPABASE.md`](./DEPLOY_RENDER_SUPABASE.md)
- Sơ đồ kiến trúc C4 (`Context`, `Container`, `Deployment`, `Dynamic`): [`docs/architecture/c4-v12.md`](./docs/architecture/c4-v12.md)
- Hồ sơ Quyết định Kiến trúc (`ADR-001` → `ADR-006`): [`docs/decisions/`](./docs/decisions/)

---

## Mục lục

1. [Kiến trúc & Năng lực Thương mại Cốt lõi v14.0](#1-kiến-trúc--năng-lực-thương-mại-cốt-lõi-v140)
2. [Ràng buộc Thực tế, Ngân sách Free-Tier & Pháp lý (BẮT BUỘC ĐỌC)](#2-ràng-buộc-thực-tế-ngân-sách-free-tier--pháp-lý-bắt-buộc-đọc)
3. [Cấu trúc Thư mục & Tuyến trang Chính](#3-cấu-trúc-thư-mục--tuyến-trang-chính)
4. [Bước A: Chuẩn bị Môi trường & Chạy thử Local](#4-bước-a-chuẩn-bị-môi-trường--chạy-thử-local)
5. [Bước B: Thiết lập Supabase từ A–Z (`full-setup.sql` + 3 Buckets)](#5-bước-b-thiết-lập-supabase-từ-az-full-setupsql--3-buckets)
6. [Bước C: Khởi tạo Tài khoản Admin Đầu tiên & Bảo mật 2 Lớp](#6-bước-c-khởi-tạo-tài-khoản-admin-đầu-tiên--bảo-mật-2-lớp)
7. [Bước D: Triển khai Production lên Render (Blueprint / Standalone / Docker)](#7-bước-d-triển-khai-production-lên-render-blueprint--standalone--docker)
8. [Bước E: Cổng API Kích hoạt License & Khóa Thiết bị HWID (`/api/v1/license/verify`)](#8-bước-e-cổng-api-kích-hoạt-license--khóa-thiết-bị-hwid-apiv1licenseverify)
9. [Bước F: Bảng Tổng hợp Vận hành Admin Studio v14.0](#9-bước-f-bảng-tổng-hợp-vận-hành-admin-studio-v140)
10. [Kiểm thử Chất lượng, Bảo mật & Nhật ký Phiên bản](#10-kiểm-thử-chất-lượng-bảo-mật--nhật-ký-phiên-bản)

---

## 1. Kiến trúc & Năng lực Thương mại Cốt lõi v14.0

### 1.1. 5 Chế độ Phân phối Sản phẩm (`product_mode`) & Khóa Giá `expectedTotalAmount`

| Chế độ (`product_mode`) | Cơ chế xuất hàng & Tồn kho | Đặc điểm Nghiệp vụ v14.0 |
| :--- | :--- | :--- |
| **Tự động Kho Key (`paid_auto` · `key_pool`)** | Rút tuần tự **FIFO** (`ORDER BY created_at ASC, seq ASC, id ASC FOR UPDATE SKIP LOCKED`) | Giao tức thì 24/7, hỗ trợ **Đặt trước (`allow_preorder`)** khi hết key, **Đổi key bảo hành 1-chạm** và gắn khóa thiết bị **HWID (`hmac256:`)**. |
| **Tự động Cố định (`paid_auto` · `fixed`)** | Bàn giao nguyên tử ngay trong transaction SQL (`status = 'completed'`) | Dùng cho bản tải Loader/Mod dùng chung hoặc gói hướng dẫn cố định, hỗ trợ giới hạn suất bán hữu hạn (`stock_limit`) hoặc không giới hạn. |
| **Duyệt tay Đa phương tiện (`paid_manual`)** | Đơn vào `pending_approval` -> Admin/Staff bàn giao qua `delivery-payload.ts` | Hỗ trợ văn bản, tài khoản `user\|pass\|2fa`, tối đa 6–8 ảnh nén WebP và 4 tệp đính kèm (`<= 4MB`) lưu kín trong `private-vault`. |
| **Dịch vụ Theo yêu cầu (`service`)** | Biểu mẫu động `service_fields` + đồng hồ cam kết **SLA (`sla_hours`)** | Nếu quá hạn SLA mà nhân viên chưa bấm **Nhận xử lý (`in_progress`)**, khách được **Tự hủy hoàn ví 100%** và tự khôi phục `stock_limit`. |
| **Miễn phí (`free_link` / `free_direct`)** | Không cần đăng nhập, không trừ ví (`/store?mode=free`; `/free/:slug` tự chuyển hướng `308` sang `/store/:slug`) | Vượt link rút gọn hoặc nhận mã trực tiếp để thu hút lưu lượng tự nhiên (SEO/Community). |

- **Chống trượt giá TOCTOU (`PRICE_CHANGED`):** Mọi thao tác mua lẻ (`purchase_product`) và giỏ hàng (`checkout_cart`) đều đối chiếu `p_expected_total_amount` ngay trong PostgreSQL, bảo vệ khách khi Flash Sale vừa chạm `00:00:00`.

### 1.2. Sổ Cái Kép (`balance` / `bonus_balance`), VietQR DB-First & Tự Mua Ngay (`checkout_intent`)

- **Sổ cái 2 ngăn bất biến (`wallet_transactions` append-only + `wallet_integrity`):**
  - Tách bạch số dư tổng (`profiles.balance`), **tiền thưởng khuyến mãi (`profiles.bonus_balance`)** và cờ tường minh `wallet_transactions.is_bonus` theo chuẩn mệnh giá chẵn **`10.000 ₫`**.
  - Khi thanh toán đơn hàng, hệ thống ưu tiên khấu trừ `bonus_balance` trước rồi mới trừ tiền thật (`orders.cash_paid` / `orders.bonus_paid`); khi hoàn tiền (`admin_refund_order`), hoàn trả chính xác về từng ngăn; khi Admin điều chỉnh trừ ví (`admin_adjust_balance`), kiểm tra cô lập từng ngăn (`INSUFFICIENT_BONUS_BALANCE` vs `INSUFFICIENT_CASH_BALANCE`).
  - Khi rút tiền (`create_withdrawal_request`), khóa `O(1)` (`GREATEST(0, balance - bonus_balance)` dưới `FOR UPDATE`) chỉ cho phép rút từ dòng tiền nạp thật còn lại.
- **VietQR DB-First (`HLM` + 9 chữ số CSPRNG), Thẻ Ảnh `.PNG` EMVCo & Inline Auto-Fulfill (`DirectQrCheckoutBox`):**
  - Mã nạp dạng `HLM123456789` được ghi nhận vào bảng `deposits` (`status = 'pending'`, hỗ trợ thay thế nguyên tử `p_replace_deposit_id`) **trước khi hiển thị mã QR**, kèm nút **Tải thẻ ảnh biên lai VietQR `.PNG`** vẽ cục bộ chuẩn **NAPAS 247 EMVCo TLV + CRC16 `0x1021`** để khách dùng 1 điện thoại quét trực tiếp từ Thư viện ảnh.
  - Khi thiếu số dư ví ngay tại `PurchaseModal` hoặc `/cart`, hệ thống tự làm tròn phần thiếu lên bội số `10.000 ₫` gần nhất và gắn kèm `checkout_intent` (TTL `2 giờ`): ngay khi tiền nạp được cộng trong thời hạn, đơn hàng được tự động giữ key FIFO và hoàn tất trong savepoint an toàn (nếu quá `2 giờ` hoặc vừa hết hàng, tiền vẫn nằm nguyên 100% trong Ví khách).
  - Mọi biến động ngân hàng chuyển trễ, lệch tiền hoặc quên ghi mã đều được giữ lại trong **Hộp thư Đối soát Treo (`unmatched_bank_transfers`)** kèm cảnh báo Telegram/Discord để Admin khớp lệnh 1-chạm.

### 1.3. Két Lưu Trữ Đôi (`public-media` vs `private-vault`) & Hậu Mãi Thông Minh

- **`public-media` (`public = true`):** Chỉ lưu ảnh sản phẩm WebP, banner Showcase, logo thương hiệu với RLS cô lập chặt theo prefix thư mục (`products/`, `hero/`, `branding/`, `bank-qr/` chỉ dành cho Owner Admin). Thao tác tải lên từ trình quản trị đi qua **Signed Upload URL kiểm tra RBAC phía server** (`createAdminPublicMediaSignedUploadAction`) kết hợp lazy-load `@supabase/supabase-js` (`uploadFileViaSignedToken`, cắt `-242 KB` khỏi bundle quản trị).
- **`private-vault` (`public = false`):** Lưu toàn bộ tệp bàn giao trả phí (`deliveries/*`) và ảnh bằng chứng Ticket (`tickets/*`). Hệ thống chỉ cấp **Signed URL ngắn hạn** (ký gom lô `1` RTT qua `signPrivateVaultBatchUrls`) kèm `Content-Disposition: attachment` cho đúng chủ đơn khi `order.status === 'completed'`. Khi đơn bị hoàn tiền (`refunded`), nội dung `admin_delivery_note` được lưu vết vào `admin_audit_logs` rồi xóa trắng khỏi đơn hàng.
- **Bảo mật Tài khoản, Cookie Phiên & Hậu mãi 1-Chạm:** Cookie phiên chuẩn `HttpOnly: true`, `SameSite=Lax`, trần `Max-Age <= 30 ngày` và tự động xóa sạch cookie `sb-*` ngay khi tài khoản bị khóa; khách hàng tự đặt lại mật khẩu tức thì bằng **Mã PIN khôi phục 6 số (`scrypt` + `signOut("global")`)** không cần SMTP; bộ sinh mã **2FA TOTP 6 số trực tiếp trên trình duyệt** (`0KB` thư viện ngoài qua Web Crypto); **Máy tính giá sỉ 1-chạm** đồng bộ số lượng & tiền tiết kiệm `₫/%`; **Thanh tiến trình 3 bước + 3 nút Quick-Copy** (chép số tiền nguyên số `String(amount)`); khách tự **Reset HWID** theo chu kỳ 7 ngày (hiển thị rõ trạng thái khóa & thời điểm hết hồi chiêu trên `/orders/[code]`), nối thẳng sang nút **Đổi Key Bảo Hành FIFO 1-chạm** tự tô sáng `Key #N` và điền sẵn phản hồi trong `/admin/tickets`.

---

## 2. Ràng buộc Thực tế, Ngân sách Free-Tier & Pháp lý (BẮT BUỘC ĐỌC)

1. **Vận hành trên Gói Free-Tier vs Gói Thương mại (Starter/Pro):**
   - **Kiến trúc v14.0 tương thích hoàn toàn với gói Free để khởi chạy 0₫:** Next.js Standalone chạy đơn tiến trình (`NODE_OPTIONS="--max-old-space-size=384"`, đỉnh RSS thực tế dưới tải chỉ **`~193MB < 384MB`**), toàn bộ `57/57` RLS policies bọc `(SELECT ...)` `InitPlan` cắt `-91,8%` tải bộ đệm Postgres, bảng lịch sử ghi JSON diff gọn, tầng đệm **L1 Bounded LRU Rate-Limit (`2.000` khóa trong RAM)** + `peekL1AuthFailureShield` giảm >95% tải ghi Postgres, không tự động phát video nặng từ `*.supabase.co` để bảo vệ trần `5GB` Egress, và hàm `prune_lean_free_tier_data` tự động tỉa dữ liệu nháp/hết hạn.
   - **Khuyến nghị khi doanh thu ổn định:** Nâng lên **Render Starter** (always-on, không tự ngủ sau 15 phút nghỉ để tránh trễ webhook đầu tiên) và **Supabase Pro** (có sao lưu tự động hàng ngày / PITR và không tự tạm dừng sau 7 ngày vắng truy cập). Với video Showcase dài hoặc gói tải bản mod nặng (`> 4MB`), ưu tiên đặt trên **Cloudflare R2 Free (`10GB` lưu trữ, `0₫` Egress)** hoặc Google Drive/Mega.
2. **ZaloPay & Ngân hàng Tự động:**
   - ZaloPay Production yêu cầu hồ sơ Doanh nghiệp / Hộ kinh doanh (HKD). Cá nhân kinh doanh có thể vận hành tự động 24/7 ngay lập tức qua **VietQR + SePay / Casso Webhook** hoặc chế độ **Chuyển khoản Ngân hàng (Admin duyệt tay)**.
3. **Bản quyền Tài nguyên & Tuân thủ Pháp luật Việt Nam:**
   - Mã nguồn mặc định chỉ dùng đồ họa SVG/CSS tự dựng, không kèm tài sản có bản quyền của bên thứ ba.
   - Chủ shop chịu trách nhiệm thực hiện thủ tục thông báo website TMĐT bán hàng với Bộ Công Thương ([online.gov.vn](https://online.gov.vn)), cập nhật đầy đủ **Điều khoản (`/terms`)**, **Bảo mật dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP (`/privacy`)**, **Chính sách hoàn tiền (`/refund-policy`)** và xóa/ẩn toàn bộ mặt hàng mẫu `[Sample]` (`is_demo = true`) trước khi mở bán thật.

---

## 3. Cấu trúc Thư mục & Tuyến trang Chính

- `src/app/(store)/` — Mặt tiền cửa hàng: `/` (Trang chủ + HeroShowcase 0–3 khối + Tabs sản phẩm), `/store` (Bộ lọc giá hiệu lực Flash Sale, danh mục & JSON-LD `CollectionPage`/`AggregateOffer`), `/store/[slug]` (Video Preview, Bảng 7 thông số kỹ thuật, Biến thể, Máy tính giá sỉ 1-chạm đồng bộ tiết kiệm `₫/%`, Dải Micro-Trust sát CTA, Sticky Mobile Buy Bar `44px`, `PurchaseModal` lazy-load + Inline VietQR), `/cart` (Giỏ hàng `SlidingNumber` + Coupon + Inline VietQR + `ToastProvider`), `/support` (Trung tâm hỗ trợ + Copy STK + JSON-LD `FAQPage`), `/terms`, `/privacy`, `/refund-policy`.
- `src/app/(auth)/` — `/login`, `/register`, `/forgot-password`, `/reset-password` (Đăng nhập bằng `username`, tự đặt lại mật khẩu bằng **PIN khôi phục 6 số `scrypt` + `signOut("global")`**, Cloudflare Turnstile tự làm mới token & tự xóa sạch cookie `sb-*` nếu tài khoản bị khóa).
- `src/app/(member)/` — Cổng khách hàng: `/deposit` (Nạp VietQR DB-first `HLM`+9 số kèm Stepper 3 bước + 3 nút Quick-Copy, ZaloPay QR, Sổ cái ví & Tab Rút tiền ngân hàng; `/transactions` chuyển hướng về `/deposit#lich-su-vi`), `/orders` & `/orders/[code]` (Kho key gom lô `get_my_orders_keys_batch` kèm telemetry chu kỳ HWID 7 ngày, 2FA TOTP trực tiếp, Trung tâm Bảo hành 1-chạm, Tự hủy đơn quá hạn SLA, tải hóa đơn `.TXT`/`.HTML`; `/library` chuyển hướng về `/orders`), `/tickets` & `/tickets/[id]` (Tự chọn danh mục bảo hành ưu tiên cao + chip chọn nhanh triệu chứng lỗi), `/account` (Cập nhật hồ sơ, đổi mật khẩu & cài đặt PIN khôi phục 6 số).
- `src/app/admin/` — Admin Studio: `/admin` (KPI, `wallet_integrity`, `AdminQuickApprovalHub` hỗ trợ Deep-Link Telegram), `/admin/products` (Product Studio v2 đầy đủ 5 chế độ, giá vốn cô lập cấp cột, SLA, Flash Sale, Giá sỉ, Kho key FIFO thuần RPC), `/admin/orders`, `/admin/transactions` (Nạp ví, Rút ví, Đối soát chuyển khoản lệch `unmatched_bank_transfers`, Sổ cái & Audit Log Owner-only), `/admin/tickets` (Tự tô sáng `Key #N` bị báo lỗi & nút **Đổi Key FIFO 1-chạm** tự điền phản hồi), `/admin/coupons`, `/admin/users` (9 quyền `staff_permissions`, Hồ sơ 360° & thu hồi phiên toàn cục khi đặt lại mật khẩu), `/admin/appearance` (Theme OKLCH, Showcase & Music CMS tải qua Signed Upload URL), `/admin/settings` (Cấu hình chung, Ngân hàng VietQR Owner-only & Bot Cảnh báo che khóa bí mật).
- `src/app/api/` — `/api/health` (`v14.0.0`), `/api/catalog/search`, `/api/catalog/batch`, `/api/csp-report`, `/api/payments/bank-webhook`, `/api/payments/zalopay/{create,callback,status}`, `/api/cron/reconcile-deposits`, `/api/v1/license/verify`.
- `supabase/` — **25 file migration SQL** (`0001` → `0025`) + bản gộp [`supabase/full-setup.sql`](./supabase/full-setup.sql) + [`supabase/seed.sql`](./supabase/seed.sql).
- `docs/` — Kiến trúc C4 ([`docs/architecture/c4-v12.md`](./docs/architecture/c4-v12.md)) và 6 bản ghi quyết định kiến trúc ([`docs/decisions/ADR-001.md`](./docs/decisions/ADR-001.md) → [`ADR-006.md`](./docs/decisions/ADR-006.md)).
- `scripts/` — `build-supabase-bundle.mjs`, `bootstrap-admin.mjs`, `check-secrets.mjs`, `trigger-reconcile.mjs`.

---

## 4. Bước A: Chuẩn bị Môi trường & Chạy thử Local

**Yêu cầu:** Node.js `>= 22.0.0` (khuyến nghị **Node 24 LTS**) và Git. Trên Windows PowerShell 5.1, nối lệnh bằng `;` và gọi qua `npm.cmd` / `npx.cmd`.

```powershell
git clone https://github.com/kietpro352010/HloiModz.git
Set-Location HloiModz
$env:CI="true"
npm.cmd install
Copy-Item .env.example .env.local
```

- Điền `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` và `INITIAL_ADMIN_PASSWORD` (mật khẩu mạnh `>= 8` ký tự dùng 1 lần để khởi tạo `admin`) vào `.env.local` (**tuyệt đối không commit `.env.local`**).
- Khởi chạy máy chủ phát triển tại `http://localhost:3000`:
  ```powershell
  npm.cmd run dev
  ```

---

## 5. Bước B: Thiết lập Supabase từ A–Z (`full-setup.sql` + 3 Buckets)

1. Tạo project mới trên [Supabase Dashboard](https://supabase.com/dashboard) (chọn Region **Southeast Asia — Singapore**).
2. **Khởi tạo toàn bộ Schema 1 lần duy nhất:**
   - *(Nếu vừa thêm migration mới)*: chạy `npm.cmd run db:bundle` để đồng bộ `supabase/full-setup.sql`.
   - Mở **SQL Editor → New query**, dán toàn bộ nội dung [`supabase/full-setup.sql`](./supabase/full-setup.sql) và bấm **Run**.
   - Tập tin tự động khởi tạo **24 migrations (`0001` → `0024`)**, **20 bảng cơ sở (`100%` bật RLS)**, **2 views** (`products_public`, `wallet_integrity` đều bật `security_invoker = true`), **`57/57` RLS policies bọc `(SELECT ...)` `InitPlan`**, **`37/37` FK leading B-Tree indexes**, cô lập đặc quyền cấp cột PostgreSQL (`cost_price`, `hwid_hash`, `raw_callback`, `raw_payload`), **3 Storage buckets** (`public-media` công khai theo prefix, `music` công khai, `private-vault` riêng tư) và toàn bộ **74 hàm SQL (`68` `SECURITY DEFINER` khóa cứng `SET search_path = ''`, `21` triggers)** tuần tự chống deadlock (`profiles -> products -> coupons -> product_keys -> orders`).
3. **(Tùy chọn) Nạp dữ liệu mẫu:** Chạy [`supabase/seed.sql`](./supabase/seed.sql) trong SQL Editor (nhớ ẩn/xóa sản phẩm `[Sample]` trước khi bán thật).
4. **Cấu hình Authentication (Đăng ký bằng `username`, 0₫ phí SMTP):**
   - **Authentication → Providers → Email:** Giữ bật **Enable Email provider** (hệ thống tự ánh xạ `username` sang định danh nội bộ và xác nhận qua `service_role`, không cần Gmail hay Custom SMTP).
   - **Authentication → URL Configuration:** Đặt **Site URL** bằng tên miền chính thức (không có dấu `/` cuối).
5. **Lấy 3 khóa kết nối tại Project Settings → API:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` và `SUPABASE_SERVICE_ROLE_KEY` (chỉ đặt phía server).

---

## 6. Bước C: Khởi tạo Tài khoản Admin Đầu tiên & Bảo mật 2 Lớp

1. **Cơ chế Khởi tạo Một lần An toàn (`INITIAL_ADMIN_PASSWORD`):**
   - Khai báo biến môi trường server-only `INITIAL_ADMIN_PASSWORD` (mật khẩu mạnh `>= 8` ký tự, chữ hoa + chữ thường + số/ký tự đặc biệt, không thuộc danh sách mật khẩu yếu phổ biến).
   - Mở `/login`, đăng nhập với tên tài khoản `admin` và mật khẩu `INITIAL_ADMIN_PASSWORD` (hoặc chạy CLI `npm.cmd run bootstrap:admin -- admin "MatKhauManh#2026"`).
   - Ngay khi hệ thống đã có tài khoản `admin` trong `public.profiles`, cơ chế `INITIAL_ADMIN_PASSWORD` **tự động khóa vĩnh viễn** để không bao giờ bị ghi đè lại. Hãy xóa biến `INITIAL_ADMIN_PASSWORD` khỏi môi trường, đổi mật khẩu riêng và thiết lập **Mã PIN khôi phục 6 số (`scrypt`)** tại `/account` ngay sau lần đăng nhập đầu tiên.
2. **Phân quyền Nhân viên (`staff_permissions`):**
   - Tại `/admin/users`, Owner Admin có thể cấp/thu hồi 9 quyền độc lập cho nhân viên (`manage_products`, `manage_keys`, `manage_orders`, `manage_users`, `manage_deposits`, `manage_reviews`, `manage_theme`, `manage_music`, `manage_settings`). Các cấu hình nhạy cảm (`bank_info` nhận tiền VietQR, Token Bot Telegram/Discord, Giá vốn `order_costs`, Lợi nhuận ròng và `admin_audit_logs`) được khóa độc quyền ở tầng PostgreSQL chỉ cho **Owner Admin (`is_admin()`)**.

---

## 7. Bước D: Triển khai Production lên Render (Blueprint / Standalone / Docker)

### Cách 1: Render Blueprint với [`render.yaml`](./render.yaml) (Khuyến nghị)

1. Đẩy mã nguồn lên GitHub Private Repository.
2. Trên [Render Dashboard](https://dashboard.render.com/) → **New + → Blueprint** → chọn repository. Render tự khởi tạo:
   - **`hloi-mods-web`:** Node 24, Build `npm ci --ignore-scripts && npm run build && npm run check:secrets`, Start `node index.js` (chạy thẳng standalone in-process không đẻ tiến trình con lặp, `NODE_OPTIONS="--max-old-space-size=384"`), Health Check `/api/health` (toàn bộ biến bí mật trong `render.yaml` đều đặt `sync: false` để không bao giờ bị ghi đè rỗng khi đồng bộ lại Blueprint).
   - **`hloi-mods-reconcile-deposits`:** Cron Job chạy mỗi 10 phút (`*/10 * * * *`) gọi `node scripts/trigger-reconcile.mjs` (đối soát ZaloPay song song 4 luồng, hết hạn đơn nạp quá hạn, tỉa dữ liệu Free-Tier và kiểm tra `wallet_integrity`).
3. Điền biến môi trường trong mục **Environment** của `hloi-mods-web` (tham khảo [`.env.example`](./.env.example)):
   - **Bắt buộc:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `APP_URL`.
   - **Webhook Ngân hàng Tự động (SePay / Casso):** Đặt `SEPAY_WEBHOOK_SECRET`, `CASSO_WEBHOOK_SECRET` hoặc `BANK_WEBHOOK_SECRET`, rồi gắn URL `https://<domain>/api/payments/bank-webhook` vào SePay/Casso.
   - **Proxy, Redis & Chống Bot:** Nếu đặt sau Cloudflare Proxy (đám mây cam), bật `TRUST_CLOUDFLARE_HEADERS=true`; điền `NEXT_PUBLIC_TURNSTILE_SITE_KEY` & `TURNSTILE_SECRET_KEY`; tùy chọn bật Rate-Limit phân tán L2 qua `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` (hoặc `KV_REST_API_URL` & `KV_REST_API_TOKEN`).
   - **Lưu ý `NEXT_PUBLIC_*`:** Mỗi khi thay đổi biến `NEXT_PUBLIC_*`, cần chọn **Manual Deploy → Clear build cache & deploy**.
4. **Kiểm tra Health Check:**
   - Công khai (dành cho Load Balancer): `GET /api/health` trả `{"status":"ok"}` (hoặc `/api/health?lite=1` trả `"ok"`).
   - Chẩn đoán chi tiết dành cho Admin: gửi kèm header `Authorization: Bearer <CRON_SECRET>` tới `/api/health` để xem `version: "14.0.0"`, `supabaseConfigured`, `bankWebhookConfigured`.

### Cách 2: Docker Standalone ([`Dockerfile`](./Dockerfile))

- Multi-stage trên `node:24-alpine`, kích hoạt `output: "standalone"` và cổng quét lộ secret tự động (`node scripts/check-secrets.mjs --require-build` quét cả `.next/static` lẫn `.next/server/app`), chạy bằng user non-root `nextjs` với `CMD ["node", "server.js"]` đơn tiến trình siêu nhẹ (`~85MB` runtime layer, cold-start `~3–4s`).

---

## 8. Bước E: Cổng API Kích hoạt License & Khóa Thiết bị HWID (`/api/v1/license/verify`)

Dành cho các bản Loader / Tool / Mod tích hợp xác thực bản quyền trực tiếp từ phần mềm client:

- **Endpoint:** `POST /api/v1/license/verify`
- **Headers:** `Content-Type: application/json` + *(Tùy chọn nếu cấu hình `LICENSE_API_SECRET` trên server)* `x-hloi-signature: <HMAC-SHA256 hex của raw JSON body>`
- **Payload mẫu:**
  ```json
  {
    "license_key": "HLOI-XXXX-XXXX-XXXX",
    "product_slug": "ten-san-pham",
    "hwid_hash": "sha256-thiet-bi-khach-hang"
  }
  ```
- **Cơ chế bảo vệ:** Giới hạn tốc độ kép theo IP và băm key; chặn yêu cầu CORS/navigation từ trình duyệt thiếu chữ ký HMAC (`BROWSER_ORIGIN_FORBIDDEN`) và bắn cảnh báo khi dò phải Canary key (`LICENSE_CANARY_KEYS`). Nếu sản phẩm bật khóa thiết bị trong `product_specs`, lần gọi hợp lệ đầu tiên gắn chặt `product_keys.hwid_hash` định dạng `hmac256:<64hex>` (dùng khóa muối `LICENSE_HWID_SALT`, chống tấn công Pass-the-Hash và Null-HWID bypass); khách hàng đổi máy có thể tự bấm **Reset HWID** trong `/orders/[code]` (giới hạn chu kỳ 7 ngày/lần).

---

## 9. Bước F: Bảng Tổng hợp Vận hành Admin Studio v14.0

| Phân khu Quản trị | Đường dẫn | Năng lực Vận hành v14.0 |
| :--- | :--- | :--- |
| **Tổng quan & Duyệt nhanh** | `/admin` | KPI thời gian thực (ẩn Giá vốn/Lãi ròng với Staff), cảnh báo `wallet_integrity`, `AdminQuickApprovalHub` hỗ trợ mở thẳng Modal duyệt từ Deep-Link Telegram (`?approveDeposit=...`, `?deliverOrder=...`). |
| **Product Studio & Kho Key FIFO** | `/admin/products` | Quản lý đủ 5 chế độ SP, Giá vốn `cost_price`, `sla_hours`, Flash Sale, Giá sỉ `volume_tiers`, Biến thể, `product_specs` (`preview_video_url`), nhập kho hàng vạn key không vướng trần 1.000 dòng qua RPC `admin_import_keys`, che mật khẩu key mặc định. |
| **Đơn hàng & SLA** | `/admin/orders` | Nút **Nhận xử lý (`in_progress`)** khóa tự hủy SLA, bàn giao đa phương tiện vào két kín `private-vault`, đổi key bảo hành FIFO 2 bước có xác nhận & lý do, xuất CSV toàn bộ bộ lọc. |
| **Ví, Rút tiền & Đối soát lệch** | `/admin/transactions` | Duyệt nạp VietQR (kể cả Owner cứu đơn `expired` chuyển trễ), xử lý hàng đợi **Rút tiền (`withdrawals`)**, khớp 1-chạm **Giao dịch ngân hàng sai mã (`unmatched_bank_transfers`)**, xem Sổ cái & Audit Diff JSON. |
| **Hỗ trợ & Bảo hành 1-Chạm** | `/admin/tickets` | Xem ảnh bằng chứng qua Signed URL `private-vault` (ký gom lô `1` RTT), tự động tô sáng `Key #N` khách báo lỗi và bấm **1-chạm Đổi Key mới (FIFO) & Điền tin nhắn báo khách** ngay trong khung hội thoại. |
| **Giao diện, Màu OKLCH & Nhạc nền** | `/admin/appearance` | 5 Theme Preset + dẫn xuất màu nhấn tự động (`--accent-solid`, `--accent-text`), HeroShowcase 0–3 khối (Ảnh/Video/Audio/Lottie tải qua Signed Upload URL), Thông báo tổng & trình quản lý **Nhạc nền (`Music CMS`)**. |
| **Hệ thống, VietQR & Bot Cảnh báo** | `/admin/settings` | Lưu từng phân khu nguyên tử qua `admin_patch_site_settings_section`, khóa `bank_info` & Bot Telegram/Discord (hiển thị che `masked_*`) độc quyền cho Owner Admin. |

---

## 10. Kiểm thử Chất lượng, Bảo mật & Nhật ký Phiên bản

Chạy trọn bộ cổng kiểm định trên Windows PowerShell 5.1:

```powershell
$env:CI="true"
npm.cmd run db:bundle
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run check:secrets
npx.cmd playwright test
```

> Lưu ý: Đóng dev server (`npm.cmd run dev`) trước khi chạy `npm.cmd run build` hoặc `npx.cmd playwright test` (Playwright sử dụng trình duyệt hệ thống kênh `msedge` ở cả 2 khung hình `1440x900` và Mobile `375x812`).

### Nhật ký Kiến trúc (Changelog tóm tắt)

- **`v14.1` (2026-12-08):** Kiểm toán chéo 3-Phase `run_workflow` (`6/6` Persistent Auditors Sign-Off `35/35`); bổ sung SQL `0025` (**25 migrations `0001` → `0025`**) chuẩn hóa PostgREST v12 JSON claim `request.jwt.claims->>'role'`, chặn oracle đoán `cost_price`, đồng bộ thứ tự khóa `profiles` đầu tiên chống deadlock `40P01`, khóa `GRANT INSERT/UPDATE` cấp cột trên `admin_audit_logs`/`reviews`/`coupons`/`products`, thu hồi `SELECT (checkout_intent)` trên `deposits` + tự xóa trắng sau hoàn tất/hết hạn và đối soát `bonus_balance` trong `wallet_integrity`; thu hồi thật phiên GoTrue qua JWT tạm `signOut(accessToken, "global")` + khóa hạn ngạch PIN nguyên tử `30 phút`, lá chắn L1 `license-hmac`, giới hạn `cacheMaxMemorySize: 16MB`, che mặc định `service_inputs` & key trên Admin kèm thẻ di động `/admin/orders` (`320px–375px` `0px` tràn ngang) và đạt **`38/38` Vitest suites (`276/276` tests) + `27/27` Playwright E2E PASS**.
- **`v14.0` (2026-12-07):** Hoàn thiện **24 migrations (`0001` → `0024`)** và **52 routes**; đạt **`37/37` FK leading B-Tree indexes**, **`57/57` RLS policies dùng `(SELECT ...)` `InitPlan` (`-91,8%` shared buffers, nhanh hơn `5,8×`)**, **`68/68` hàm `SECURITY DEFINER` khóa cứng `SET search_path = ''`** (trên tổng `74` hàm & `21` triggers) và cô lập đặc quyền cấp cột PostgreSQL cho `cost_price`, `hwid_hash`, `raw_callback`, `raw_payload`; cắt giảm tới **`-404 KiB` (`-27%`)** First-Load JS và hạ đỉnh RSS standalone dưới tải xuống **`~193 MB < 384 MB`**; bổ sung `ToastProvider` `@animate-ui/react`, **Máy tính giá sỉ 1-chạm** đồng bộ tiết kiệm `₫/%`, **Stepper 3 bước + 3 nút Quick-Copy VietQR**, telemetry **chu kỳ HWID 7 ngày** trên `/orders/[code]` + **Đổi Key bảo hành FIFO 1-chạm** trong `/admin/tickets`, JSON-LD `AggregateOffer` giá sỉ & `FAQPage` trên `/support`, lọc `is_demo` trên `sitemap.xml`/`llms*.txt`, lá chắn L1 `peekL1AuthFailureShield`, khóa SSRF `redirect: "error"` + trần đọc `32KB`, thu hồi phiên toàn cục `signOut("global")` khi đổi mật khẩu bằng PIN/Admin reset, xóa sạch cookie `sb-*` khi bị khóa tài khoản, `Cache-Control: private, no-store`, `--ignore-scripts`, `sync: false` trong `render.yaml` và chuẩn hóa WCAG 2.2 AA (`320px–1440px+`).
- **`v13.0` → `v13.2` (2026-12-06):** Nâng cấp ngôn ngữ thiết kế Obsidian Vault, chuẩn hóa cookie phiên `HttpOnly` (`hardenSupabaseCookieOptions`), bổ sung **Mã PIN khôi phục 6 số (`scrypt` hằng thời gian)** tự đặt lại mật khẩu không tốn SMTP, chuyển tải media quản trị lên `public-media`/`music` sang **Signed Upload URL** kiểm tra RBAC theo prefix, tự ẩn hàng mẫu `[Sample]` (`is_demo`) khi có sản phẩm thật và bổ sung SQL `0023`.
- **`v12.2` (2026-12-05):** Hoàn thiện **22 migrations (`0001` → `0022`)** và **50 routes**; cô lập tuyệt đối 2 ngăn ví (`wallet_transactions.is_bonus`, chặn trừ chéo tiền mặt/thưởng), bảo toàn 100% tiền thật khi khách quét lại ảnh VietQR đã trả (`paid_deposit_reused_transfer_note` + tạo phiếu `RECON_...` 1-chạm), TTL `2h` cho `checkout_intent`, thẻ ảnh biên lai **VietQR `.PNG` chuẩn NAPAS 247 EMVCo TLV + CRC16 `0x1021`**, hợp nhất bộ phân tích `private-vault` + ký lô `1` RTT (`createSignedUrls`), chuẩn hóa khóa máy `hmac256:<64hex>` chống Pass-the-Hash, `expireCatalogTag` tương thích Route Handlers Next.js 16, bổ sung `/api/catalog/batch` & `/api/csp-report` ẩn danh IP, tối ưu chỉ mục `50.000+` dòng (`Index Only Scan` `0 KB` tràn đĩa tạm trên `wallet_integrity`).
- **`v12.1` (2026-12-04):** Chuyển lưu trữ khóa thiết bị sang cột trực tiếp `product_keys.hwid_hash` / `hwid_bound_at` (`0` truy vấn `admin_audit_logs` trên đường nóng), bù lệch đồng hồ máy khách cho mã 2FA `LiveTotpBadge`, tối ưu skeleton CLS `< 0.03` và đồng bộ tự động `.copied-build-id` cho Docker/Render Standalone.
- **`v12.0` (2026-12-04):** Hợp nhất **20 migrations (`0001` → `0020`)**; tách Sổ cái kép `balance` / `bonus_balance` & bậc thưởng nạp; VietQR DB-first `HLM`+9 số kèm Inline Auto-Fulfill `checkout_intent` & hộp thư `unmatched_bank_transfers`; két riêng tư `private-vault` dùng Signed URLs; RPC `admin_patch_site_settings_section` chống BFLA/Lost-Update & ghi JSON Diff Audit; cổng API `/api/v1/license/verify` + khách tự Reset HWID + bộ sinh 2FA TOTP trên trình duyệt; khôi phục trọn vẹn UI Rút tiền, Nhạc nền, Thông số/Video sản phẩm & đổi key FIFO ngay trong Ticket; chuẩn hóa Next.js 16 Standalone + L1 LRU Rate-Limit + GitHub Actions CI.
- **`v11.5` (2026-12-04):** Chặn tự duyệt chéo (`self-dealing`), chuẩn hóa khóa chống deadlock khi hoàn tiền/hủy SLA, gom lô RPC key đơn hàng & thống kê thành viên.
- **`v7.0` (2026-12-01):** Giỏ hàng đa sản phẩm, đơn dịch vụ SLA, Flash Sale, Giá sỉ, Rút ví & cảnh báo Telegram/Discord.
