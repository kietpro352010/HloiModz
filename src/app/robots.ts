import type { MetadataRoute } from "next";
import {
  getSiteBaseUrl,
  isLocalSiteBaseUrl,
  resolveRuntimeSiteBaseUrl,
} from "@/lib/seo/site-url";

function buildRobotsConfig(baseUrl: string): MetadataRoute.Robots {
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
        "/seller",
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

export default function robots(): MetadataRoute.Robots {
  const envBase = getSiteBaseUrl();
  if (!isLocalSiteBaseUrl(envBase)) {
    return buildRobotsConfig(envBase);
  }
  return resolveRuntimeSiteBaseUrl().then((baseUrl) =>
    buildRobotsConfig(baseUrl)
  ) as unknown as MetadataRoute.Robots;
}
