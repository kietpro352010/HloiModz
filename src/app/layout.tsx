import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import { AppMotionProvider } from "@/components/motion/AppMotionProvider";
import { RouteProgressBar } from "@/components/shared/RouteProgressBar";
import { ToastProvider } from "@/components/shared/ToastProvider";
import { MusicWidget } from "@/components/store/MusicWidget";
import { getActiveMusicTracks } from "@/lib/catalog/music-tracks";
import {
  buildAbsoluteUrlForBase,
  resolveRuntimeSiteBaseUrl,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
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

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#EAEFF5" },
    { media: "(prefers-color-scheme: dark)", color: "#0B111E" },
  ],
  colorScheme: "light dark",
};

export async function generateMetadata(): Promise<Metadata> {
  const [settings, baseUrl] = await Promise.all([
    getSiteSettings(),
    resolveRuntimeSiteBaseUrl(),
  ]);
  const titleDefault = `${settings.store_name} — ${settings.store_tagline}`;
  const ogFallbackUrl = buildAbsoluteUrlForBase(baseUrl, "/opengraph-image");
  const trimmedOgUrl = settings.og_image_url?.trim() || "";
  const safeOgUrl =
    trimmedOgUrl && isSafePublicMediaUrl(trimmedOgUrl) ? trimmedOgUrl : "";
  const customOgUrl = safeOgUrl
    ? safeOgUrl.startsWith("/")
      ? buildAbsoluteUrlForBase(baseUrl, safeOgUrl)
      : safeOgUrl
    : "";
  const primaryOgImage = customOgUrl || ogFallbackUrl;
  const trimmedFaviconUrl = settings.favicon_url?.trim() || "";
  const safeFaviconUrl =
    trimmedFaviconUrl && isSafePublicMediaUrl(trimmedFaviconUrl)
      ? trimmedFaviconUrl
      : "";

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
    icons: safeFaviconUrl
      ? {
          icon: safeFaviconUrl,
          shortcut: safeFaviconUrl,
          apple: safeFaviconUrl,
        }
      : {
          icon: "/favicon.ico",
          apple: "/apple-icon",
        },
    openGraph: {
      type: "website",
      locale: "vi_VN",
      siteName: settings.store_name,
      title: titleDefault,
      description: settings.store_tagline,
      images: customOgUrl
        ? [{ url: customOgUrl, alt: settings.store_name }]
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

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem("color-scheme");var m=document.querySelector('meta[name="color-scheme"]');if(!m){m=document.createElement("meta");m.name="color-scheme";document.head.appendChild(m);}if(s==="dark"||s==="light"){m.content=s;document.documentElement.classList.toggle("dark",s==="dark");document.documentElement.dataset.theme=s;}else{m.content="light dark";var d=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d);document.documentElement.dataset.theme=d?"dark":"light";}}catch(e){void e;}})();`;

export default async function RootLayout({
  children,
}: Readonly<RootLayoutProps>) {
  const settings = await getSiteSettings();
  const musicTracks = settings.music_widget_enabled
    ? await getActiveMusicTracks()
    : [];

  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={`${beVietnamPro.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] font-sans selection:bg-[var(--accent-primary)]/15 selection:text-[var(--accent-primary)]">
        <Suspense fallback={null}>
          <RouteProgressBar />
        </Suspense>
        <AppMotionProvider>
          {children}
          {settings.music_widget_enabled && musicTracks.length > 0 && (
            <Suspense fallback={null}>
              <MusicWidget
                tracks={musicTracks}
                settingsEnabled={settings.music_widget_enabled}
              />
            </Suspense>
          )}
          <ToastProvider />
        </AppMotionProvider>
      </body>
    </html>
  );
}
