import type { MetadataRoute } from "next";
import { getSiteSettings } from "@/lib/settings/site-settings";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const settings = await getSiteSettings();
  const storeName = settings.store_name || "HLoi Mods";
  const shortName =
    storeName.length <= 16 ? storeName : storeName.slice(0, 16).trim();

  return {
    name: `${storeName} — ${settings.store_tagline}`,
    short_name: shortName,
    description: settings.store_tagline,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#09090B",
    theme_color: "#09090B",
    lang: "vi",
    icons: [
      {
        src: "/apple-icon",
        sizes: "180x180",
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
