-- =============================================================================
-- HLoi Mods — SAMPLE SEED DATA (DO NOT USE REAL CREDENTIALS OR COPYRIGHTED MEDIA)
-- Marked clearly as sample/demo data per Zero-Mock Policy (R1).
-- Safe to re-run (ON CONFLICT DO NOTHING / DO UPDATE).
-- =============================================================================

-- 1. Default site_settings (singleton id = 1)
INSERT INTO public.site_settings (id, data)
VALUES (
  1,
  '{
    "store_name": "HLoi Mods",
    "store_tagline": "License Key & Sản phẩm số tự động 24/7",
    "maintenance_mode": false,
    "maintenance_message": "Hệ thống đang bảo trì định kỳ. Vui lòng quay lại sau ít phút.",
    "deposit_min_vnd": 10000,
    "deposit_max_vnd": 10000000,
    "theme": {
      "bg_primary": "#06060A",
      "bg_secondary": "#0F0B1A",
      "accent_primary": "#A855F7",
      "accent_secondary": "#3B82F6",
      "text_primary": "#F8FAFC"
    },
    "hero": {
      "badge": "Giao Key Tự Động 24/7",
      "title": "Nền Tảng License Key & Công Cụ Số Cao Cấp",
      "subtitle": "Nạp ví ZaloPay tức thì, thanh toán an toàn bằng số dư ví, nhận key ngay sau 1 giây.",
      "primary_cta_label": "Khám phá cửa hàng",
      "primary_cta_href": "/store",
      "secondary_cta_label": "Nạp ví ZaloPay",
      "secondary_cta_href": "/deposit"
    },
    "character_slots": {
      "gojo": {
        "label": "Gojo Slot (Sample Fallback)",
        "media_url": null,
        "media_type": "fallback"
      },
      "sukuna": {
        "label": "Sukuna Slot (Sample Fallback)",
        "media_url": null,
        "media_type": "fallback"
      },
      "leon": {
        "label": "Leon Slot (Sample Fallback)",
        "media_url": null,
        "media_type": "fallback"
      }
    },
    "homepage_sections": {
      "show_hero": true,
      "show_character_showcase": true,
      "show_featured_products": true,
      "show_how_it_works": true,
      "show_trust_bar": true
    },
    "music_widget_enabled": false,
    "support": {
      "discord_url": "",
      "telegram_url": "",
      "email": "support@hloimods.example",
      "content_md": "## Hỗ trợ khách hàng HLoi Mods\n\nNếu gặp sự cố khi nạp ví hoặc kích hoạt License Key, vui lòng cung cấp mã đơn hàng (`HLOI-YYYYMMDD-XXXXXX`) qua kênh hỗ trợ."
    },
    "policies": {
      "terms_md": "## Điều khoản sử dụng\n\nKhách hàng vui lòng tuân thủ quy định sử dụng License Key hợp lệ trên đúng thiết bị/tài khoản được cấp phép.",
      "privacy_md": "## Chính sách bảo mật (Nghị định 13/2023/NĐ-CP)\n\nHLoi Mods chỉ thu thập email, lịch sử giao dịch ví và đơn hàng để cung cấp dịch vụ và đối soát thanh toán.",
      "refund_md": "## Chính sách hoàn tiền\n\nHỗ trợ hoàn tiền vào số dư ví trong trường hợp License Key phát sinh lỗi kỹ thuật từ nhà cung cấp và chưa thể thay thế."
    }
  }'::jsonb
)
ON CONFLICT (id) DO NOTHING;

-- 2. Sample Categories (clearly marked demo/sample)
INSERT INTO public.categories (id, name, slug, description, sort_order, is_visible)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'Mod & Tiện Ích Game (Sample)',
    'game-mods-sample',
    'Danh mục mẫu dành cho các gói License Key tiện ích game.',
    1,
    true
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'Phần Mềm & Tool (Sample)',
    'software-tools-sample',
    'Danh mục mẫu dành cho phần mềm hỗ trợ sáng tạo và tối ưu hệ thống.',
    2,
    true
  )
ON CONFLICT (slug) DO NOTHING;

-- 3. Sample Products (is_demo = true)
INSERT INTO public.products (
  id,
  category_id,
  name,
  slug,
  short_description,
  description,
  price,
  original_price,
  badge_text,
  is_featured,
  is_visible,
  is_on_sale,
  is_demo,
  sort_order
)
VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    '[Sample] HLoi Mod Pro — 30 Ngày',
    'sample-hloi-mod-pro-30d',
    'Gói License Key mẫu 30 ngày với kích hoạt tự động tức thì.',
    E'### Mô tả sản phẩm mẫu\n\n- Thời hạn sử dụng: **30 ngày** kể từ khi kích hoạt.\n- Giao key tự động ngay sau khi thanh toán bằng số dư ví.\n- Hỗ trợ 1 thiết bị chính chủ.',
    150000,
    200000,
    'SAMPLE',
    true,
    true,
    true,
    true,
    1
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111102',
    '[Sample] Shader Neon Pack — Vĩnh Viễn',
    'sample-shader-neon-pack',
    'Gói cấu hình đồ họa mẫu tối ưu hiệu năng cao.',
    E'### Mô tả sản phẩm mẫu\n\n- Tương thích Windows 10/11.\n- Giao key ngay lập tức tại trang hóa đơn.',
    99000,
    129000,
    'DEMO',
    true,
    true,
    true,
    true,
    2
  )
ON CONFLICT (slug) DO NOTHING;

-- 4. Sample License Keys (clearly placeholder sample keys)
INSERT INTO public.product_keys (product_id, key_value, status)
VALUES
  ('22222222-2222-4222-8222-222222222201', 'SAMPLE-HLOI-PRO30-0001', 'available'),
  ('22222222-2222-4222-8222-222222222201', 'SAMPLE-HLOI-PRO30-0002', 'available'),
  ('22222222-2222-4222-8222-222222222201', 'SAMPLE-HLOI-PRO30-0003', 'available'),
  ('22222222-2222-4222-8222-222222222202', 'SAMPLE-SHADER-NEON-0001', 'available'),
  ('22222222-2222-4222-8222-222222222202', 'SAMPLE-SHADER-NEON-0002', 'available')
ON CONFLICT (product_id, key_value) DO NOTHING;

-- 5. Sample Music Track Metadata (disabled by default, no copyrighted audio URL)
INSERT INTO public.music_tracks (id, title, artist, audio_url, sort_order, is_active)
VALUES
  (
    '33333333-3333-4333-8333-333333333301',
    '[Sample] Ambient Synth Placeholder (Admin upload required)',
    'HLoi Audio Placeholder',
    '',
    1,
    false
  )
ON CONFLICT (id) DO NOTHING;

-- 6. Sample Manual-Approval & Free Bypass-Link Products (is_demo = true)
INSERT INTO public.products (
  id,
  category_id,
  name,
  slug,
  short_description,
  description,
  price,
  original_price,
  badge_text,
  is_featured,
  is_visible,
  is_on_sale,
  is_demo,
  sort_order,
  product_mode,
  bypass_url,
  free_instruction,
  free_public_code
)
VALUES
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111101',
    '[Sample] Gói VIP Kèm Hỗ Trợ Cài Đặt (Duyệt Tay)',
    'sample-vip-manual-approval',
    'Đơn hàng tạo bằng số dư ví và được Admin kiểm duyệt, cấp mã & ghi chú bàn giao.',
    E'### Quy trình duyệt tay\n\n- Sau khi thanh toán bằng số dư ví, đơn chuyển sang trạng thái **Chờ Admin duyệt**.\n- Quản trị viên sẽ kiểm tra và gửi License Key trực tiếp vào hóa đơn.',
    299000,
    350000,
    'DUYỆT TAY',
    true,
    true,
    true,
    true,
    3,
    'paid_manual',
    NULL,
    '',
    NULL
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    '11111111-1111-4111-8111-111111111102',
    '[Sample] Key Dùng Thử 24H (Miễn Phí · Vượt Link)',
    'sample-free-trial-link',
    'Miễn phí 100%, không cần đăng nhập và không lưu lịch sử tài khoản.',
    E'### Hướng dẫn nhận Key Miễn phí\n\n- Bấm nút **Vượt link nhận mã** bên trên.\n- Hoàn tất bước xác nhận trên liên kết do Admin cấu hình để nhận mã dùng thử.',
    0,
    NULL,
    'FREE',
    true,
    true,
    true,
    true,
    4,
    'free_link',
    '/free/sample-free-trial-link',
    'Bấm nút bên dưới để mở liên kết vượt link do Admin cấu hình. Không cần đăng nhập.',
    'FREE-HLOI-SAMPLE-24H'
  )
ON CONFLICT (slug) DO NOTHING;
