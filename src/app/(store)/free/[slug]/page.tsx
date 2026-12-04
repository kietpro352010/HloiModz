import { permanentRedirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

async function RedirectToStore({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
}): Promise<never> {
  await connection();
  const { slug } = await paramsPromise;
  const cleanSlug = typeof slug === "string" ? slug.trim() : "";
  return permanentRedirect(
    cleanSlug ? `/store/${encodeURIComponent(cleanSlug)}` : "/store"
  );
}

export default function FreeDestinationRedirectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <RedirectToStore paramsPromise={params} />
    </Suspense>
  );
}
