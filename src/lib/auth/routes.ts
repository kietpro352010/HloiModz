export const PROTECTED_ROUTE_PREFIXES = [
  "/account",
  "/library",
  "/deposit",
  "/transactions",
  "/orders",
  "/tickets",
  "/admin",
  "/seller",
] as const;

export const PROXY_BYPASS_PREFIXES = [
  "/api/payments/zalopay/callback",
  "/api/payments/bank-webhook",
  "/api/cron/reconcile-deposits",
  "/api/v1/license",
  "/api/health",
  "/health",
  "/api/catalog/search",
  "/api/catalog/batch",
  "/api/csp-report",
  "/llms.txt",
  "/llms-full.txt",
  "/opengraph-image",
  "/twitter-image",
  "/videos",
] as const;

export function matchesRoutePrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isBypassedProxyPath(pathname: string): boolean {
  return PROXY_BYPASS_PREFIXES.some((prefix) =>
    matchesRoutePrefix(pathname, prefix)
  );
}

export function isProtectedProxyPath(pathname: string): boolean {
  return PROTECTED_ROUTE_PREFIXES.some((prefix) =>
    matchesRoutePrefix(pathname, prefix)
  );
}
