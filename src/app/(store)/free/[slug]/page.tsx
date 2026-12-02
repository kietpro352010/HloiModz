import { permanentRedirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

async function RedirectToStore(): Promise<never> {
  await connection();
  return permanentRedirect("/store");
}

export default function FreeDestinationRedirectPage() {
  return (
    <Suspense fallback={null}>
      <RedirectToStore />
    </Suspense>
  );
}
