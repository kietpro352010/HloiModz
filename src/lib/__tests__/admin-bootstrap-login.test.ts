import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }),
}));

import { inlineLoginAction } from "@/app/(auth)/actions";
import * as turnstile from "@/lib/auth/turnstile";
import * as adminSupabase from "@/lib/supabase/admin";
import * as serverSupabase from "@/lib/supabase/server";

interface MockAdminClientOptions {
  rateLimitError?: { code: string; message: string } | null;
  profileByUsernameOrEmail?: {
    id: string;
    username: string;
    email: string;
    role: "member" | "staff" | "admin";
    is_banned: boolean;
  } | null;
  otherAdminCount?: number;
  profileQueryError?: { code: string; message: string } | null;
  onCreateUser?: (payload: {
    email: string;
    password: string;
  }) => Promise<{ data: { user: { id: string } | null }; error: { message?: string; status?: number; code?: string } | null }>;
  onUpdateUserById?: (
    id: string,
    payload: Record<string, unknown>
  ) => Promise<{ data: { user: { id: string } | null }; error: { message?: string; status?: number; code?: string } | null }>;
  onBootstrapRpc?: (userId: string) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;
  listUsers?: Array<{ id: string; email?: string }>;
}

function createMockClients(options: MockAdminClientOptions) {
  let activePassword = "__OLD_UNSET__";
  let signedInUserId: string | null = null;
  let currentProfile = options.profileByUsernameOrEmail
    ? { ...options.profileByUsernameOrEmail }
    : null;

  const mockSupabase = {
    auth: {
      signInWithPassword: vi.fn(
        async ({ email, password }: { email: string; password: string }) => {
          if (
            signedInUserId &&
            email.toLowerCase() === "admin@users.hloimods.local" &&
            password === activePassword
          ) {
            return {
              data: { user: { id: signedInUserId, email } },
              error: null,
            };
          }
          return {
            data: { user: null },
            error: { message: "Invalid login credentials" },
          };
        }
      ),
      signOut: vi.fn(async () => ({ error: null })),
    },
    from: vi.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: currentProfile
                  ? {
                      role: currentProfile.role,
                      is_banned: currentProfile.is_banned,
                    }
                  : null,
                error: null,
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected supabase table query: ${table}`);
    }),
  };

  const mockAdminClient = {
    auth: {
      admin: {
        createUser: vi.fn(async (payload: { email: string; password: string }) => {
          if (options.onCreateUser) {
            const res = await options.onCreateUser(payload);
            if (!res.error && res.data.user) {
              signedInUserId = res.data.user.id;
              activePassword = payload.password;
            }
            return res;
          }
          signedInUserId = "11111111-1111-4111-8111-111111110099";
          activePassword = payload.password;
          currentProfile = {
            id: signedInUserId,
            username: "admin",
            email: payload.email,
            role: "member",
            is_banned: false,
          };
          return {
            data: { user: { id: signedInUserId } },
            error: null,
          };
        }),
        updateUserById: vi.fn(
          async (id: string, payload: Record<string, unknown>) => {
            if (options.onUpdateUserById) {
              return options.onUpdateUserById(id, payload);
            }
            signedInUserId = id;
            if (typeof payload.password === "string") {
              activePassword = payload.password;
            }
            return {
              data: { user: { id } },
              error: null,
            };
          }
        ),
        listUsers: vi.fn(async () => ({
          data: { users: options.listUsers ?? [] },
          error: null,
        })),
      },
    },
    rpc: vi.fn(async (fnName: string, params: Record<string, unknown>) => {
      if (fnName === "consume_rate_limit") {
        if (options.rateLimitError) {
          return { data: null, error: options.rateLimitError };
        }
        return {
          data: { allowed: true, remaining: 4, reset_at: new Date().toISOString() },
          error: null,
        };
      }
      if (fnName === "bootstrap_default_admin_account") {
        if (options.onBootstrapRpc) {
          return options.onBootstrapRpc(String(params.p_user_id));
        }
        if (currentProfile) {
          currentProfile = { ...currentProfile, role: "admin" };
        }
        return { data: { promoted: true }, error: null };
      }
      return { data: null, error: null };
    }),
    from: vi.fn((table: string) => {
      if (table === "rate_limits") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: null,
                error: options.rateLimitError ?? null,
              }),
            }),
          }),
          insert: async () => ({
            error: options.rateLimitError ?? null,
          }),
        };
      }

      if (table === "profiles") {
        return {
          select: (_cols: string, opts?: { count?: string; head?: boolean }) => ({
            or: async () => ({
              count:
                (currentProfile ? 1 : 0) + (options.otherAdminCount ?? 0),
              error: options.profileQueryError ?? null,
            }),
            eq: () => ({
              neq: async () => ({
                count: options.otherAdminCount ?? 0,
                error: options.profileQueryError ?? null,
              }),
              maybeSingle: async () => ({
                data: null,
                error: options.profileQueryError ?? null,
              }),
            }),
            // Support .or(...).limit(1).maybeSingle() or .or(...).maybeSingle()
            ...(opts?.head ? {} : {}),
          }),
          upsert: async (row: {
            id: string;
            username: string;
            email: string;
          }) => {
            if (!currentProfile) {
              currentProfile = {
                id: row.id,
                username: row.username,
                email: row.email,
                role: "member",
                is_banned: false,
              };
            }
            return { error: null };
          },
          update: () => ({
            eq: async () => {
              if (currentProfile) {
                currentProfile = { ...currentProfile, is_banned: false };
              }
              return { error: null };
            },
          }),
        };
      }

      throw new Error(`Unexpected admin table: ${table}`);
    }),
  };

  return { mockSupabase, mockAdminClient };
}

// Re-wrap profiles builder so both .or(...) -> {count, error} AND .or(...).maybeSingle() work cleanly.
function attachFlexibleProfilesFrom(
  mockAdminClient: ReturnType<typeof createMockClients>["mockAdminClient"],
  options: MockAdminClientOptions,
  getProfile: () => MockAdminClientOptions["profileByUsernameOrEmail"]
) {
  const originalFrom = mockAdminClient.from;
  mockAdminClient.from = vi.fn((table: string) => {
    if (table !== "profiles") return originalFrom(table);
    return {
      select: (_cols: string, opts?: { count?: string; head?: boolean }) => ({
        or: () => {
          const countResult = {
            count: (getProfile() ? 1 : 0) + (options.otherAdminCount ?? 0),
            error: options.profileQueryError ?? null,
          };
          if (opts?.head) {
            return Promise.resolve(countResult);
          }
          return {
            maybeSingle: async () => ({
              data: getProfile() ?? null,
              error: options.profileQueryError ?? null,
            }),
            limit: () => ({
              maybeSingle: async () => ({
                data: getProfile() ?? null,
                error: options.profileQueryError ?? null,
              }),
            }),
          };
        },
        eq: () => ({
          neq: async () => ({
            count: options.otherAdminCount ?? 0,
            error: options.profileQueryError ?? null,
          }),
          maybeSingle: async () => ({
            data: null,
            error: options.profileQueryError ?? null,
          }),
        }),
      }),
      upsert: originalFrom("profiles").upsert,
      update: originalFrom("profiles").update,
    };
  }) as typeof mockAdminClient.from;
}

describe("Admin INITIAL_ADMIN_PASSWORD bootstrap & self-heal login", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("allows 7-char, quoted, or common INITIAL_ADMIN_PASSWORD when bootstrapping initial admin", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("INITIAL_ADMIN_PASSWORD", '"admin123"');

    const { mockSupabase, mockAdminClient } = createMockClients({});
    attachFlexibleProfilesFrom(mockAdminClient, {}, () => null);

    vi.spyOn(turnstile, "verifyTurnstileToken").mockResolvedValue({
      success: true,
      configured: false,
    });
    vi.spyOn(serverSupabase, "tryCreateClient").mockResolvedValue(
      mockSupabase as never
    );
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue(
      mockAdminClient as never
    );

    const res = await inlineLoginAction({
      username: "admin",
      password: "admin123",
    });

    expect(res.ok).toBe(true);
    expect(mockAdminClient.auth.admin.createUser).toHaveBeenCalledTimes(1);
    expect(mockAdminClient.rpc).toHaveBeenCalledWith(
      "bootstrap_default_admin_account",
      expect.any(Object)
    );
  });

  it("self-heals existing admin profile whose Auth password drifted from INITIAL_ADMIN_PASSWORD", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("INITIAL_ADMIN_PASSWORD", "Hloi123!");

    let profileState: MockAdminClientOptions["profileByUsernameOrEmail"] = {
      id: "11111111-1111-4111-8111-111111110001",
      username: "admin",
      email: "admin@users.hloimods.local",
      role: "member",
      is_banned: true,
    };

    const { mockSupabase, mockAdminClient } = createMockClients({
      profileByUsernameOrEmail: profileState,
      onUpdateUserById: async (id, payload) => {
        // Verify password sync runs on existing user ID and promotes/unbans cleanly
        expect(id).toBe("11111111-1111-4111-8111-111111110001");
        expect(payload.password).toBe("Hloi123!");
        return { data: { user: { id } }, error: null };
      },
      onBootstrapRpc: async () => {
        profileState = { ...profileState!, role: "admin", is_banned: false };
        return { data: { promoted: true }, error: null };
      },
    });
    // Ensure signInWithPassword succeeds after updateUserById updates password
    let synced = false;
    mockAdminClient.auth.admin.updateUserById = vi.fn(
      async (id: string, payload: Record<string, unknown>) => {
        if (payload.password === "Hloi123!") {
          synced = true;
        }
        return { data: { user: { id } }, error: null };
      }
    );
    mockSupabase.auth.signInWithPassword = vi.fn(
      async ({ email }: { email: string }) => {
        if (synced) {
          return {
            data: { user: { id: "11111111-1111-4111-8111-111111110001", email } },
            error: null,
          };
        }
        return { data: { user: null }, error: { message: "Invalid login" } };
      }
    );
    mockSupabase.from = vi.fn(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { role: profileState?.role ?? "admin", is_banned: false },
            error: null,
          }),
        }),
      }),
    }));

    attachFlexibleProfilesFrom(mockAdminClient, {}, () => profileState);

    vi.spyOn(turnstile, "verifyTurnstileToken").mockResolvedValue({
      success: true,
      configured: false,
    });
    vi.spyOn(serverSupabase, "tryCreateClient").mockResolvedValue(
      mockSupabase as never
    );
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue(
      mockAdminClient as never
    );

    const res = await inlineLoginAction({
      username: "admin",
      password: "Hloi123!",
    });

    expect(res.ok).toBe(true);
    expect(mockAdminClient.auth.admin.updateUserById).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111110001",
      expect.objectContaining({
        password: "Hloi123!",
        email_confirm: true,
        ban_duration: "none",
      })
    );
  });

  it("reports missing SUPABASE_SERVICE_ROLE_KEY clearly when INITIAL_ADMIN_PASSWORD matches", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("INITIAL_ADMIN_PASSWORD", "HloiAdmin99!");

    const { mockSupabase } = createMockClients({});
    vi.spyOn(turnstile, "verifyTurnstileToken").mockResolvedValue({
      success: true,
      configured: false,
    });
    vi.spyOn(serverSupabase, "tryCreateClient").mockResolvedValue(
      mockSupabase as never
    );
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue(null);

    const res = await inlineLoginAction({
      username: "admin",
      password: "HloiAdmin99!",
    });

    expect(res.ok).toBe(false);
    expect(res.message).toContain("SUPABASE_SERVICE_ROLE_KEY");
  });

  it("surfaces invalid SUPABASE_SERVICE_ROLE_KEY without tripping a false rate-limit lockout", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("INITIAL_ADMIN_PASSWORD", "HloiAdmin99!");

    const { mockSupabase, mockAdminClient } = createMockClients({
      rateLimitError: { code: "42501", message: "permission denied for table rate_limits" },
      onCreateUser: async () => ({
        data: { user: null },
        error: { message: "User not allowed", code: "not_admin", status: 403 },
      }),
    });
    attachFlexibleProfilesFrom(mockAdminClient, {}, () => null);

    vi.spyOn(turnstile, "verifyTurnstileToken").mockResolvedValue({
      success: true,
      configured: false,
    });
    vi.spyOn(serverSupabase, "tryCreateClient").mockResolvedValue(
      mockSupabase as never
    );
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue(
      mockAdminClient as never
    );

    const res = await inlineLoginAction({
      username: "admin",
      password: "HloiAdmin99!",
    });

    expect(res.ok).toBe(false);
    expect(res.message).not.toContain("quá nhanh");
    expect(res.message).toContain("SUPABASE_SERVICE_ROLE_KEY");
  });

  it("explains missing INITIAL_ADMIN_PASSWORD on Render when DB still has zero admins", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("INITIAL_ADMIN_PASSWORD", "");
    vi.stubEnv("ADMIN_PASSWORD", "");

    const { mockSupabase, mockAdminClient } = createMockClients({});
    attachFlexibleProfilesFrom(mockAdminClient, {}, () => null);

    vi.spyOn(turnstile, "verifyTurnstileToken").mockResolvedValue({
      success: true,
      configured: false,
    });
    vi.spyOn(serverSupabase, "tryCreateClient").mockResolvedValue(
      mockSupabase as never
    );
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue(
      mockAdminClient as never
    );

    const res = await inlineLoginAction({
      username: "admin",
      password: "SomePassword1",
    });

    expect(res.ok).toBe(false);
    expect(res.message).toContain("INITIAL_ADMIN_PASSWORD");
  });
});
