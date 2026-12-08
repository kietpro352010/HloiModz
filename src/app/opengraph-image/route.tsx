import { ImageResponse } from "next/og";
import { getSiteSettings } from "@/lib/settings/site-settings";

export async function GET(): Promise<Response> {
  const settings = await getSiteSettings();
  const bgPrimary = settings.theme.bg_primary || "#09090B";
  const bgSecondary = settings.theme.bg_secondary || "#121217";
  const accent = settings.theme.accent_primary || "#8B5CF6";
  const textPrimary = settings.theme.text_primary || "#FAFAFA";
  const hoursStart = settings.support.working_hours_start || "08:00";
  const hoursEnd = settings.support.working_hours_end || "23:00";
  const badge =
    settings.hero.badge || `Giao Key Tự Động 24/7 · Hỗ Trợ ${hoursStart}–${hoursEnd}`;
  const title = settings.store_name || "HLoi Mods";
  const subtitle =
    settings.store_tagline ||
    "Nền tảng License Key Bản Quyền, Công Cụ Số & Dịch Vụ Kỹ Thuật Cam Kết SLA";

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px",
          backgroundColor: bgPrimary,
          color: textPrimary,
          fontFamily: "sans-serif",
          backgroundImage: `radial-gradient(circle at 88% 14%, ${accent}38, transparent 46%), radial-gradient(circle at 12% 88%, rgba(16, 185, 129, 0.14), transparent 42%)`,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 20px",
              borderRadius: "999px",
              backgroundColor: bgSecondary,
              border: `1px solid ${accent}70`,
              color: textPrimary,
              fontSize: "20px",
              fontWeight: 600,
            }}
          >
            <div
              style={{
                width: "12px",
                height: "12px",
                borderRadius: "999px",
                backgroundColor: accent,
              }}
            />
            <span>{badge}</span>
          </div>

          <div
            style={{
              display: "flex",
              padding: "10px 18px",
              borderRadius: "12px",
              backgroundColor: bgSecondary,
              border: "1px solid rgba(16, 185, 129, 0.4)",
              color: "#6EE7B7",
              fontSize: "18px",
              fontWeight: 600,
            }}
          >
            Nạp Ví VietQR Tự Động
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "18px",
            padding: "40px 44px",
            borderRadius: "24px",
            backgroundColor: bgSecondary,
            border: "1px solid rgba(255, 255, 255, 0.12)",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "64px",
              fontWeight: 800,
              letterSpacing: "-0.02em",
              color: textPrimary,
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "28px",
              lineHeight: 1.4,
              color: "#A1A1AA",
            }}
          >
            {subtitle}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: "16px" }}>
            <div
              style={{
                display: "flex",
                padding: "10px 18px",
                borderRadius: "12px",
                backgroundColor: bgSecondary,
                border: "1px solid rgba(255, 255, 255, 0.1)",
                color: "#E4E4E7",
                fontSize: "18px",
              }}
            >
              Giao Key tự động 24/7
            </div>
            <div
              style={{
                display: "flex",
                padding: "10px 18px",
                borderRadius: "12px",
                backgroundColor: bgSecondary,
                border: "1px solid rgba(255, 255, 255, 0.1)",
                color: "#E4E4E7",
                fontSize: "18px",
              }}
            >
              {`Trực hỗ trợ ${hoursStart}–${hoursEnd}`}
            </div>
            <div
              style={{
                display: "flex",
                padding: "10px 18px",
                borderRadius: "12px",
                backgroundColor: bgSecondary,
                border: "1px solid rgba(255, 255, 255, 0.1)",
                color: "#E4E4E7",
                fontSize: "18px",
              }}
            >
              Bảo hành SLA hoàn ví 100%
            </div>
          </div>

          <div
            style={{
              display: "flex",
              padding: "12px 24px",
              borderRadius: "14px",
              backgroundColor: accent,
              color: "#FFFFFF",
              fontSize: "20px",
              fontWeight: 700,
            }}
          >
            Khám phá ngay →
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
    }
  );
}
