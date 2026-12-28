import { ImageResponse } from "next/og";
import { getSiteSettings } from "@/lib/settings/site-settings";

export async function GET(): Promise<Response> {
  const settings = await getSiteSettings();
  const bgPrimary = settings.theme.bg_primary || "#EAEFF5";
  const bgSecondary = settings.theme.bg_secondary || "#FFFFFF";
  const accent = settings.theme.accent_primary || "#1447E6";
  const textPrimary = settings.theme.text_primary || "#09090B";
  const hoursStart = settings.support.working_hours_start || "08:00";
  const hoursEnd = settings.support.working_hours_end || "23:00";
  const badge =
    settings.hero.badge ||
    `Acc tự động 24/7 · Cày thuê & Vật phẩm ${hoursStart}–${hoursEnd}`;
  const title = settings.store_name || "Shop ZeroxHL";
  const subtitle =
    settings.store_tagline ||
    "Cày Thuê Blox Fruits, Robux 120h chưa thuế (22K/100R$), Gamepass, Trái Vĩnh Viễn & Acc Random";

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
              border: "1px solid rgba(16, 185, 129, 0.35)",
              color: "#047857",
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
            border: "1px solid rgba(15, 23, 42, 0.1)",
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
              color: "#475569",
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
                border: "1px solid rgba(15, 23, 42, 0.1)",
                color: "#0F172A",
                fontSize: "18px",
              }}
            >
              Bán Acc Tự Động 24/7
            </div>
            <div
              style={{
                display: "flex",
                padding: "10px 18px",
                borderRadius: "12px",
                backgroundColor: bgSecondary,
                border: "1px solid rgba(15, 23, 42, 0.1)",
                color: "#0F172A",
                fontSize: "18px",
              }}
            >
              Vật Phẩm &amp; Cày Thuê
            </div>
            <div
              style={{
                display: "flex",
                padding: "10px 18px",
                borderRadius: "12px",
                backgroundColor: bgSecondary,
                border: "1px solid rgba(15, 23, 42, 0.1)",
                color: "#0F172A",
                fontSize: "18px",
              }}
            >
              {`Hỗ trợ ${hoursStart}–${hoursEnd}`}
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
