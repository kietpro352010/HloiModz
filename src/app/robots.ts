import type { MetadataRoute } from "next";
import { getSiteBaseUrl } from "@/lib/seo/site-url";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteBaseUrl();

  return {
    rules: {
      userAgent: "*",
      allow: [
        "/",
        "/store",
        "/support",
        "/terms",
        "/privacy",
        "/refund-policy",
        "/llms.txt",
        "/llms-full.txt",
      ],
      disallow: [
        "/admin",
        "/account",
        "/library",
        "/deposit",
        "/orders",
        "/tickets",
        "/transactions",
        "/cart",
        "/free",
        "/status",
        "/login",
        "/register",
        "/forgot-password",
        "/reset-password",
        "/api",
        "/auth",
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
