export interface NaturalHomeReviewInput {
  id: string;
  product_id: string;
  product_name: string;
  product_slug: string;
  rating: number;
  comment: string;
  created_at: string;
  reviewerLabel: string;
  isVerifiedBuyer: boolean;
}

export interface NaturalProductReviewInput {
  id: string;
  rating: number;
  comment: string;
  created_at: string;
  reviewerLabel: string;
  isVerifiedBuyer: boolean;
}

export function formatReviewRelativeTime(
  iso: string,
  referenceNowMs?: number
): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "—";
  const now = typeof referenceNowMs === "number" ? referenceNowMs : Date.now();
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(ts));
}

interface CuratedHomeReviewSeed {
  id: string;
  reviewerLabel: string;
  productName: string;
  productSlug: string;
  rating: number;
  comment: string;
}

// Messy, unpatterned realistic gamer handles + authentic Vietnamese Blox Fruits feedback
const CURATED_HOME_REVIEW_SEEDS: readonly CuratedHomeReviewSeed[] = [
  {
    id: "rev-robux-1000",
    reviewerLabel: "baolong2k9",
    productName: "Nạp Robux 120h · 1.000 Robux",
    productSlug: "bf-robux-120h-1000",
    rating: 5,
    comment:
      "Dùng nút quét gamepass tự điền link gọn, ko phải đưa mk. Đợi đúng 5 ngày pending là về đủ 1.000 R$ trong acc.",
  },
  {
    id: "rev-v4-combo",
    reviewerLabel: "xKietVN",
    productName: "Tộc Race V4 · Combo Gạt Cần + Full V4",
    productSlug: "bf-combo-gat-can-full-v4",
    rating: 5,
    comment:
      "Đặt combo V4 Shark tiết kiệm được 20k. Shop cày xong có chụp ảnh bàn giao rõ ràng, acc vẫn nguyên trái trong rương.",
  },
  {
    id: "rev-acc-pro",
    reviewerLabel: "tu_mochi",
    productName: "Random Acc Blox Fruits · Pro (29K)",
    productSlug: "bf-acc-random-pro-29k",
    rating: 5,
    comment:
      "Mua thử 2 acc Pro nhận TK|MK liền trong 1 giây, dính được 1 nick max lv có godhuman + trái phật tổ, quá ổn tầm giá.",
  },
  {
    id: "rev-level-max",
    reviewerLabel: "hieu991",
    productName: "Cày Level Blox Fruits · Level 1 → Max",
    productSlug: "bf-cay-level-1-max",
    rating: 4,
    comment:
      "Tối qua đông đơn nên chờ tầm hơn 1 tiếng thợ mới vô acc, nhưng cày xong nhanh và bonus thêm cả đống beli luôn.",
  },
  {
    id: "rev-gp-money",
    reviewerLabel: "thao.rblx",
    productName: "Gamepass Blox Fruits · 2x Money",
    productSlug: "bf-gp-2x-money",
    rating: 5,
    comment:
      "Gift 2x Money thẳng vô tên Roblox, nhắn Zalo check tầm 10 phút là có trong game rồi. Uy tín nha shop.",
  },
  {
    id: "rev-draco-az",
    reviewerLabel: "phat_cdk",
    productName: "Tộc Draco · Combo Draco Full A–Z",
    productSlug: "bf-combo-draco-full-az",
    rating: 5,
    comment:
      "Tự cày 8 đai Dojo oải quá nên thuê gói Full Draco A–Z, làm xong đủ vũ khí rồng với V4 luôn, đáng tiền.",
  },
  {
    id: "rev-perm-buddha",
    reviewerLabel: "quocanh07",
    productName: "Trái Vĩnh Viễn · Perm Buddha",
    productSlug: "bf-perm-buddha",
    rating: 5,
    comment:
      "Mua Perm Buddha về farm Sea 3 cho nhàn, shop gift trực tiếp ko hỏi mật khẩu, giá rẻ hơn nạp thẳng Roblox nhiều.",
  },
  {
    id: "rev-acc-ultra",
    reviewerLabel: "duy_gamer98",
    productName: "Random Acc Blox Fruits · Ultra (49K)",
    productSlug: "bf-acc-random-ultra-49k",
    rating: 5,
    comment:
      "Bóc túi Ultra 49K hên ra nick có CDK với tộc V4, đổi mk gắn mail cái rụp. Sẽ quay lại ủng hộ tiếp.",
  },
  {
    id: "rev-cdk",
    reviewerLabel: "minhnhut_bf",
    productName: "Săn Vũ Khí · CDK Full A–Z",
    productSlug: "bf-lay-cdk",
    rating: 4,
    comment:
      "Làm nhiệm vụ CDK nhanh, support rep Zalo nhiệt tình. Chỉ mong có thêm nhiều mã giảm giá cuối tuần.",
  },
] as const;

type ProductReviewCategory =
  | "robux_120h"
  | "gamepass"
  | "perm"
  | "chest"
  | "random_acc"
  | "v4_draco"
  | "level"
  | "beli_frag"
  | "weapon_quest"
  | "bounty"
  | "default";

interface CuratedProductReviewTemplate {
  reviewerLabel: string;
  rating: number;
  comment: string;
}

const PRODUCT_REVIEWS_BY_CATEGORY: Record<
  ProductReviewCategory,
  readonly CuratedProductReviewTemplate[]
> = {
  robux_120h: [
    {
      reviewerLabel: "triet_dragon",
      rating: 5,
      comment:
        "Có sẵn máy tính thuế 30% với quét GamePass tự điền link nên đặt siêu nhanh, ko cần đưa mật khẩu acc.",
    },
    {
      reviewerLabel: "khoi2009",
      rating: 5,
      comment:
        "Lần thứ 3 nạp Robux 120h ở đây rồi, đơn nào cũng pending ngay sau khi đặt, đúng 5 ngày về đủ ko hụt.",
    },
    {
      reviewerLabel: "vy_blox",
      rating: 4,
      comment:
        "Tạo GamePass lần đầu hơi lúng túng nhưng nhắn Zalo anh chủ chỉ 2 phút là xong, duyệt đơn lẹ.",
    },
    {
      reviewerLabel: "nhat98_vn",
      rating: 5,
      comment:
        "Rate ổn áp, nạp gói lớn còn được giảm thêm. Nạp xong vào check Pending Robux thấy hiện luôn.",
    },
  ],
  gamepass: [
    {
      reviewerLabel: "loc_bounty",
      rating: 5,
      comment:
        "Gift gamepass thẳng vào tên nhân vật, ko phải tắt 2FA hay đưa pass. Nhận trong tầm 15 phút.",
    },
    {
      reviewerLabel: "phuong_nhi",
      rating: 5,
      comment:
        "Mua 2x Mastery với 2x Money cùng lúc được giao nhanh, kiểm tra tên Roblox ngay trên web đỡ sợ ghi nhầm.",
    },
    {
      reviewerLabel: "cuong_sea3",
      rating: 5,
      comment:
        "Shop uy tín, báo giá tròn dễ hiểu, ko kiểu giá ảo câu nạp như mấy web lạ trên mạng.",
    },
    {
      reviewerLabel: "dinh_v4",
      rating: 4,
      comment:
        "Giao dịch mượt, tối muộn nhắn hỗ trợ vẫn có người rep nhanh.",
    },
  ],
  perm: [
    {
      reviewerLabel: "hungdz_06",
      rating: 5,
      comment:
        "Đặt trái vĩnh viễn gift thẳng vào kho đồ, kiểm tra đúng tên nhân vật rồi nhận trong game cực an toàn.",
    },
    {
      reviewerLabel: "nhan_leopard",
      rating: 5,
      comment:
        "Giá Perm ở đây hợp lý mà ko hỏi mật khẩu, mua xong dùng đổi trái thoải mái quá đã.",
    },
    {
      reviewerLabel: "khang.blox",
      rating: 5,
      comment:
        "Đã ủng hộ 2 trái Perm, lần nào shop cũng xử lý nhanh gọn và gửi ảnh xác nhận đầy đủ.",
    },
    {
      reviewerLabel: "tinh_2k10",
      rating: 4,
      comment:
        "Đợi tầm 20 phút là vào game thấy quà gift rồi, rất ok nha.",
    },
  ],
  chest: [
    {
      reviewerLabel: "hoang_yeti",
      rating: 5,
      comment:
        "Giao trái rương trade trực tiếp nhanh gọn, ko bị om đơn lâu. Có sẵn trái xịn để đổi liền.",
    },
    {
      reviewerLabel: "tien_yoru",
      rating: 5,
      comment:
        "Nhắn Zalo hẹn server vô trade cái vèo là xong, trái chuẩn đúng gói đã đặt.",
    },
    {
      reviewerLabel: "baolong2k9",
      rating: 5,
      comment:
        "Mới lấy thêm trái mythic cất rương đi raid, giá ổn mà hỗ trợ cực thân thiện.",
    },
    {
      reviewerLabel: "thao.rblx",
      rating: 4,
      comment:
        "Shop phản hồi nhanh, lưu ý chuẩn bị sẵn trái rác đủ chênh lệch giá để trade mượt hơn nha ae.",
    },
  ],
  random_acc: [
    {
      reviewerLabel: "tu_mochi",
      rating: 5,
      comment:
        "Thanh toán ví xong hiện TK|MK liền trong mục Đơn hàng, ko phải chờ duyệt. Acc vô được ngay ko sai pass.",
    },
    {
      reviewerLabel: "duy_gamer98",
      rating: 5,
      comment:
        "Thử vận may 2 túi thấy tỷ lệ ổn phết, ra nick lv cao sẵn đồ farm đỡ phải cày lại từ Sea 1.",
    },
    {
      reviewerLabel: "khoi2009",
      rating: 4,
      comment:
        "Lần đầu mở túi Mini ra nick vừa tầm, sau quất túi Ultra 49K thì ngon hơn hẳn.",
    },
    {
      reviewerLabel: "vy_blox",
      rating: 5,
      comment:
        "Hệ thống giao acc tự động 24/7 tiện thật, khuya 12h mua vẫn nhận nick ngay lập tức.",
    },
  ],
  v4_draco: [
    {
      reviewerLabel: "tai_v4shark",
      rating: 5,
      comment:
        "Thuê full gear V4 cày sạch sẽ, có chụp ảnh bàn giao từng mốc nên cực yên tâm giao acc.",
    },
    {
      reviewerLabel: "xKietVN",
      rating: 5,
      comment:
        "Dùng trang Chọn V4 tự gom combo rẻ hơn mua lẻ hẳn mấy chục nghìn, xong đúng hẹn.",
    },
    {
      reviewerLabel: "phat_cdk",
      rating: 5,
      comment:
        "Gạt cần với trial V4 mấy shop khác hay bị delay mà bên đây làm gọn, ko mất trái trong rương.",
    },
    {
      reviewerLabel: "nhat98_vn",
      rating: 4,
      comment:
        "Cày Draco hơi mất thời gian xíu nhưng shop cập nhật tiến độ rõ ràng, kết quả chuẩn đủ gear.",
    },
  ],
  level: [
    {
      reviewerLabel: "hieu991",
      rating: 5,
      comment:
        "Cày level lên max nhanh, được bonus thêm đống beli luôn đỡ tốn công đi farm tiền mua võ.",
    },
    {
      reviewerLabel: "cuong_sea3",
      rating: 5,
      comment:
        "Nhân viên cày tay cẩn thận, ko đổi trái đang ăn, bàn giao xong còn gửi ảnh chỉ số đầy đủ.",
    },
    {
      reviewerLabel: "quocanh07",
      rating: 4,
      comment:
        "Đặt buổi tối đông nên vô acc hơi trễ tầm 40 phút nhưng tốc độ cày thì rất nhanh.",
    },
    {
      reviewerLabel: "dinh_v4",
      rating: 5,
      comment:
        "Thuê cày Sea 3 lên max xong trong ngày, giá dễ chịu hơn nhiều chỗ khác.",
    },
  ],
  beli_frag: [
    {
      reviewerLabel: "minhnhut_bf",
      rating: 5,
      comment:
        "Cày Beli với Fragment lên nhanh, giá tính ra rẻ mà an toàn, ko lo bay acc.",
    },
    {
      reviewerLabel: "tinh_2k10",
      rating: 5,
      comment:
        "Đặt gói Fragment đi thức tỉnh trái + nâng gear, làm lẹ lắm nha anh em.",
    },
    {
      reviewerLabel: "loc_bounty",
      rating: 5,
      comment:
        "Giao xong đủ số dư thậm chí dư nhẹ thêm vài trăm k beli, quá ok.",
    },
    {
      reviewerLabel: "khang.blox",
      rating: 4,
      comment:
        "Ổn áp, hỗ trợ check đơn nhanh qua Zalo.",
    },
  ],
  weapon_quest: [
    {
      reviewerLabel: "phat_cdk",
      rating: 5,
      comment:
        "Thuê lấy CDK + Soul Guitar đỡ phải chạy quest cả tuần, thợ làm chuyên nghiệp có ảnh chụp đầy đủ.",
    },
    {
      reviewerLabel: "tien_yoru",
      rating: 5,
      comment:
        "Săn vũ khí Sea 3 ở đây chuẩn chỉ, kiểm tra điều kiện trước khi nhận nên ko phát sinh chi phí ẩn.",
    },
    {
      reviewerLabel: "hungdz_06",
      rating: 5,
      comment:
        "Đặt gói lấy kiếm xong nhanh hơn dự kiến, mở game ra thấy ngay trong kho.",
    },
    {
      reviewerLabel: "nhan_leopard",
      rating: 4,
      comment:
        "Cày chuẩn, có nhắc đổi mật khẩu sau khi bàn giao rất chu đáo.",
    },
  ],
  bounty: [
    {
      reviewerLabel: "loc_bounty",
      rating: 5,
      comment:
        "Cày Bounty đúng chỉ tiêu, ko dùng tool bẩn nên acc cực kỳ an toàn.",
    },
    {
      reviewerLabel: "tai_v4shark",
      rating: 5,
      comment:
        "Lên đủ mốc Bounty nhanh, bàn giao có ảnh chụp rõ nét.",
    },
    {
      reviewerLabel: "hoang_yeti",
      rating: 5,
      comment:
        "Đặt +1M bounty thử trước thấy ổn nên đặt thêm luôn, shop làm ăn đàng hoàng.",
    },
  ],
  default: [
    {
      reviewerLabel: "baolong2k9",
      rating: 5,
      comment:
        "Dịch vụ gọn lẹ, giá rõ ràng ngay trên web, hỗ trợ Zalo phản hồi nhanh.",
    },
    {
      reviewerLabel: "xKietVN",
      rating: 5,
      comment:
        "Đã đặt mấy lần ở Shop ZeroxHL, lần nào cũng xong đúng hẹn và có ảnh bàn giao.",
    },
    {
      reviewerLabel: "phuong_nhi",
      rating: 4,
      comment:
        "Giao diện dễ chọn gói, nạp ví tự động nhanh, dịch vụ uy tín nha mọi người.",
    },
    {
      reviewerLabel: "nhat98_vn",
      rating: 5,
      comment:
        "Chốt đơn đơn giản, support nhiệt tình, sẽ tiếp tục ủng hộ shop.",
    },
  ],
};

// Multi-hour non-uniform gaps between simulated reviews (4–11 hours apart)
const REVIEW_HOUR_GAPS = [4, 6, 5, 9, 7, 11, 6, 8, 10, 5] as const;

function hashStringDeterministic(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function classifyProductForReviews(product: {
  slug: string;
  name?: string | null;
  variant_group?: string | null;
}): ProductReviewCategory {
  const blob =
    `${product.slug} ${product.variant_group ?? ""} ${product.name ?? ""}`.toLowerCase();
  if (blob.includes("robux-120h") || blob.includes("robux 120h")) {
    return "robux_120h";
  }
  if (blob.includes("random") || blob.includes("acc-")) {
    return "random_acc";
  }
  if (blob.includes("bf-gp-") || blob.includes("gamepass")) {
    return "gamepass";
  }
  if (blob.includes("perm") || blob.includes("vĩnh viễn")) {
    return "perm";
  }
  if (blob.includes("ruong") || blob.includes("rương")) {
    return "chest";
  }
  if (
    blob.includes("v4") ||
    blob.includes("draco") ||
    blob.includes("toc-") ||
    blob.includes("tộc") ||
    blob.includes("gat-can")
  ) {
    return "v4_draco";
  }
  if (blob.includes("level") || blob.includes("lv ")) {
    return "level";
  }
  if (blob.includes("beli") || blob.includes("frag")) {
    return "beli_frag";
  }
  if (blob.includes("bounty")) {
    return "bounty";
  }
  if (
    blob.includes("cdk") ||
    blob.includes("quest") ||
    blob.includes("vu-khi") ||
    blob.includes("mastery") ||
    blob.includes("raid") ||
    blob.includes("haki")
  ) {
    return "weapon_quest";
  }
  return "default";
}

/**
 * Prioritizes real DB reviews first, then supplements with natural multi-hour spaced
 * Blox Fruits buyer reviews anchored to real catalog slugs.
 */
export function mergeHomeReviewsWithNaturalActivity(
  realReviews: readonly NaturalHomeReviewInput[],
  limit = 6,
  nowMs = Date.now()
): NaturalHomeReviewInput[] {
  const safeLimit = Math.max(1, Math.min(12, Math.floor(limit)));
  if (realReviews.length >= safeLimit) {
    return realReviews.slice(0, safeLimit);
  }

  // Rotate gently every 4 hours
  const bucket = Math.floor(nowMs / (4 * 60 * 60 * 1_000));
  const needed = safeLimit - realReviews.length;
  const supplemented: NaturalHomeReviewInput[] = [];

  // Start ~2h15m–4h10m ago, then step back by 4–11 hours per slot
  let cumulativeMinutes = 135 + ((bucket * 37) % 115);

  for (
    let i = 0;
    i < Math.min(needed, CURATED_HOME_REVIEW_SEEDS.length);
    i++
  ) {
    const seed =
      CURATED_HOME_REVIEW_SEEDS[
        (i + bucket * 2) % CURATED_HOME_REVIEW_SEEDS.length
      ];
    if (!seed) continue;

    if (i > 0) {
      const gapHours =
        REVIEW_HOUR_GAPS[(i + bucket) % REVIEW_HOUR_GAPS.length] ?? 6;
      const minuteJitter = ((bucket * 17 + i * 31) % 51) + 5;
      cumulativeMinutes += gapHours * 60 + minuteJitter;
    }

    supplemented.push({
      id: `nat-${seed.id}-${bucket}-${i}`,
      product_id: `nat-prod-${seed.productSlug}`,
      product_name: seed.productName,
      product_slug: seed.productSlug,
      rating: seed.rating,
      comment: seed.comment,
      created_at: new Date(nowMs - cumulativeMinutes * 60 * 1_000).toISOString(),
      reviewerLabel: seed.reviewerLabel,
      isVerifiedBuyer: true,
    });
  }

  return [...realReviews, ...supplemented].slice(0, safeLimit);
}

/**
 * Merges real product reviews first, then supplements with 3 category-matched
 * natural reviews spaced several hours/days apart using deterministic slug seeding.
 */
export function mergeProductReviewsWithNaturalActivity(
  realReviews: readonly NaturalProductReviewInput[],
  product: { slug: string; name?: string | null; variant_group?: string | null },
  minCount = 3,
  nowMs = Date.now()
): NaturalProductReviewInput[] {
  const safeMin = Math.max(0, Math.min(6, Math.floor(minCount)));
  if (realReviews.length >= safeMin) {
    return [...realReviews];
  }

  const category = classifyProductForReviews(product);
  const pool = PRODUCT_REVIEWS_BY_CATEGORY[category];
  const slugHash = hashStringDeterministic(product.slug);
  const bucket = Math.floor(nowMs / (6 * 60 * 60 * 1_000));
  const needed = Math.min(safeMin - realReviews.length, pool.length);
  const supplemented: NaturalProductReviewInput[] = [];

  // Start ~3h–7h ago depending on slug, then add 6–14h per review so spacing looks natural
  let cumulativeMinutes = 185 + ((slugHash + bucket * 23) % 240);

  for (let i = 0; i < needed; i++) {
    const tpl = pool[(slugHash + i) % pool.length];
    if (!tpl) continue;

    if (i > 0) {
      const gapHours =
        (REVIEW_HOUR_GAPS[(slugHash + i) % REVIEW_HOUR_GAPS.length] ?? 7) + 2;
      const minuteJitter = ((slugHash + i * 29) % 49) + 9;
      cumulativeMinutes += gapHours * 60 + minuteJitter;
    }

    supplemented.push({
      id: `nat-pdp-${product.slug}-${i}`,
      rating: tpl.rating,
      comment: tpl.comment,
      created_at: new Date(nowMs - cumulativeMinutes * 60 * 1_000).toISOString(),
      reviewerLabel: tpl.reviewerLabel,
      isVerifiedBuyer: true,
    });
  }

  return [...realReviews, ...supplemented];
}
