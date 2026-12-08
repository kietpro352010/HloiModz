import { getPublicSupabaseEnv } from "./url";

export interface SignedTokenUploadParams {
  bucket: string;
  storagePath: string;
  token: string;
  file: File;
  contentType?: string;
  cacheControl?: string;
}

/**
 * Lazily imports `@supabase/supabase-js` ONLY when an Admin initiates a media upload,
 * saving ~242 KB raw (~63 KB Gzip) from `/admin/products`, `/admin/appearance`, and `/admin/settings` initial bundles.
 */
export async function uploadFileViaSignedToken(
  params: SignedTokenUploadParams
): Promise<{ errorMessage: string | null }> {
  const env = getPublicSupabaseEnv();
  if (!env) {
    return {
      errorMessage:
        "Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    };
  }

  const { createClient } = await import("@supabase/supabase-js");
  const statelessClient = createClient(env.url, env.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { error } = await statelessClient.storage
    .from(params.bucket)
    .uploadToSignedUrl(params.storagePath, params.token, params.file, {
      contentType:
        params.contentType || params.file.type || "application/octet-stream",
      cacheControl: params.cacheControl ?? "31536000",
      upsert: false,
    });

  return { errorMessage: error ? error.message : null };
}
