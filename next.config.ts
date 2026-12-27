import type { NextConfig } from "next";
import { normalizeSupabaseUrl } from "./src/lib/supabase/url";

const isDev = process.env.NODE_ENV === "development";
const enableProdHttpsHardening =
  (process.env.RENDER === "true" ||
    process.env.VERCEL === "1" ||
    process.env.ENABLE_HTTPS_HEADERS === "true") &&
  process.env.DISABLE_HSTS !== "true";

const configuredSupabaseOrigin = normalizeSupabaseUrl(
  process.env.NEXT_PUBLIC_SUPABASE_URL
);
const isDefaultSupabaseCloudOrigin = (() => {
  if (!configuredSupabaseOrigin) return false;
  try {
    const parsed = new URL(configuredSupabaseOrigin);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname.toLowerCase().endsWith(".supabase.co")
    );
  } catch {
    return false;
  }
})();
const extraSupabaseHttpOrigin =
  configuredSupabaseOrigin && !isDefaultSupabaseCloudOrigin
    ? configuredSupabaseOrigin
    : null;
const extraSupabaseWsOrigin = extraSupabaseHttpOrigin
  ? extraSupabaseHttpOrigin.replace(/^http/i, "ws")
  : null;

const cspMediaSources = Array.from(
  new Set([
    ...(isDev ? ["http://127.0.0.1:54321", "http://localhost:54321"] : []),
    ...(extraSupabaseHttpOrigin ? [extraSupabaseHttpOrigin] : []),
  ])
);
const cspConnectSources = Array.from(
  new Set([
    ...(isDev
      ? [
          "http://127.0.0.1:54321",
          "http://localhost:54321",
          "ws://127.0.0.1:54321",
          "ws://localhost:54321",
        ]
      : []),
    ...(extraSupabaseHttpOrigin ? [extraSupabaseHttpOrigin] : []),
    ...(extraSupabaseWsOrigin ? [extraSupabaseWsOrigin] : []),
  ])
);
const cspMediaSuffix =
  cspMediaSources.length > 0 ? ` ${cspMediaSources.join(" ")}` : "";
const cspConnectSuffix =
  cspConnectSources.length > 0 ? ` ${cspConnectSources.join(" ")}` : "";

const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data: https:${cspMediaSuffix}`,
  `media-src 'self' blob: https:${cspMediaSuffix}`,
  "font-src 'self' data:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com${cspConnectSuffix}`,
  "frame-src https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "report-uri /api/csp-report",
  ...(enableProdHttpsHardening ? ["upgrade-insecure-requests"] : []),
];

const nextConfig: NextConfig = {
  output: "standalone",
  compress: true,
  poweredByHeader: false,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  cacheComponents: true,
  cacheMaxMemorySize: 16 * 1024 * 1024,
  partialPrefetching: true,
  experimental: {
    authInterrupts: true,
    cpus: 1,
    optimizePackageImports: ["lucide-react", "recharts", "motion", "@animate-ui/react"],
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/**",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/status",
        destination: "/store",
        permanent: true,
      },
      {
        source: "/free",
        destination: "/store",
        permanent: true,
      },
      {
        source: "/free/:slug",
        destination: "/store/:slug",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/favicon.ico",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=2592000",
          },
        ],
      },
      {
        source: "/media/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: "/audio/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/videos/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: "/((?!health$|api/health$).*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: cspDirectives.join("; "),
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
          {
            key: "Cross-Origin-Resource-Policy",
            value: "same-site",
          },
          {
            key: "X-Permitted-Cross-Domain-Policies",
            value: "none",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          ...(enableProdHttpsHardening
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=63072000; includeSubDomains; preload",
                },
              ]
            : []),
        ],
      },
      {
        source: "/opengraph-image",
        headers: [
          {
            key: "Cross-Origin-Resource-Policy",
            value: "cross-origin",
          },
        ],
      },
      {
        source: "/twitter-image",
        headers: [
          {
            key: "Cross-Origin-Resource-Policy",
            value: "cross-origin",
          },
        ],
      },
      {
        source: "/apple-icon",
        headers: [
          {
            key: "Cross-Origin-Resource-Policy",
            value: "cross-origin",
          },
        ],
      },
      {
        source: "/favicon.ico",
        headers: [
          {
            key: "Cross-Origin-Resource-Policy",
            value: "cross-origin",
          },
        ],
      },
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cross-Origin-Resource-Policy",
            value: "cross-origin",
          },
        ],
      },
      {
        source: "/media/:path*",
        headers: [
          {
            key: "Cross-Origin-Resource-Policy",
            value: "cross-origin",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
