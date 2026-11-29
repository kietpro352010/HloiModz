import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const { cookiesMock, connectionMock, getAuthContextMock } = vi.hoisted(() => ({
  cookiesMock: vi.fn(),
  connectionMock: vi.fn().mockResolvedValue(undefined),
  getAuthContextMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});
vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));
vi.mock("next/server", () => ({
  connection: connectionMock,
}));
vi.mock("@/lib/auth/guards", () => ({
  getAuthContext: getAuthContextMock,
}));

import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { hasSupabaseAuthCookie } from "@/lib/supabase/url";

describe("v4.5 Performance — Fast Optional Auth & Layout-Stable Skeletons", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("skips getAuthContext() completely for anonymous requests without Supabase session cookies", async () => {
    cookiesMock.mockResolvedValue({
      getAll: () => [{ name: "_ga", value: "GA1.2.123" }],
    });

    const result = await getOptionalAuthContextFast();

    expect(result).toBeNull();
    expect(connectionMock).toHaveBeenCalledTimes(1);
    expect(cookiesMock).toHaveBeenCalledTimes(1);
    expect(getAuthContextMock).not.toHaveBeenCalled();
  });

  it("delegates to getAuthContext() when a Supabase sb-* or auth-token cookie is present", async () => {
    const fakeAuth = {
      userId: "user-123",
      username: "admin",
      email: "admin@users.hloimods.local",
      profile: {
        id: "user-123",
        username: "admin",
        email: "admin@users.hloimods.local",
        full_name: "Admin",
        avatar_url: null,
        role: "admin",
        staff_permissions: {},
        balance: 500000,
        is_banned: false,
        banned_reason: null,
        created_at: "2026-11-29T00:00:00Z",
        updated_at: "2026-11-29T00:00:00Z",
      },
    };
    cookiesMock.mockResolvedValue({
      getAll: () => [{ name: "sb-proj-auth-token", value: "token-value" }],
    });
    getAuthContextMock.mockResolvedValue(fakeAuth);

    const result = await getOptionalAuthContextFast();

    expect(result).toEqual(fakeAuth);
    expect(connectionMock).toHaveBeenCalledTimes(1);
    expect(getAuthContextMock).toHaveBeenCalledTimes(1);
  });

  it("detects chunked Supabase cookies cleanly in hasSupabaseAuthCookie", () => {
    expect(hasSupabaseAuthCookie([{ name: "sb-demo-auth-token.0" }])).toBe(
      true
    );
    expect(hasSupabaseAuthCookie([{ name: "custom-auth-token" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "theme_pref" }])).toBe(false);
  });

  it("renders PageSectionSkeleton without min-h-screen overflow and with accessible status semantics", () => {
    const html = renderToStaticMarkup(createElement(PageSectionSkeleton));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Đang tải nội dung..."');
    expect(html).not.toContain("min-h-screen");
  });
});
