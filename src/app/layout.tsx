import type { Metadata } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { AppMotionProvider } from "@/components/motion/MotionPrimitives";
import { RouteProgressBar } from "@/components/shared/RouteProgressBar";
import { MusicWidget } from "@/components/store/MusicWidget";
import { getActiveMusicTracks } from "@/lib/catalog/music-tracks";
import { buildAbsoluteUrl, getSiteBaseUrl } from "@/lib/seo/site-url";
import { getSafeThemeCssVars, getSiteSettings } from "@/lib/settings/site-settings";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  variable: "--font-sans",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "600"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  const baseUrl = getSiteBaseUrl();
  const titleDefault = `${settings.store_name} — ${settings.store_tagline}`;
  const ogFallbackUrl = buildAbsoluteUrl("/opengraph-image");
  const primaryOgImage = settings.og_image_url || ogFallbackUrl;

  return {
    metadataBase: new URL(baseUrl),
    title: {
      default: titleDefault,
      template: `%s | ${settings.store_name}`,
    },
    description: settings.store_tagline,
    alternates: {
      types: {
        "text/plain": "/llms.txt",
      },
    },
    icons: settings.favicon_url
      ? {
          icon: settings.favicon_url,
          shortcut: settings.favicon_url,
          apple: settings.favicon_url,
        }
      : undefined,
    openGraph: {
      type: "website",
      locale: "vi_VN",
      siteName: settings.store_name,
      title: titleDefault,
      description: settings.store_tagline,
      images: settings.og_image_url
        ? [{ url: settings.og_image_url }]
        : [
            {
              url: ogFallbackUrl,
              width: 1200,
              height: 630,
              alt: settings.store_name,
            },
          ],
    },
    twitter: {
      card: "summary_large_image",
      title: titleDefault,
      description: settings.store_tagline,
      images: [primaryOgImage],
    },
  };
}

interface RootLayoutProps {
  children: ReactNode;
  params?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function RootLayout({
  children,
}: Readonly<RootLayoutProps>) {
  const [settings, activeTracks] = await Promise.all([
    getSiteSettings(),
    getActiveMusicTracks(),
  ]);
  const musicTracks = settings.music_widget_enabled ? activeTracks : [];
  const themeVars = getSafeThemeCssVars(settings);

  return (
    <html
      lang="vi"
      style={themeVars as CSSProperties}
      className={`${beVietnamPro.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] font-sans selection:bg-[var(--accent-primary)]/30 selection:text-white">
        <Suspense fallback={null}>
          <RouteProgressBar />
        </Suspense>
        <AppMotionProvider>
          {children}
          <Suspense fallback={null}>
            <MusicWidget
              tracks={musicTracks}
              settingsEnabled={settings.music_widget_enabled}
            />
          </Suspense>
        </AppMotionProvider>
      </body>
    </html>
  );
}
