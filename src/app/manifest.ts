import type { MetadataRoute } from "next";
import { getSiteSettings } from "@/lib/settings/site-settings";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const settings = await getSiteSettings();
  const storeName = settings.store_name || "Shop ZeroxHL";
  const shortName =
    storeName.length <= 16 ? storeName : storeName.slice(0, 16).trim();

  return {
    name: `${storeName} — ${settings.store_tagline}`,
    short_name: shortName,
    description: settings.store_tagline,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#EAEFF5",
    theme_color: "#1447E6",
    lang: "vi",
    icons: [
      {
        src: "/images/brand/zeroxhl-icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/images/brand/zeroxhl-icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
